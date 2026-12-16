import type { ExperimentMeta, SavedExperiment } from '../core/types';
import type { SimMode } from '../core/config';

const DB_NAME = 'evolution-lab';
const DB_VERSION = 1;
const STORE = 'experiments';
const FALLBACK_KEY = 'evolution-lab.saves.v1';

function makeId(): string {
  return `exp-${Date.now().toString(36)}-${Math.floor(Math.random() * 0xffffff).toString(36)}`;
}

/**
 * IndexedDB-backed experiment store with a localStorage/memory fallback for
 * environments where IndexedDB is unavailable or blocked.
 */
export class SaveManager {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memory = new Map<string, SavedExperiment>();

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve) => {
      try {
        if (typeof indexedDB === 'undefined') {
          resolve(null);
          return;
        }
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE, { keyPath: 'meta.id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  private readFallback(): SavedExperiment[] {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      if (!raw) return Array.from(this.memory.values());
      const arr = JSON.parse(raw) as SavedExperiment[];
      const map = new Map<string, SavedExperiment>();
      for (const s of arr) map.set(s.meta.id, s);
      for (const [id, s] of this.memory) map.set(id, s);
      return Array.from(map.values());
    } catch {
      return Array.from(this.memory.values());
    }
  }

  private writeFallback(list: SavedExperiment[]): void {
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(list));
    } catch {
      // Quota exceeded or unavailable: memory remains the source of truth.
      for (const s of list) this.memory.set(s.meta.id, s);
    }
  }

  private async all(): Promise<SavedExperiment[]> {
    const db = await this.openDb();
    if (!db) return this.readFallback();
    try {
      return await new Promise<SavedExperiment[]>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => resolve((req.result as SavedExperiment[]) ?? []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return this.readFallback();
    }
  }

  async list(): Promise<ExperimentMeta[]> {
    const list = await this.all();
    return list
      .map((s) => ({ ...s.meta, auto: s.meta.auto }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async get(id: string): Promise<SavedExperiment | null> {
    const db = await this.openDb();
    if (!db) {
      const found = this.readFallback().find((s) => s.meta.id === id) ?? null;
      if (found) this.memory.set(id, found);
      return found;
    }
    try {
      return await new Promise<SavedExperiment | null>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(id);
        req.onsuccess = () => resolve((req.result as SavedExperiment | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return this.readFallback().find((s) => s.meta.id === id) ?? null;
    }
  }

  async save(input: {
    id?: string;
    name: string;
    seed: number;
    mode: SimMode;
    generation: number;
    simTime: number;
    state: unknown;
    auto?: boolean;
    existingCreatedAt?: number;
  }): Promise<ExperimentMeta> {
    const now = Date.now();
    const id = input.id ?? makeId();
    const existing = input.id ? await this.get(input.id) : null;
    const meta: ExperimentMeta = {
      id,
      name: input.name.trim() || 'Untitled experiment',
      createdAt: input.existingCreatedAt ?? existing?.meta.createdAt ?? now,
      updatedAt: now,
      seed: input.seed >>> 0,
      mode: input.mode,
      generation: input.generation,
      simTime: input.simTime,
      auto: !!input.auto,
    };
    const record: SavedExperiment = { version: 1, meta, state: input.state };
    const db = await this.openDb();
    if (db) {
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(record);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
        return meta;
      } catch {
        // fall through to fallback
      }
    }
    const list = this.readFallback().filter((s) => s.meta.id !== id);
    list.push(record);
    this.memory.set(id, record);
    this.writeFallback(list);
    return meta;
  }

  async remove(id: string): Promise<void> {
    const db = await this.openDb();
    if (db) {
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        return;
      } catch {
        // fall through
      }
    }
    this.memory.delete(id);
    this.writeFallback(this.readFallback().filter((s) => s.meta.id !== id));
  }

  async duplicate(id: string, newName?: string): Promise<ExperimentMeta | null> {
    const src = await this.get(id);
    if (!src) return null;
    return this.save({
      name: newName ?? `${src.meta.name} (copy)`,
      seed: src.meta.seed,
      mode: src.meta.mode,
      generation: src.meta.generation,
      simTime: src.meta.simTime,
      state: src.state,
      auto: false,
    });
  }

  async exportJson(id: string): Promise<string | null> {
    const src = await this.get(id);
    if (!src) return null;
    return JSON.stringify({ ...src, exportedAt: new Date().toISOString() }, null, 2);
  }
}
