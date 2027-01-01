import { describe, it, expect, beforeEach } from 'vitest';
import {
  createRectangularWalls,
  createRepository,
  mergeImportedProjects,
} from '../../src/storage/repository';
import { DEFAULT_GLOBAL_PRESETS } from '../../src/domain/presets';
import type { Project } from '../../src/domain/types';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

const sampleProject: Project = {
  id: 'p-1',
  name: '大安區林宅 3F',
  siteDate: '2027-01-01',
  note: '',
  defaultUnit: 'cm',
  updatedAt: '2027-01-01T10:00:00Z',
  rooms: [],
};

describe('offline repository and merge helpers', () => {
  let memStorage: Storage;

  beforeEach(() => {
    memStorage = createMemoryStorage();
  });

  it('falls back cleanly to localStorage when IndexedDB is unavailable', async () => {
    const repo = createRepository({ forceFallback: true, fallbackStorage: memStorage });
    const initial = await repo.loadState();
    expect(initial.storageMode).toBe('localStorage');
    expect(initial.projects).toEqual([]);
    expect(initial.globalPresets.brick.halfBrickPerSqm).toBe(68);

    await repo.saveProjects([sampleProject]);
    const updatedPresets = structuredClone(DEFAULT_GLOBAL_PRESETS);
    updatedPresets.brick.halfBrickPerSqm = 70;
    await repo.saveGlobalPresets(updatedPresets);

    const reloaded = await repo.loadState();
    expect(reloaded.projects).toHaveLength(1);
    expect(reloaded.projects[0].name).toBe('大安區林宅 3F');
    expect(reloaded.globalPresets.brick.halfBrickPerSqm).toBe(70);
  });

  it('reports persisted=false and memory mode when fallback storage throws QuotaExceededError', async () => {
    const quotaStorage: Storage = {
      ...memStorage,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const repo = createRepository({ forceFallback: true, fallbackStorage: quotaStorage });
    await repo.loadState();
    const status = await repo.saveProjects([sampleProject]);
    expect(status.persisted).toBe(false);
    expect(status.storageMode).toBe('memory');
  });

  it('merges imported projects safely under keep_both and overwrite strategies', () => {
    const existing: Project[] = [sampleProject];
    const incoming: Project[] = [
      { ...sampleProject, name: '林宅新版' },
      { ...sampleProject, id: 'p-2', name: '信義區陳宅' },
    ];

    const kept = mergeImportedProjects(existing, incoming, 'keep_both');
    expect(kept).toHaveLength(3);
    expect(kept.find((p) => p.id === 'p-1')?.name).toBe('大安區林宅 3F');
    expect(kept.some((p) => p.name.includes('林宅新版（匯入副本）') && p.id !== 'p-1')).toBe(true);
    expect(kept.some((p) => p.id === 'p-2')).toBe(true);

    const overwritten = mergeImportedProjects(existing, incoming, 'overwrite');
    expect(overwritten).toHaveLength(2);
    expect(overwritten.find((p) => p.id === 'p-1')?.name).toBe('林宅新版');
    expect(overwritten.find((p) => p.id === 'p-2')?.name).toBe('信義區陳宅');
  });

  it('generates 4 walls for rectangular room quick-build', () => {
    const walls = createRectangularWalls(2.4, 1.8, 2.6);
    expect(walls).toHaveLength(4);
    expect(walls.map((w) => w.lengthM)).toEqual([2.4, 1.8, 2.4, 1.8]);
    expect(walls.every((w) => w.heightM === 2.6)).toBe(true);
    expect(new Set(walls.map((w) => w.id)).size).toBe(4);
  });
});
