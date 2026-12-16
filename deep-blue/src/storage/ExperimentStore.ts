import type { ExperimentMode, SerializedSimulation } from '../simulation/types';

export interface ExperimentSummary {
  time: number;
  generation: number;
  maxGeneration: number;
  population: number;
  speciesCount: number;
  extinctSpecies: number;
  avgFitness: number;
  maxFitness: number;
  avgNeurons: number;
  avgSpeed: number;
  foodStock: number;
  seed: number;
}

export interface StoredExperiment {
  id: string;
  name: string;
  mode: ExperimentMode;
  createdAt: number;
  updatedAt: number;
  summary: ExperimentSummary;
  state: SerializedSimulation;
}

const DB_NAME = 'deepblue-research';
const DB_VERSION = 1;
const STORE = 'experiments';
const ACTIVE_KEY = 'deepblue.activeExperimentId';

/** IndexedDB persistence for complete experiments + autosave/resume. */
export class ExperimentStore {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private memory = new Map<string, StoredExperiment>();
  private available = typeof indexedDB !== 'undefined';

  private open(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      const attempt = new Promise<IDBDatabase>((resolve, reject) => {
        if (!this.available) {
          reject(new Error('IndexedDB unavailable'));
          return;
        }
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            const os = db.createObjectStore(STORE, { keyPath: 'id' });
            os.createIndex('updatedAt', 'updatedAt', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('Could not open experiment store'));
      });
      this.dbPromise = attempt.catch((err: unknown) => {
        this.available = false;
        throw err;
      });
    }
    return this.dbPromise;
  }

  async list(): Promise<StoredExperiment[]> {
    try {
      const db = await this.open();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => {
          const rows = (req.result as StoredExperiment[]) ?? [];
          rows.sort((a, b) => b.updatedAt - a.updatedAt);
          resolve(rows);
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return Array.from(this.memory.values()).sort((a, b) => b.updatedAt - a.updatedAt);
    }
  }

  async get(id: string): Promise<StoredExperiment | null> {
    try {
      const db = await this.open();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(id);
        req.onsuccess = () => resolve((req.result as StoredExperiment | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return this.memory.get(id) ?? null;
    }
  }

  async put(record: StoredExperiment): Promise<void> {
    try {
      const db = await this.open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.memory.set(record.id, record);
      // Last-resort small fallback: summaries only if IndexedDB quota fails.
      try {
        const rows = (await this.listSummaryFallback()).filter((r) => r.id !== record.id);
        rows.unshift({ ...record, state: undefined as unknown as SerializedSimulation });
        localStorage.setItem('deepblue.fallbackExperiments', JSON.stringify(rows.slice(0, 8)));
      } catch {
        /* ignore quota errors */
      }
    }
  }

  private async listSummaryFallback(): Promise<StoredExperiment[]> {
    try {
      const raw = localStorage.getItem('deepblue.fallbackExperiments');
      return raw ? (JSON.parse(raw) as StoredExperiment[]) : [];
    } catch {
      return [];
    }
  }

  async remove(id: string): Promise<void> {
    try {
      const db = await this.open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.memory.delete(id);
    }
  }

  getActiveId(): string | null {
    try {
      return localStorage.getItem(ACTIVE_KEY);
    } catch {
      return null;
    }
  }

  setActiveId(id: string | null): void {
    try {
      if (id) localStorage.setItem(ACTIVE_KEY, id);
      else localStorage.removeItem(ACTIVE_KEY);
    } catch {
      /* storage disabled */
    }
  }
}

export function makeExperimentId(): string {
  return `exp-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function summarize(snapshot: {
  time: number;
  generation: number;
  maxGeneration: number;
  summary: {
    population: number;
    speciesCount: number;
    extinctSpecies: number;
    avgFitness: number;
    maxFitness: number;
    avgNeurons: number;
    avgSpeed: number;
    foodStock: number;
  };
  seed: number;
}): ExperimentSummary {
  return {
    time: snapshot.time,
    generation: snapshot.generation,
    maxGeneration: snapshot.maxGeneration,
    population: snapshot.summary.population,
    speciesCount: snapshot.summary.speciesCount,
    extinctSpecies: snapshot.summary.extinctSpecies,
    avgFitness: snapshot.summary.avgFitness,
    maxFitness: snapshot.summary.maxFitness,
    avgNeurons: snapshot.summary.avgNeurons,
    avgSpeed: snapshot.summary.avgSpeed,
    foodStock: snapshot.summary.foodStock,
    seed: snapshot.seed,
  };
}
