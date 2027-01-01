import { openDB, type IDBPDatabase } from 'idb';
import { DEFAULT_GLOBAL_PRESETS } from '../domain/presets';
import type { GlobalPresets, Project, WallSurface } from '../domain/types';

const DB_NAME = 'mudwork-calc-db';
const DB_VERSION = 1;
const STORE_META = 'meta';
const STORE_PROJECTS = 'projects';
const FALLBACK_KEY = 'mudwork_calc_fallback_v1';

export type StorageMode = 'indexedDB' | 'localStorage' | 'memory';

export interface LoadedAppState {
  projects: Project[];
  globalPresets: GlobalPresets;
  storageMode: StorageMode;
}

export interface SaveResult {
  storageMode: StorageMode;
  persisted: boolean;
}

export interface AppRepository {
  loadState(): Promise<LoadedAppState>;
  saveProjects(projects: Project[]): Promise<SaveResult>;
  saveGlobalPresets(presets: GlobalPresets): Promise<SaveResult>;
  requestPersistentStorage(): Promise<boolean>;
}

export interface RepositoryOptions {
  forceFallback?: boolean;
  fallbackStorage?: Storage;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createRectangularWalls(
  lengthM: number,
  widthM: number,
  heightM: number,
): WallSurface[] {
  const l = Number.isFinite(lengthM) && lengthM > 0 ? lengthM : 0;
  const w = Number.isFinite(widthM) && widthM > 0 ? widthM : 0;
  const h = Number.isFinite(heightM) && heightM > 0 ? heightM : 0;
  return [
    { id: generateId('wall'), name: 'A牆（長邊1）', lengthM: l, heightM: h },
    { id: generateId('wall'), name: 'B牆（寬邊1）', lengthM: w, heightM: h },
    { id: generateId('wall'), name: 'C牆（長邊2）', lengthM: l, heightM: h },
    { id: generateId('wall'), name: 'D牆（寬邊2）', lengthM: w, heightM: h },
  ];
}

export function mergeImportedProjects(
  existing: Project[],
  incoming: Project[],
  strategy: 'keep_both' | 'overwrite',
): Project[] {
  const byId = new Map<string, Project>();
  for (const p of existing) {
    byId.set(p.id, structuredClone(p));
  }

  for (const inc of incoming) {
    const cloned = structuredClone(inc);
    if (!byId.has(cloned.id)) {
      byId.set(cloned.id, cloned);
    } else if (strategy === 'overwrite') {
      byId.set(cloned.id, cloned);
    } else {
      const newId = generateId('proj');
      cloned.id = newId;
      cloned.name = `${cloned.name}（匯入副本）`;
      cloned.updatedAt = new Date().toISOString();
      byId.set(newId, cloned);
    }
  }

  return Array.from(byId.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

interface FallbackPayload {
  projects: Project[];
  globalPresets: GlobalPresets;
}

function readFallback(storage: Storage | null): FallbackPayload {
  if (!storage) {
    return { projects: [], globalPresets: structuredClone(DEFAULT_GLOBAL_PRESETS) };
  }
  try {
    const raw = storage.getItem(FALLBACK_KEY);
    if (!raw) {
      return { projects: [], globalPresets: structuredClone(DEFAULT_GLOBAL_PRESETS) };
    }
    const parsed = JSON.parse(raw) as Partial<FallbackPayload>;
    return {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      globalPresets: parsed.globalPresets
        ? { ...structuredClone(DEFAULT_GLOBAL_PRESETS), ...parsed.globalPresets }
        : structuredClone(DEFAULT_GLOBAL_PRESETS),
    };
  } catch {
    return { projects: [], globalPresets: structuredClone(DEFAULT_GLOBAL_PRESETS) };
  }
}

function writeFallback(storage: Storage | null, data: FallbackPayload): boolean {
  if (!storage) return false;
  try {
    storage.setItem(FALLBACK_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function createRepository(options: RepositoryOptions = {}): AppRepository {
  let dbPromise: Promise<IDBPDatabase> | null = null;
  let useFallback = Boolean(options.forceFallback);
  const fallbackStore: Storage | null =
    options.fallbackStorage ?? (typeof localStorage !== 'undefined' ? localStorage : null);

  let memState: FallbackPayload = {
    projects: [],
    globalPresets: structuredClone(DEFAULT_GLOBAL_PRESETS),
  };

  async function getDb(): Promise<IDBPDatabase | null> {
    if (useFallback || typeof indexedDB === 'undefined') {
      useFallback = true;
      return null;
    }
    if (!dbPromise) {
      dbPromise = openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(STORE_META)) {
            db.createObjectStore(STORE_META);
          }
          if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
            db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
          }
        },
      });
    }
    try {
      return await dbPromise;
    } catch {
      useFallback = true;
      dbPromise = null;
      return null;
    }
  }

  return {
    async loadState(): Promise<LoadedAppState> {
      const db = await getDb();
      if (!db) {
        memState = readFallback(fallbackStore);
        return {
          projects: memState.projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
          globalPresets: memState.globalPresets,
          storageMode: fallbackStore ? 'localStorage' : 'memory',
        };
      }
      try {
        const projects = (await db.getAll(STORE_PROJECTS)) as Project[];
        const savedPresets = (await db.get(STORE_META, 'globalPresets')) as
          | GlobalPresets
          | undefined;
        const globalPresets = savedPresets
          ? { ...structuredClone(DEFAULT_GLOBAL_PRESETS), ...savedPresets }
          : structuredClone(DEFAULT_GLOBAL_PRESETS);
        projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        memState = { projects, globalPresets };
        return { projects, globalPresets, storageMode: 'indexedDB' };
      } catch {
        useFallback = true;
        memState = readFallback(fallbackStore);
        return {
          projects: memState.projects,
          globalPresets: memState.globalPresets,
          storageMode: fallbackStore ? 'localStorage' : 'memory',
        };
      }
    },

    async saveProjects(projects: Project[]): Promise<SaveResult> {
      memState = { ...memState, projects: structuredClone(projects) };
      const db = await getDb();
      if (!db) {
        const ok = writeFallback(fallbackStore, memState);
        return { storageMode: ok ? 'localStorage' : 'memory', persisted: ok };
      }
      try {
        const tx = db.transaction(STORE_PROJECTS, 'readwrite');
        await tx.store.clear();
        for (const proj of projects) {
          await tx.store.put(proj);
        }
        await tx.done;
        return { storageMode: 'indexedDB', persisted: true };
      } catch {
        useFallback = true;
        const ok = writeFallback(fallbackStore, memState);
        return { storageMode: ok ? 'localStorage' : 'memory', persisted: ok };
      }
    },

    async saveGlobalPresets(presets: GlobalPresets): Promise<SaveResult> {
      memState = { ...memState, globalPresets: structuredClone(presets) };
      const db = await getDb();
      if (!db) {
        const ok = writeFallback(fallbackStore, memState);
        return { storageMode: ok ? 'localStorage' : 'memory', persisted: ok };
      }
      try {
        await db.put(STORE_META, presets, 'globalPresets');
        return { storageMode: 'indexedDB', persisted: true };
      } catch {
        useFallback = true;
        const ok = writeFallback(fallbackStore, memState);
        return { storageMode: ok ? 'localStorage' : 'memory', persisted: ok };
      }
    },

    async requestPersistentStorage(): Promise<boolean> {
      try {
        if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
          return await navigator.storage.persist();
        }
      } catch {
        // Ignore browser restriction
      }
      return false;
    },
  };
}
