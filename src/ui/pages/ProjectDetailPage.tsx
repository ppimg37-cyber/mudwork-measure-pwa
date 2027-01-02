import { useState } from 'react';
import {
  createDefaultFloorTileSpec,
  WORK_ITEM_LABELS,
} from '../../domain/presets';
import { createDefaultStairConfig } from '../../domain/stairGeometry';
import type {
  FloorBedMethod,
  Project,
  Room,
  TilePlacement,
  Unit,
  WallFinishMode,
  WallStructureType,
  WorkItem,
  WorkItemType,
} from '../../domain/types';
import { useAppState } from '../../state/AppContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ExportTab } from '../sections/ExportTab';
import { PrintSheet } from '../sections/PrintSheet';
import { RoomEditorSection } from '../sections/RoomEditorSection';
import { SummaryTab } from '../sections/SummaryTab';
import { WorkItemCard } from '../sections/WorkItemCard';

export type ProjectSubTab = 'measure' | 'summary' | 'export';

interface ProjectDetailPageProps {
  project: Project;
  onBack: () => void;
  onToast: (msg: string) => void;
  renderSummaryTab?: (project: Project) => React.ReactNode;
  renderExportTab?: (project: Project) => React.ReactNode;
}

const WORK_ITEM_CATEGORIES: {
  title: string;
  items: {
    label: string;
    type: WorkItemType;
    wallFinishMode?: WallFinishMode;
    wallStructure?: WallStructureType;
    floorBedMethod?: FloorBedMethod;
    tilePlacement?: TilePlacement;
    plasterTarget?: 'wall' | 'floor' | 'both';
    includeFloorBed?: boolean;
    includeSkimCoat?: boolean;
  }[];
}[] = [
  {
    title: '牆面工程（選一次牆面，內部依工序勾選）',
    items: [
      {
        label: '＋RC 牆面油漆（打底＋粉光＋防水＋批土＋漆）',
        type: 'wall_finish',
        wallFinishMode: 'paint_full',
        wallStructure: 'rc',
      },
      {
        label: '＋輕隔間牆面油漆（AB膠＋批土＋漆）',
        type: 'wall_finish',
        wallFinishMode: 'paint_full',
        wallStructure: 'drywall',
      },
      {
        label: '＋RC 牆面貼磚（打底＋防水＋貼磚）',
        type: 'wall_finish',
        wallFinishMode: 'tile_full',
        wallStructure: 'rc',
      },
      {
        label: '＋半高貼磚＋上半油漆',
        type: 'wall_finish',
        wallFinishMode: 'tile_and_paint',
        wallStructure: 'rc',
      },
    ],
  },
  {
    title: '地坪工程（硬底 3cm／軟底 5cm，可勾防水翻邊+30cm）',
    items: [
      { label: '＋地坪硬底貼磚（3cm）', type: 'floor_tile_system', floorBedMethod: 'hard' },
      { label: '＋地坪軟底貼磚（5cm）', type: 'floor_tile_system', floorBedMethod: 'soft' },
      { label: '＋地坪墊高／澆置', type: 'concrete' },
    ],
  },
  {
    title: '窗框與防水工程',
    items: [
      { label: '＋窗框防水（崁縫總長＋30cm防水＋加強帶）', type: 'window_waterproof' },
      { label: '＋獨立防水塗佈（全區／自訂）', type: 'waterproof' },
    ],
  },
  {
    title: '其他泥作／樓梯',
    items: [
      { label: '＋砌磚', type: 'brick' },
      { label: '＋牆面/地坪/粉刷打底', type: 'plaster' },
      { label: '＋樓梯粉刷打底', type: 'stair_plaster' },
      { label: '＋樓梯貼磁磚', type: 'stair_tile' },
    ],
  },
];

export function ProjectDetailPage({
  project,
  onBack,
  onToast,
  renderSummaryTab,
  renderExportTab,
}: ProjectDetailPageProps) {
  const {
    globalPresets,
    saveStatus,
    storageMode,
    updateProject,
    createDefaultRoom,
    createWorkItemWithSnapshot,
    applyCurrentGlobalPresetsToWorkItem,
  } = useAppState();

  const [subTab, setSubTab] = useState<ProjectSubTab>('measure');
  const [selectedRoomId, setSelectedRoomId] = useState<string>(project.rooms[0]?.id ?? '');
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [deleteRoomTarget, setDeleteRoomTarget] = useState<Room | null>(null);

  const activeRoom =
    project.rooms.find((r) => r.id === selectedRoomId) ?? project.rooms[0] ?? null;

  const updateActiveRoom = (updater: (prev: Room) => Room) => {
    if (!activeRoom) return;
    updateProject(project.id, (prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) => (r.id === activeRoom.id ? updater(r) : r)),
    }));
  };

  const handleAddRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = newRoomName.trim() || `空間 ${project.rooms.length + 1}`;
    const room = createDefaultRoom(finalName);
    if (finalName.includes('樓梯')) {
      room.stair = createDefaultStairConfig('u_turn');
    }
    updateProject(project.id, (prev) => ({
      ...prev,
      rooms: [...prev.rooms, room],
    }));
    setSelectedRoomId(room.id);
    setNewRoomName('');
    setShowAddRoom(false);
    onToast(`已新增空間：${room.name}`);
  };

  const handleDeleteRoom = (room: Room) => {
    updateProject(project.id, (prev) => {
      const remaining = prev.rooms.filter((r) => r.id !== room.id);
      if (remaining.length > 0) {
        setSelectedRoomId(remaining[0].id);
      }
      return { ...prev, rooms: remaining };
    });
    onToast(`已刪除空間：${room.name}`);
  };

  const handleAddWorkItem = (options: {
    type: WorkItemType;
    label?: string;
    wallFinishMode?: WallFinishMode;
    wallStructure?: WallStructureType;
    floorBedMethod?: FloorBedMethod;
    tilePlacement?: TilePlacement;
    plasterTarget?: 'wall' | 'floor' | 'both';
    includeFloorBed?: boolean;
    includeSkimCoat?: boolean;
  }) => {
    if (!activeRoom) return;
    const {
      type,
      wallFinishMode,
      wallStructure,
      floorBedMethod,
      tilePlacement,
      plasterTarget,
      includeFloorBed,
      includeSkimCoat,
    } = options;
    const item = createWorkItemWithSnapshot(type);

    if (type === 'wall_finish' && item.params.type === 'wall_finish') {
      const mode = wallFinishMode ?? 'paint_full';
      const structure = wallStructure ?? 'rc';
      const isRc = structure === 'rc';
      const hasPaint = mode === 'paint_full' || mode === 'tile_and_paint';
      const hasTile = mode === 'tile_full' || mode === 'tile_and_paint';
      item.params = {
        ...item.params,
        finishMode: mode,
        wallStructure: structure,
        includePlaster: isRc,
        includeSkimCoat: isRc && hasPaint,
        includeAbGlue: !isRc && hasPaint,
        includeWaterproof: false,
        includePutty: hasPaint,
        includePaint: hasPaint,
        includeTile: hasTile,
      };
    }

    if (type === 'floor_tile_system' && item.params.type === 'floor_tile_system') {
      const method = floorBedMethod ?? 'hard';
      item.params = {
        ...item.params,
        bedMethod: method,
        bedThicknessCm: method === 'soft' ? 5.0 : 3.0,
        includeAdhesive: method === 'hard',
      };
    }

    if (type === 'plaster' && item.params.type === 'plaster' && plasterTarget) {
      item.params = {
        ...item.params,
        surfaceTarget: plasterTarget,
        thicknessCm:
          plasterTarget === 'floor'
            ? globalPresets.plaster.floorThicknessCm
            : globalPresets.plaster.wallThicknessCm,
        floorThicknessCm: globalPresets.plaster.floorThicknessCm,
      };
    }

    if (type === 'tile' && item.params.type === 'tile' && tilePlacement) {
      if (tilePlacement === 'floor') {
        const floorDefaults = createDefaultFloorTileSpec(globalPresets);
        item.params = {
          ...item.params,
          placement: 'floor',
          tileWidthCm: floorDefaults.tileWidthCm,
          tileHeightCm: floorDefaults.tileHeightCm,
          wasteRate: floorDefaults.wasteRate,
          adhesiveCoverageSqmPerBag: floorDefaults.adhesiveCoverageSqmPerBag,
          includeFloorBed: Boolean(includeFloorBed),
        };
      } else if (tilePlacement === 'both') {
        item.params = {
          ...item.params,
          placement: 'both',
          sameTileForFloor: false,
          floorTile: createDefaultFloorTileSpec(globalPresets),
          includeFloorBed: Boolean(includeFloorBed),
        };
      }
    }

    if (type === 'paint' && item.params.type === 'paint' && includeSkimCoat) {
      item.params = {
        ...item.params,
        includeSkimCoat: true,
      };
    }

    updateActiveRoom((prev) => ({
      ...prev,
      stair:
        (type === 'stair_plaster' || type === 'stair_tile') && !prev.stair
          ? createDefaultStairConfig('u_turn')
          : prev.stair,
      workItems: [...prev.workItems, item],
    }));
    const toastLabel = options.label?.replace(/^＋/, '') || WORK_ITEM_LABELS[type];
    onToast(`已新增工項：${toastLabel}`);
  };

  const handleUpdateWorkItem = (nextItem: WorkItem) => {
    updateActiveRoom((prev) => ({
      ...prev,
      workItems: prev.workItems.map((wi) => (wi.id === nextItem.id ? nextItem : wi)),
    }));
  };

  const handleDeleteWorkItem = (workItemId: string) => {
    updateActiveRoom((prev) => ({
      ...prev,
      workItems: prev.workItems.filter((wi) => wi.id !== workItemId),
    }));
  };

  const handleEnsureWindowWaterproof = () => {
    if (!activeRoom) return;
    const existing = activeRoom.workItems.find((wi) => wi.type === 'window_waterproof');
    if (existing) {
      if (!existing.enabled) {
        updateActiveRoom((prev) => ({
          ...prev,
          workItems: prev.workItems.map((wi) =>
            wi.id === existing.id ? { ...wi, enabled: true } : wi,
          ),
        }));
        onToast('已自動啟用「窗框防水」工項計料');
      }
      return;
    }
    const item = createWorkItemWithSnapshot('window_waterproof');
    updateActiveRoom((prev) => {
      if (prev.workItems.some((wi) => wi.type === 'window_waterproof')) return prev;
      return {
        ...prev,
        workItems: [...prev.workItems, item],
      };
    });
    onToast('已自動加入「窗框防水」工項計算崁縫總長與防水材料');
  };

  const toggleUnit = () => {
    const nextUnit: Unit = project.defaultUnit === 'cm' ? 'm' : 'cm';
    updateProject(project.id, (prev) => ({ ...prev, defaultUnit: nextUnit }));
    onToast(`已切換輸入顯示單位為 ${nextUnit}`);
  };

  const saveLabel =
    saveStatus === 'saving'
      ? '儲存中…'
      : saveStatus === 'error'
        ? '⚠️ 未寫入磁碟'
        : storageMode === 'indexedDB'
          ? '已離線儲存'
          : '離線備援';

  return (
    <>
      <header className="page-header no-print">
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          ← 案場
        </button>
        <h1 style={{ flex: 1 }}>{project.name}</h1>
        <div className="header-actions">
          <button type="button" className="btn btn-ghost" onClick={toggleUnit}>
            {project.defaultUnit}
          </button>
          <span className="save-badge">{saveLabel}</span>
        </div>
      </header>

      <main className="container no-print">
        <div className="tabs-bar" role="tablist" aria-label="案場檢視切換">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'measure'}
            className={`tab-btn ${subTab === 'measure' ? 'active' : ''}`}
            onClick={() => setSubTab('measure')}
          >
            空間丈量
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'summary'}
            className={`tab-btn ${subTab === 'summary' ? 'active' : ''}`}
            onClick={() => setSubTab('summary')}
          >
            叫料總表
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'export'}
            className={`tab-btn ${subTab === 'export' ? 'active' : ''}`}
            onClick={() => setSubTab('export')}
          >
            匯出分享
          </button>
        </div>

        {subTab === 'measure' && (
          <>
            {/* Room switcher */}
            <div className="room-scroller" aria-label="空間切換">
              {project.rooms.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`chip ${activeRoom?.id === r.id ? 'active' : ''}`}
                  onClick={() => setSelectedRoomId(r.id)}
                >
                  {r.name} ({r.workItems.filter((w) => w.enabled).length})
                </button>
              ))}
              <button
                type="button"
                className="chip"
                style={{ borderStyle: 'dashed' }}
                onClick={() => setShowAddRoom((v) => !v)}
              >
                ＋新增空間
              </button>
            </div>

            {showAddRoom && (
              <form className="card" onSubmit={handleAddRoom}>
                <div className="field">
                  <label htmlFor="new-room-name">空間名稱</label>
                  <input
                    id="new-room-name"
                    className="input"
                    type="text"
                    placeholder="例如：客浴、廚房、前陽台"
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                  />
                </div>
                <div className="chips-row">
                  {[
                    '主浴',
                    '客浴',
                    '廚房',
                    '前陽台',
                    '後陽台',
                    '客廳',
                    '主臥',
                    '客房',
                    '儲藏室',
                    '走道',
                    '樓梯間',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`chip ${newRoomName === preset ? 'active' : ''}`}
                      onClick={() => setNewRoomName(preset)}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <button type="submit" className="btn btn-primary btn-block">
                  確認新增空間
                </button>
              </form>
            )}

            {activeRoom ? (
              <>
                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <input
                    className="input"
                    style={{ flex: 1, minHeight: 42, fontWeight: 700 }}
                    aria-label="目前空間名稱"
                    value={activeRoom.name}
                    onChange={(e) =>
                      updateActiveRoom((prev) => ({ ...prev, name: e.target.value }))
                    }
                  />
                  {project.rooms.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setDeleteRoomTarget(activeRoom)}
                    >
                      刪此空間
                    </button>
                  )}
                </div>

                <RoomEditorSection
                  key={activeRoom.id}
                  room={activeRoom}
                  unit={project.defaultUnit}
                  onChangeRoom={updateActiveRoom}
                  onEnsureWindowWaterproof={handleEnsureWindowWaterproof}
                  onToast={onToast}
                />

                {/* Step 2: Applied work items */}
                <section className="card" aria-label="套用泥作工項">
                  <div className="card-title-row">
                    <h2>
                      ② 套用工項（{activeRoom.workItems.filter((w) => w.enabled).length} 項啟用）
                    </h2>
                  </div>
                  <p className="muted" style={{ margin: 0 }}>
                    依工程分類點選工項，直接共用上方尺寸與洞口自動算料：
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {WORK_ITEM_CATEGORIES.map((cat) => (
                      <div
                        key={cat.title}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: 'var(--surface-alt)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)' }}>
                          {cat.title}
                        </div>
                        <div className="chips-row">
                          {cat.items.map((opt) => (
                            <button
                              key={opt.label}
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => handleAddWorkItem(opt)}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {activeRoom.workItems.map((wi) => (
                  <WorkItemCard
                    key={wi.id}
                    room={activeRoom}
                    unit={project.defaultUnit}
                    workItem={wi}
                    globalPresets={globalPresets}
                    onUpdate={handleUpdateWorkItem}
                    onDelete={() => handleDeleteWorkItem(wi.id)}
                    onApplyGlobalPresets={() => {
                      applyCurrentGlobalPresetsToWorkItem(project.id, activeRoom.id, wi.id);
                      onToast('已套用目前全域預設參數到此工項');
                    }}
                    onJumpToOpenings={() => {
                      document
                        .getElementById(`openings-anchor-${activeRoom.id}`)
                        ?.scrollIntoView({ behavior: 'smooth' });
                    }}
                  />
                ))}
              </>
            ) : (
              <section className="card">
                <p className="muted">此案場尚無空間，請點上方「＋新增空間」。</p>
              </section>
            )}
          </>
        )}

        {subTab === 'summary' &&
          (renderSummaryTab ? (
            renderSummaryTab(project)
          ) : (
            <SummaryTab project={project} onToast={onToast} />
          ))}

        {subTab === 'export' &&
          (renderExportTab ? (
            renderExportTab(project)
          ) : (
            <ExportTab project={project} onToast={onToast} />
          ))}
      </main>

      <PrintSheet project={project} />

      <ConfirmDialog
        open={Boolean(deleteRoomTarget)}
        title="刪除空間確認"
        message={`確定要刪除空間「${deleteRoomTarget?.name ?? ''}」及其所有丈量尺寸與工項嗎？`}
        confirmLabel="確認刪除"
        danger
        onCancel={() => setDeleteRoomTarget(null)}
        onConfirm={() => {
          if (deleteRoomTarget) handleDeleteRoom(deleteRoomTarget);
          setDeleteRoomTarget(null);
        }}
      />
    </>
  );
}
