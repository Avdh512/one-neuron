import type {
  AnalyticsBundle,
  EnvironmentEventName,
  FoodKind,
  SerializedSimulation,
  SimulationConfig,
  Snapshot,
} from './types';
import type { SerializedExport } from './engine';

export type ClientMessage =
  | { type: 'init'; serialized?: SerializedSimulation; config?: SimulationConfig; seed?: number; playing?: boolean; speed?: number }
  | { type: 'reset'; config: SimulationConfig; seed?: number }
  | { type: 'play'; playing: boolean }
  | { type: 'step' }
  | { type: 'speed'; speed: number }
  | { type: 'applyConfig'; config: SimulationConfig }
  | { type: 'select'; organismId: number | null }
  | { type: 'viewAncestor'; ancestorId: number | null }
  | { type: 'compare'; organismId: number | null }
  | { type: 'event'; kind: EnvironmentEventName }
  | { type: 'addFood'; pos?: [number, number, number]; kind?: FoodKind; count?: number }
  | { type: 'clearFood' }
  | { type: 'addFounders'; count: number }
  | { type: 'export'; requestId: number; what: 'serialize' | 'genome' | 'lineage'; organismId?: number | null };

export type WorkerMessage =
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'analytics'; analytics: AnalyticsBundle }
  | { type: 'export'; requestId: number; data: SerializedSimulation | SerializedExport }
  | { type: 'error'; message: string; context?: string };
