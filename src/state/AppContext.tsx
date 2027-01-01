import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  mergeRoomsIntoProject,
  rekeyRoomForMerge,
  type SharePayload,
} from '../domain/handover';
import { createDefaultWorkItemParams, DEFAULT_GLOBAL_PRESETS } from '../domain/presets';
import { applyGlobalPresetsPreservingIdentity } from '../domain/roomHelpers';
import type {
  BackupPayload,
  GlobalPresets,
  Project,
  Room,
  Unit,
  WorkItem,
  WorkItemType,
} from '../domain/types';
import {
  createRepository,
  generateId,
  mergeImportedProjects,
  type StorageMode,
} from '../storage/repository';

export type SaveStatus = 'loading' | 'saved' | 'saving' | 'fallback' | 'error';

interface AppContextValue {
  projects: Project[];
  globalPresets: GlobalPresets;
  storageMode: StorageMode;
  saveStatus: SaveStatus;
  isReady: boolean;
  createProject: (name: string, siteDate: string, note?: string, unit?: Unit) => Project;
  updateProject: (projectId: string, updater: (prev: Project) => Project) => void;
  deleteProject: (projectId: string) => void;
  addRoomToProject: (projectId: string, room: Room) => void;
  createDefaultRoom: (name: string) => Room;
  createWorkItemWithSnapshot: (type: WorkItemType) => WorkItem;
  applyCurrentGlobalPresetsToWorkItem: (
    projectId: string,
    roomId: string,
    workItemId: string,
  ) => void;
  updateGlobalPresets: (presets: GlobalPresets) => void;
  resetGlobalPresets: () => void;
  importBackup: (
    payload: BackupPayload,
    strategy: 'keep_both' | 'overwrite',
    includePresets?: boolean,
  ) => void;
  mergeShareIntoProject: (projectId: string, incomingRooms: Room[]) => void;
  importShareAsNewProject: (payload: SharePayload) => Project;
}

const AppContext = createContext<AppContextValue | null>(null);

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const repoRef = useRef(createRepository());
  const [projects, setProjects] = useState<Project[]>([]);
  const [globalPresets, setGlobalPresets] = useState<GlobalPresets>(() =>
    structuredClone(DEFAULT_GLOBAL_PRESETS),
  );
  const [storageMode, setStorageMode] = useState<StorageMode>('indexedDB');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('loading');
  const [isReady, setIsReady] = useState(false);

  const projectsTimerRef = useRef<number | null>(null);
  const presetsTimerRef = useRef<number | null>(null);
  const pendingProjectsRef = useRef<Project[] | null>(null);
  const pendingPresetsRef = useRef<GlobalPresets | null>(null);

  const flushPendingSaves = useCallback(() => {
    if (projectsTimerRef.current !== null) {
      window.clearTimeout(projectsTimerRef.current);
      projectsTimerRef.current = null;
    }
    if (presetsTimerRef.current !== null) {
      window.clearTimeout(presetsTimerRef.current);
      presetsTimerRef.current = null;
    }
    if (pendingProjectsRef.current) {
      const toSave = pendingProjectsRef.current;
      pendingProjectsRef.current = null;
      void repoRef.current.saveProjects(toSave).then((res) => {
        setStorageMode(res.storageMode);
        setSaveStatus(!res.persisted ? 'error' : res.storageMode === 'indexedDB' ? 'saved' : 'fallback');
      });
    }
    if (pendingPresetsRef.current) {
      const toSave = pendingPresetsRef.current;
      pendingPresetsRef.current = null;
      void repoRef.current.saveGlobalPresets(toSave).then((res) => {
        setStorageMode(res.storageMode);
        setSaveStatus(!res.persisted ? 'error' : res.storageMode === 'indexedDB' ? 'saved' : 'fallback');
      });
    }
  }, []);

  useEffect(() => {
    let active = true;
    repoRef.current.loadState().then((loaded) => {
      if (!active) return;
      setProjects(loaded.projects);
      setGlobalPresets(loaded.globalPresets);
      setStorageMode(loaded.storageMode);
      setSaveStatus(
        loaded.storageMode === 'indexedDB'
          ? 'saved'
          : loaded.storageMode === 'localStorage'
            ? 'fallback'
            : 'error',
      );
      setIsReady(true);
      void repoRef.current.requestPersistentStorage();
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onPageHide = () => flushPendingSaves();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushPendingSaves();
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flushPendingSaves]);

  const scheduleSaveProjects = useCallback((nextProjects: Project[]) => {
    pendingProjectsRef.current = nextProjects;
    setSaveStatus('saving');
    if (projectsTimerRef.current !== null) {
      window.clearTimeout(projectsTimerRef.current);
    }
    projectsTimerRef.current = window.setTimeout(() => {
      projectsTimerRef.current = null;
      const toSave = pendingProjectsRef.current;
      pendingProjectsRef.current = null;
      if (!toSave) return;
      void repoRef.current.saveProjects(toSave).then((res) => {
        setStorageMode(res.storageMode);
        setSaveStatus(!res.persisted ? 'error' : res.storageMode === 'indexedDB' ? 'saved' : 'fallback');
      });
    }, 250);
  }, []);

  const scheduleSavePresets = useCallback((nextPresets: GlobalPresets) => {
    pendingPresetsRef.current = nextPresets;
    setSaveStatus('saving');
    if (presetsTimerRef.current !== null) {
      window.clearTimeout(presetsTimerRef.current);
    }
    presetsTimerRef.current = window.setTimeout(() => {
      presetsTimerRef.current = null;
      const toSave = pendingPresetsRef.current;
      pendingPresetsRef.current = null;
      if (!toSave) return;
      void repoRef.current.saveGlobalPresets(toSave).then((res) => {
        setStorageMode(res.storageMode);
        setSaveStatus(!res.persisted ? 'error' : res.storageMode === 'indexedDB' ? 'saved' : 'fallback');
      });
    }, 250);
  }, []);

  const createDefaultRoom = useCallback((name: string): Room => {
    return {
      id: generateId('room'),
      name: name.trim() || '新空間',
      note: '',
      walls: [],
      floors: [],
      openings: [],
      workItems: [],
    };
  }, []);

  const createWorkItemWithSnapshot = useCallback(
    (type: WorkItemType): WorkItem => ({
      id: generateId('wi'),
      type,
      enabled: true,
      params: createDefaultWorkItemParams(type, globalPresets),
    }),
    [globalPresets],
  );

  const createProject = useCallback(
    (name: string, siteDate?: string, note = '', unit?: Unit): Project => {
      const proj: Project = {
        id: generateId('proj'),
        name: name.trim() || '未命名案場',
        siteDate: siteDate || getTodayDateString(),
        note: note.trim(),
        defaultUnit: unit ?? globalPresets.defaultUnit,
        updatedAt: new Date().toISOString(),
        rooms: [createDefaultRoom('主浴')],
      };
      setProjects((prev) => {
        const next = [proj, ...prev];
        scheduleSaveProjects(next);
        return next;
      });
      return proj;
    },
    [createDefaultRoom, globalPresets.defaultUnit, scheduleSaveProjects],
  );

  const updateProject = useCallback(
    (projectId: string, updater: (prev: Project) => Project) => {
      setProjects((prev) => {
        const next = prev
          .map((p) => {
            if (p.id !== projectId) return p;
            const updated = updater(p);
            return { ...updated, updatedAt: new Date().toISOString() };
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        scheduleSaveProjects(next);
        return next;
      });
    },
    [scheduleSaveProjects],
  );

  const deleteProject = useCallback(
    (projectId: string) => {
      setProjects((prev) => {
        const next = prev.filter((p) => p.id !== projectId);
        scheduleSaveProjects(next);
        return next;
      });
    },
    [scheduleSaveProjects],
  );

  const addRoomToProject = useCallback(
    (projectId: string, room: Room) => {
      updateProject(projectId, (prev) => ({
        ...prev,
        rooms: [...prev.rooms, room],
      }));
    },
    [updateProject],
  );

  const applyCurrentGlobalPresetsToWorkItem = useCallback(
    (projectId: string, roomId: string, workItemId: string) => {
      updateProject(projectId, (prev) => ({
        ...prev,
        rooms: prev.rooms.map((room) => {
          if (room.id !== roomId) return room;
          return {
            ...room,
            workItems: room.workItems.map((wi) => {
              if (wi.id !== workItemId) return wi;
              return applyGlobalPresetsPreservingIdentity(wi, globalPresets);
            }),
          };
        }),
      }));
    },
    [globalPresets, updateProject],
  );

  const updateGlobalPresets = useCallback(
    (presets: GlobalPresets) => {
      const cloned = structuredClone(presets);
      setGlobalPresets(cloned);
      scheduleSavePresets(cloned);
    },
    [scheduleSavePresets],
  );

  const resetGlobalPresets = useCallback(() => {
    const fresh = structuredClone(DEFAULT_GLOBAL_PRESETS);
    setGlobalPresets(fresh);
    scheduleSavePresets(fresh);
  }, [scheduleSavePresets]);

  const importBackup = useCallback(
    (payload: BackupPayload, strategy: 'keep_both' | 'overwrite', includePresets = false) => {
      setProjects((prev) => {
        const next = mergeImportedProjects(prev, payload.projects, strategy);
        scheduleSaveProjects(next);
        return next;
      });
      if (includePresets) {
        const nextPresets = structuredClone(payload.globalPresets);
        setGlobalPresets(nextPresets);
        scheduleSavePresets(nextPresets);
      }
    },
    [scheduleSavePresets, scheduleSaveProjects],
  );

  const mergeShareIntoProject = useCallback(
    (projectId: string, incomingRooms: Room[]) => {
      updateProject(projectId, (prev) => mergeRoomsIntoProject(prev, incomingRooms));
    },
    [updateProject],
  );

  const importShareAsNewProject = useCallback(
    (payload: SharePayload): Project => {
      const usedNames: string[] = [];
      const rekeyedRooms = payload.rooms.map((r) => {
        const next = rekeyRoomForMerge(r, usedNames);
        usedNames.push(next.name);
        return next;
      });
      const proj: Project = {
        id: generateId('proj'),
        name: payload.projectName.trim() || '交接匯入案場',
        siteDate: payload.siteDate || getTodayDateString(),
        note: payload.note.trim(),
        defaultUnit: payload.defaultUnit,
        updatedAt: new Date().toISOString(),
        rooms: rekeyedRooms,
      };
      setProjects((prev) => {
        const next = [proj, ...prev];
        scheduleSaveProjects(next);
        return next;
      });
      return proj;
    },
    [scheduleSaveProjects],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      projects,
      globalPresets,
      storageMode,
      saveStatus,
      isReady,
      createProject,
      updateProject,
      deleteProject,
      addRoomToProject,
      createDefaultRoom,
      createWorkItemWithSnapshot,
      applyCurrentGlobalPresetsToWorkItem,
      updateGlobalPresets,
      resetGlobalPresets,
      importBackup,
      mergeShareIntoProject,
      importShareAsNewProject,
    }),
    [
      projects,
      globalPresets,
      storageMode,
      saveStatus,
      isReady,
      createProject,
      updateProject,
      deleteProject,
      addRoomToProject,
      createDefaultRoom,
      createWorkItemWithSnapshot,
      applyCurrentGlobalPresetsToWorkItem,
      updateGlobalPresets,
      resetGlobalPresets,
      importBackup,
      mergeShareIntoProject,
      importShareAsNewProject,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppState(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppState must be used within AppProvider');
  }
  return ctx;
}
