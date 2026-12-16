import type { SimConfig } from '../core/config';
import type { EngineCommand } from '../core/SimulationEngine';
import type { Snapshot } from '../core/types';

export type WorkerRequestPayload =
  | { type: 'init'; seed: number; config: SimConfig }
  | { type: 'advance'; steps: number; withSnapshot: boolean }
  | { type: 'command'; command: EngineCommand }
  | { type: 'snapshot' }
  | { type: 'serialize' }
  | { type: 'loadState'; state: unknown }
  | { type: 'exportCsv' }
  | { type: 'exportGenomes' }
  | { type: 'exportBest' }
  | { type: 'exportAltitudeChampion' };

export type WorkerRequest = WorkerRequestPayload & { id: number };

export type WorkerResponse =
  | { id: number; ok: true; kind: 'snapshot'; snapshot: Snapshot }
  | {
      id: number;
      ok: true;
      kind: 'advance';
      snapshot?: Snapshot;
      tick: number;
      simTime: number;
      generation: number;
    }
  | { id: number; ok: true; kind: 'data'; data: unknown }
  | { id: number; ok: false; error: string };

export type AdvanceResult = Extract<WorkerResponse, { kind: 'advance' }>;
