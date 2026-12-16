import type { SimConfig } from '../core/config';
import type { EngineCommand } from '../core/SimulationEngine';
import type { Snapshot } from '../core/types';
import type {
  AdvanceResult,
  WorkerRequest,
  WorkerRequestPayload,
  WorkerResponse,
} from './protocol';

interface Pending {
  resolve: (res: WorkerResponse) => void;
  reject: (err: Error) => void;
}

export interface ClientTelemetry {
  kind: string;
  roundTripMs: number;
  steps: number;
}

/**
 * Promise-based bridge to the simulation worker. The main thread never runs
 * the simulation loop; at most one advance request is kept in flight so the
 * UI stays responsive at every speed.
 */
export class SimulationClient {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  onSnapshot: ((snapshot: Snapshot) => void) | null = null;
  onTelemetry: ((telemetry: ClientTelemetry) => void) | null = null;
  onFatal: ((message: string) => void) | null = null;

  constructor() {
    this.worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const res = ev.data;
      const p = this.pending.get(res.id);
      if (!p) return;
      this.pending.delete(res.id);
      if (!res.ok) {
        p.reject(new Error(res.error));
        return;
      }
      if (res.kind === 'snapshot' && this.onSnapshot) this.onSnapshot(res.snapshot);
      if (res.kind === 'advance' && res.snapshot && this.onSnapshot) this.onSnapshot(res.snapshot);
      p.resolve(res);
    };
    this.worker.onerror = (ev) => {
      const message = ev.message || 'Simulation worker crashed';
      for (const p of this.pending.values()) p.reject(new Error(message));
      this.pending.clear();
      if (this.onFatal) this.onFatal(message);
    };
  }

  private send<T extends WorkerResponse>(payload: WorkerRequestPayload): Promise<T> {
    const id = this.nextId++;
    const req = { ...payload, id } as WorkerRequest;
    const started = performance.now();
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (res) => {
          const ms = performance.now() - started;
          if (this.onTelemetry) {
            this.onTelemetry({
              kind: payload.type,
              roundTripMs: ms,
              steps: payload.type === 'advance' ? payload.steps : 0,
            });
          }
          resolve(res as T);
        },
        reject,
      });
      this.worker.postMessage(req);
    });
  }

  async init(seed: number, config: SimConfig): Promise<void> {
    await this.send({ type: 'init', seed, config });
  }

  async advance(steps: number, withSnapshot: boolean): Promise<AdvanceResult> {
    return this.send<AdvanceResult>({ type: 'advance', steps, withSnapshot });
  }

  async command(command: EngineCommand): Promise<void> {
    await this.send({ type: 'command', command });
  }

  async requestSnapshot(): Promise<void> {
    await this.send({ type: 'snapshot' });
  }

  async serialize(): Promise<unknown> {
    const res = await this.send<Extract<WorkerResponse, { kind: 'data' }>>({ type: 'serialize' });
    return res.data;
  }

  async loadState(state: unknown): Promise<void> {
    await this.send({ type: 'loadState', state });
  }

  async exportCsv(): Promise<string> {
    const res = await this.send<Extract<WorkerResponse, { kind: 'data' }>>({ type: 'exportCsv' });
    return String(res.data);
  }

  async exportGenomes(): Promise<unknown> {
    const res = await this.send<Extract<WorkerResponse, { kind: 'data' }>>({ type: 'exportGenomes' });
    return res.data;
  }

  async exportBest(): Promise<unknown> {
    const res = await this.send<Extract<WorkerResponse, { kind: 'data' }>>({ type: 'exportBest' });
    return res.data;
  }

  async exportAltitudeChampion(): Promise<unknown> {
    const res = await this.send<Extract<WorkerResponse, { kind: 'data' }>>({ type: 'exportAltitudeChampion' });
    return res.data;
  }

  dispose(): void {
    this.worker.terminate();
    for (const p of this.pending.values()) p.reject(new Error('Client disposed'));
    this.pending.clear();
  }
}
