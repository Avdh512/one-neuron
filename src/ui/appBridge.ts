import type { EnvironmentEventName, ExperimentMode, LearningMode } from '../simulation/types';

export type TabId = 'ocean' | 'organisms' | 'neural' | 'species' | 'evolution' | 'analytics' | 'experiments';

export const TAB_IDS: TabId[] = ['ocean', 'organisms', 'neural', 'species', 'evolution', 'analytics', 'experiments'];

/** Narrow bridge interface between App and workspace components (avoids circular imports). */
export interface AppBridge {
  getTab(): TabId;
  setTab(tab: TabId): void;
  selectOrganism(id: number): void;
  inspectInOcean(id: number): void;
  followSelected(): void;
  isFollowing(): boolean;
  setCompare(organismId: number | null): void;
  viewAncestor(ancestorId: number | null): void;
  startNewExperiment(mode: ExperimentMode): void;
  duplicateCurrentExperiment(): void;
  resetCurrent(): void;
  saveCurrent(): Promise<void>;
  saveCheckpoint(): Promise<void>;
  loadExperiment(id: string): Promise<void>;
  deleteExperiment(id: string): Promise<void>;
  renameExperiment(): void;
  getStoredExperiments(): Promise<import('../storage/ExperimentStore').StoredExperiment[]>;
  triggerEvent(kind: EnvironmentEventName): void;
  exportCSV(): void;
  exportGenome(): void;
  exportLineage(): void;
  addPrimitiveFounders(count: number): void;
  setAdaptive(enabled: boolean): void;
  setLearningMode(mode: LearningMode): void;
  notify(text: string, kind?: 'info' | 'good' | 'warn' | 'error'): void;
}
