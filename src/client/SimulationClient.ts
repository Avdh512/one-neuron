import type { ClientMessage, WorkerMessage } from '../simulation/protocol';
import type {
  AnalyticsBundle,
  EnvironmentEventName,
  FoodKind,
  SerializedSimulation,
  SimulationConfig,
  Snapshot,
} from '../simulation/types';
import type { SerializedExport } from '../simulation/engine';

type SnapshotListener = (snapshot: Snapshot) => void;
type AnalyticsListener = (analytics: AnalyticsBundle) => void;
type ErrorListener = (message: string) => void;

/**
 * Main-thread proxy for the simulation worker. The UI and renderer only ever
 * see immutable snapshots; all simulation state lives in the worker.
 */
export class SimulationClient {
  private worker: Worker;
  private snapshotListeners = new Set<SnapshotListener>();
  private analyticsListeners = new Set<AnalyticsListener>();
  private errorListeners = new Set<ErrorListener>();
  private pending = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  private nextRequestId = 1;
  private initResolve: (() => void) | null = null;
  private initialized = false;
  private readyQueue: ClientMessage[] = [];

  constructor() {
    this.worker = new Worker(new URL('../workers/simulation.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const msg = event.data;
      if (msg.type === 'snapshot') {
        if (!this.initialized) {
          this.initialized = true;
          this.initResolve?.();
          this.initResolve = null;
          const queued = this.readyQueue;
          this.readyQueue = [];
          for (const m of queued) this.worker.postMessage(m);
        }
        for (const fn of this.snapshotListeners) fn(msg.snapshot);
      } else if (msg.type === 'analytics') {
        for (const fn of this.analyticsListeners) fn(msg.analytics);
      } else if (msg.type === 'export') {
        const pending = this.pending.get(msg.requestId);
        if (pending) {
          this.pending.delete(msg.requestId);
          pending.resolve(msg.data as never);
        }
      } else if (msg.type === 'error') {
        for (const fn of this.errorListeners) fn(msg.message);
      }
    };
    this.worker.onerror = (event) => {
      for (const fn of this.errorListeners) fn(event.message || 'Simulation worker error');
    };
  }

  onSnapshot(fn: SnapshotListener): () => void {
    this.snapshotListeners.add(fn);
    return () => this.snapshotListeners.delete(fn);
  }

  onAnalytics(fn: AnalyticsListener): () => void {
    this.analyticsListeners.add(fn);
    return () => this.analyticsListeners.delete(fn);
  }

  onError(fn: ErrorListener): () => void {
    this.errorListeners.add(fn);
    return () => this.errorListeners.delete(fn);
  }

  private send(message: ClientMessage): void {
    if (!this.initialized && message.type !== 'init') {
      this.readyQueue.push(message);
      return;
    }
    this.worker.postMessage(message);
  }

  private waitForInit(): Promise<void> {
    if (this.initialized) return Promise.resolve();
    return new Promise((resolve) => {
      const prev = this.initResolve;
      this.initResolve = () => {
        prev?.();
        resolve();
      };
    });
  }

  async initNew(config: SimulationConfig, seed: number, playing = true, speed = 1): Promise<void> {
    this.initialized = false;
    this.worker.postMessage({ type: 'init', config, seed, playing, speed } satisfies ClientMessage);
    await this.waitForInit();
  }

  async initSerialized(serialized: SerializedSimulation, playing = true): Promise<void> {
    this.initialized = false;
    this.worker.postMessage({ type: 'init', serialized, playing } satisfies ClientMessage);
    await this.waitForInit();
  }

  reset(config: SimulationConfig, seed: number): void {
    this.send({ type: 'reset', config, seed });
  }

  play(playing: boolean): void {
    this.send({ type: 'play', playing });
  }

  step(): void {
    this.send({ type: 'step' });
  }

  setSpeed(speed: number): void {
    this.send({ type: 'speed', speed });
  }

  applyConfig(config: SimulationConfig): void {
    this.send({ type: 'applyConfig', config });
  }

  select(organismId: number | null): void {
    this.send({ type: 'select', organismId });
  }

  viewAncestor(ancestorId: number | null): void {
    this.send({ type: 'viewAncestor', ancestorId });
  }

  compare(organismId: number | null): void {
    this.send({ type: 'compare', organismId });
  }

  triggerEvent(kind: EnvironmentEventName): void {
    this.send({ type: 'event', kind });
  }

  addFood(pos?: [number, number, number], kind: FoodKind = 'phytoplankton', count = 5): void {
    this.send({ type: 'addFood', pos, kind, count });
  }

  clearFood(): void {
    this.send({ type: 'clearFood' });
  }

  addFounders(count: number): void {
    this.send({ type: 'addFounders', count });
  }

  private request<T>(what: 'serialize' | 'genome' | 'lineage', organismId?: number | null): Promise<T> {
    const requestId = this.nextRequestId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(requestId, { resolve: resolve as (v: never) => void, reject });
      this.send({ type: 'export', requestId, what, organismId });
    });
  }

  exportState(): Promise<SerializedSimulation> {
    return this.request<SerializedSimulation>('serialize');
  }

  exportGenome(organismId?: number | null): Promise<SerializedExport> {
    return this.request<SerializedExport>('genome', organismId);
  }

  exportLineage(organismId?: number | null): Promise<SerializedExport> {
    return this.request<SerializedExport>('lineage', organismId);
  }
}
