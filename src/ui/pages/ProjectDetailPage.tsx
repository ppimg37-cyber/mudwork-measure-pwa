import { useState } from 'react';
import {
  createDefaultFloorTileSpec,
  WORK_ITEM_LABELS,
} from '../../domain/presets';
import { cloneRoomWithFreshIds } from '../../domain/roomHelpers';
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
import { LengthInput } from '../components/NumericInput';
import { QuickChips } from '../components/QuickChips';
import { ExportTab } from '../sections/ExportTab';
import { PrintSheet } from '../sections/PrintSheet';
import { RoomEditorSection } from '../sections/RoomEditorSection';
import { SummaryTab } from '../sections/SummaryTab';
import { WorkItemCard } from '../sections/WorkItemCard';

const FLOOR_LEVEL_PRESETS = ['1F', '2F', '3F', '4F', '5F', 'RF', 'B1'] as const;
const FLOOR_CLEAR_HEIGHT_CHIPS = [
  { label: '280cm', value: 2.8 },
  { label: '300cm', value: 3.0 },
  { label: '320cm', value: 3.2 },
  { label: '340cm', value: 3.4 },
];
const QUICK_ROOM_NAMES = [
  '客廳',
  '餐廳',
  '廚房',
  '主臥',
  '次臥',
  '客房',
  '書房',
  '主浴',
  '客浴',
  '前陽台',
  '後陽台',
  '玄關',
  '儲藏室',
  '走道',
  '樓梯間',
] as const;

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
  const [newRoomFloor, setNewRoomFloor] = useState<string>('1F');
  const [newRoomClearHeightM, setNewRoomClearHeightM] = useState<number>(3.0);
  const [batchRoomNames, setBatchRoomNames] = useState<string[]>([]);
  const [showCopyPanel, setShowCopyPanel] = useState(false);
  const [copySourceFloor, setCopySourceFloor] = useState<string>('');
  const [copyTargetFloors, setCopyTargetFloors] = useState<string[]>(['2F', '3F']);
  const [copyOverrideHeightM, setCopyOverrideHeightM] = useState<number>(0);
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

  const toggleBatchRoomPreset = (preset: string) => {
    setBatchRoomNames((prev) =>
      prev.includes(preset) ? prev.filter((name) => name !== preset) : [...prev, preset],
    );
  };

  const appendCustomBatchRoom = () => {
    const trimmed = newRoomName.trim();
    if (!trimmed) return;
    setBatchRoomNames((prev) => [...prev, trimmed]);
    setNewRoomName('');
  };

  const handleAddRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const pendingNames = [...batchRoomNames];
    if (newRoomName.trim()) {
      pendingNames.push(newRoomName.trim());
    }
    if (pendingNames.length === 0) {
      pendingNames.push(`空間 ${project.rooms.length + 1}`);
    }

    const floorTrim = newRoomFloor.trim() || undefined;
    const clearH = newRoomClearHeightM > 0 ? newRoomClearHeightM : undefined;

    const createdRooms: Room[] = pendingNames.map((rawName) => {
      const room = createDefaultRoom(rawName);
      room.floorLevel = floorTrim;
      room.floorClearHeightM = clearH;
      if (rawName.includes('樓梯')) {
        room.stair = createDefaultStairConfig('u_turn');
      }
      return room;
    });

    updateProject(project.id, (prev) => ({
      ...prev,
      rooms: [...prev.rooms, ...createdRooms],
    }));
    setSelectedRoomId(createdRooms[0].id);
    setNewRoomName('');
    setBatchRoomNames([]);
    setShowAddRoom(false);
    const floorTag = floorTrim ? `${floorTrim} ` : '';
    onToast(
      createdRooms.length === 1
        ? `已新增空間：${floorTag}${createdRooms[0].name}`
        : `已一次新增 ${floorTag}${createdRooms.length} 個空間`,
    );
  };

  const toggleCopyTargetFloor = (floor: string) => {
    setCopyTargetFloors((prev) =>
      prev.includes(floor) ? prev.filter((f) => f !== floor) : [...prev, floor],
    );
  };

  const floorGroups = (() => {
    const map = new Map<string, Room[]>();
    for (const r of project.rooms) {
      const key = r.floorLevel?.trim() || '__UNSET__';
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([key, rooms]) => ({
      key,
      label: key === '__UNSET__' ? '未指定樓層（視為 1F）' : key,
      rooms,
    }));
  })();

  const effectiveCopySourceKey =
    floorGroups.some((g) => g.key === copySourceFloor)
      ? copySourceFloor
      : (floorGroups[0]?.key ?? '__UNSET__');
  const selectedSourceGroup =
    floorGroups.find((g) => g.key === effectiveCopySourceKey) ?? floorGroups[0];

  const openFloorCopyPanel = () => {
    if (!showCopyPanel) {
      const preferredKey =
        activeRoom?.floorLevel?.trim() || floorGroups[0]?.key || '__UNSET__';
      setCopySourceFloor(preferredKey);
      const excludeFloor = preferredKey === '__UNSET__' ? '1F' : preferredKey;
      setCopyTargetFloors(
        FLOOR_LEVEL_PRESETS.filter(
          (fl) => fl !== excludeFloor && (fl === '2F' || fl === '3F'),
        ),
      );
      setCopyOverrideHeightM(0);
      setShowAddRoom(false);
    }
    setShowCopyPanel((v) => !v);
  };

  const handleExecuteCopy = () => {
    if (!selectedSourceGroup || selectedSourceGroup.rooms.length === 0) {
      onToast('目前沒有可複製的樓層空間');
      return;
    }
    const sourceRooms = selectedSourceGroup.rooms;
    const isUnsetSource = selectedSourceGroup.key === '__UNSET__';

    const targets = copyTargetFloors.filter((f) => f.trim().length > 0);
    if (targets.length === 0) {
      onToast('請至少選擇一個目標樓層');
      return;
    }

    const overrideH = copyOverrideHeightM > 0 ? copyOverrideHeightM : undefined;
    const created: Room[] = [];
    for (const targetFloor of targets) {
      for (const src of sourceRooms) {
        created.push(
          cloneRoomWithFreshIds(src, {
            targetFloorLevel: targetFloor,
            overrideWallHeightM: overrideH,
          }),
        );
      }
    }

    updateProject(project.id, (prev) => ({
      ...prev,
      rooms: [
        ...prev.rooms.map((r) =>
          isUnsetSource && !r.floorLevel?.trim() ? { ...r, floorLevel: '1F' } : r,
        ),
        ...created,
      ],
    }));
    if (created.length > 0) {
      setSelectedRoomId(created[0].id);
    }
    setShowCopyPanel(false);
    const srcLabel = isUnsetSource ? '1F' : selectedSourceGroup.key;
    onToast(
      `已將 ${srcLabel} 整層（${sourceRooms.length} 個空間）複製至 ${targets.join('、')}，共新增 ${created.length} 個空間`,
    );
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
      const roomHasDrywall = activeRoom.walls.some((w) => w.structure === 'drywall');
      const roomHasRc = activeRoom.walls.some((w) => w.structure !== 'drywall');
      const structure =
        roomHasDrywall && roomHasRc ? 'auto' : (wallStructure ?? 'auto');
      const hasRc = structure === 'rc' || structure === 'auto';
      const hasDrywall = structure === 'drywall' || structure === 'auto';
      const hasPaint = mode === 'paint_full' || mode === 'tile_and_paint';
      const hasTile = mode === 'tile_full' || mode === 'tile_and_paint';
      item.params = {
        ...item.params,
        finishMode: mode,
        wallStructure: structure,
        includePlaster: hasRc,
        includeSkimCoat: hasRc && hasPaint,
        includeAbGlue: hasDrywall && hasPaint,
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
                  {r.floorLevel ? `${r.floorLevel} ` : ''}
                  {r.name} ({r.workItems.filter((w) => w.enabled).length})
                </button>
              ))}
              <button
                type="button"
                className="chip"
                style={{ borderStyle: 'dashed' }}
                onClick={() => {
                  if (!showAddRoom && activeRoom) {
                    setNewRoomFloor(activeRoom.floorLevel || '1F');
                    setNewRoomClearHeightM(activeRoom.floorClearHeightM || 3.0);
                    setShowCopyPanel(false);
                  }
                  setShowAddRoom((v) => !v);
                }}
              >
                ＋新增空間
              </button>
              <button
                type="button"
                className={`chip ${showCopyPanel ? 'active' : ''}`}
                style={{ borderStyle: 'dashed' }}
                onClick={openFloorCopyPanel}
              >
                📋 整層複製
              </button>
            </div>

            {showCopyPanel && (
              <section className="card" aria-label="整層複製到其他樓層">
                <div className="card-title-row">
                  <h3>📋 整層複製（把整層空間、尺寸與工項一次複製到其他樓層）</h3>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setShowCopyPanel(false)}
                  >
                    關閉
                  </button>
                </div>

                <div className="field">
                  <label>① 選擇要複製的來源樓層</label>
                  <div className="chips-row">
                    {floorGroups.map((g) => (
                      <button
                        key={g.key}
                        type="button"
                        className={`chip ${effectiveCopySourceKey === g.key ? 'active' : ''}`}
                        onClick={() => {
                          setCopySourceFloor(g.key);
                          const exclude = g.key === '__UNSET__' ? '1F' : g.key;
                          setCopyTargetFloors((prev) => prev.filter((fl) => fl !== exclude));
                        }}
                      >
                        {g.label}（{g.rooms.length} 間）
                      </button>
                    ))}
                  </div>
                </div>

                {selectedSourceGroup && (
                  <div className="alert-info" style={{ fontSize: 13 }}>
                    將整層複製以下 <strong>{selectedSourceGroup.rooms.length} 個空間</strong>
                    （含所有牆面、地坪、洞口、窗框防水、天花板高度與全部工項）：
                    <br />
                    {selectedSourceGroup.rooms.map((r) => r.name).join('、')}
                  </div>
                )}

                <div className="field">
                  <label>② 選擇目標樓層（可同時多選，例如 2F＋3F）</label>
                  <div className="chips-row">
                    {FLOOR_LEVEL_PRESETS.map((fl) => (
                      <button
                        key={fl}
                        type="button"
                        className={`chip ${copyTargetFloors.includes(fl) ? 'active' : ''}`}
                        onClick={() => toggleCopyTargetFloor(fl)}
                      >
                        {copyTargetFloors.includes(fl) ? '✓ ' : ''}
                        {fl}
                      </button>
                    ))}
                  </div>
                </div>

                <LengthInput
                  label="③ 目標樓層淨高（選填：填 0 代表沿用原牆高與淨高）"
                  meters={copyOverrideHeightM}
                  unit={project.defaultUnit}
                  onChangeMeters={setCopyOverrideHeightM}
                />
                <QuickChips
                  ariaLabel="目標樓層淨高快選"
                  options={[
                    { label: '沿用原高度', value: 0, active: copyOverrideHeightM === 0 },
                    ...FLOOR_CLEAR_HEIGHT_CHIPS.map((c) => ({
                      ...c,
                      active: Math.abs(copyOverrideHeightM - c.value) < 0.001,
                    })),
                  ]}
                  onSelect={setCopyOverrideHeightM}
                />

                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={handleExecuteCopy}
                >
                  {copyTargetFloors.length > 0 && selectedSourceGroup
                    ? `整層複製至 ${copyTargetFloors.join('、')}（共新增 ${selectedSourceGroup.rooms.length * copyTargetFloors.length} 個空間）`
                    : '請先選擇目標樓層'}
                </button>
              </section>
            )}

            {showAddRoom && (
              <form className="card" onSubmit={handleAddRoom}>
                <div className="card-title-row">
                  <h3>一次批次新增空間（可多選位置）</h3>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setShowAddRoom(false)}
                  >
                    收合
                  </button>
                </div>

                <div className="field">
                  <label>① 所屬樓層</label>
                  <div className="chips-row">
                    {FLOOR_LEVEL_PRESETS.map((fl) => (
                      <button
                        key={fl}
                        type="button"
                        className={`chip ${newRoomFloor === fl ? 'active' : ''}`}
                        onClick={() => setNewRoomFloor(fl)}
                      >
                        {fl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid-2" style={{ alignItems: 'end' }}>
                  <div className="field">
                    <label htmlFor="new-room-floor-custom">自訂樓層名稱</label>
                    <input
                      id="new-room-floor-custom"
                      className="input"
                      type="text"
                      placeholder="例如：1F、2F、夾層"
                      value={newRoomFloor}
                      onChange={(e) => setNewRoomFloor(e.target.value)}
                    />
                  </div>
                  <LengthInput
                    label="該樓層淨高（預設牆高）"
                    meters={newRoomClearHeightM}
                    unit={project.defaultUnit}
                    onChangeMeters={setNewRoomClearHeightM}
                  />
                </div>
                <QuickChips
                  ariaLabel="樓層淨高快選"
                  options={FLOOR_CLEAR_HEIGHT_CHIPS.map((c) => ({
                    ...c,
                    active: Math.abs(newRoomClearHeightM - c.value) < 0.001,
                  }))}
                  onSelect={setNewRoomClearHeightM}
                />

                <div className="field">
                  <label>② 點選位置（可一次多選很多空間）</label>
                  <div className="chips-row">
                    {QUICK_ROOM_NAMES.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`chip ${batchRoomNames.includes(preset) ? 'active' : ''}`}
                        onClick={() => toggleBatchRoomPreset(preset)}
                      >
                        {batchRoomNames.includes(preset) ? '✓ ' : '＋'}
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="row-wrap" style={{ alignItems: 'end' }}>
                  <div className="field" style={{ flex: 1 }}>
                    <label htmlFor="new-room-name">自訂其他空間名稱（選填）</label>
                    <input
                      id="new-room-name"
                      className="input"
                      type="text"
                      placeholder="例如：神明廳、孝親房、工作陽台"
                      value={newRoomName}
                      onChange={(e) => setNewRoomName(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ minHeight: 44 }}
                    onClick={appendCustomBatchRoom}
                  >
                    ＋加入清單
                  </button>
                </div>

                {batchRoomNames.length > 0 && (
                  <div className="alert-info">
                    <div className="muted" style={{ marginBottom: 6 }}>
                      待新增清單（{newRoomFloor || '未指定樓層'}，共 {batchRoomNames.length} 個，點名稱可移除）：
                    </div>
                    <div className="chips-row">
                      {batchRoomNames.map((name, idx) => (
                        <button
                          key={`${name}-${idx}`}
                          type="button"
                          className="chip active"
                          onClick={() =>
                            setBatchRoomNames((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          {name} ×
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button type="submit" className="btn btn-primary btn-block">
                  {batchRoomNames.length + (newRoomName.trim() ? 1 : 0) > 1
                    ? `一次新增 ${batchRoomNames.length + (newRoomName.trim() ? 1 : 0)} 個空間`
                    : '確認新增空間'}
                </button>
              </form>
            )}

            {activeRoom ? (
              <>
                <section className="card" aria-label="樓層與空間設定">
                  <div className="field">
                    <label>樓層與樓層淨高</label>
                    <div className="chips-row">
                      {FLOOR_LEVEL_PRESETS.map((fl) => (
                        <button
                          key={fl}
                          type="button"
                          className={`chip ${activeRoom.floorLevel === fl ? 'active' : ''}`}
                          onClick={() =>
                            updateActiveRoom((prev) => ({ ...prev, floorLevel: fl }))
                          }
                        >
                          {fl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid-2" style={{ alignItems: 'end' }}>
                    <div className="field">
                      <label htmlFor={`room-floor-${activeRoom.id}`}>所屬樓層</label>
                      <input
                        id={`room-floor-${activeRoom.id}`}
                        className="input"
                        type="text"
                        placeholder="例如：1F、2F、3F"
                        value={activeRoom.floorLevel ?? ''}
                        onChange={(e) =>
                          updateActiveRoom((prev) => ({
                            ...prev,
                            floorLevel: e.target.value.trim() || undefined,
                          }))
                        }
                      />
                    </div>
                    <LengthInput
                      label="樓層淨高（樓板高）"
                      meters={activeRoom.floorClearHeightM ?? 0}
                      unit={project.defaultUnit}
                      onChangeMeters={(val) =>
                        updateActiveRoom((prev) => ({
                          ...prev,
                          floorClearHeightM: val > 0 ? val : undefined,
                        }))
                      }
                    />
                  </div>

                  {activeRoom.floorClearHeightM &&
                    activeRoom.floorClearHeightM > 0 &&
                    activeRoom.walls.length > 0 && (
                      <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            const nextH = activeRoom.floorClearHeightM!;
                            updateActiveRoom((prev) => ({
                              ...prev,
                              walls: prev.walls.map((w) => ({ ...w, heightM: nextH })),
                            }));
                            onToast('已將樓層淨高套用到此空間全部牆面');
                          }}
                        >
                          套用淨高到此空間全部牆面
                        </button>
                      </div>
                    )}

                  <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'end' }}>
                    <div className="field" style={{ flex: 1 }}>
                      <label htmlFor={`room-name-${activeRoom.id}`}>空間名稱</label>
                      <input
                        id={`room-name-${activeRoom.id}`}
                        className="input"
                        style={{ minHeight: 42, fontWeight: 700 }}
                        aria-label="目前空間名稱"
                        value={activeRoom.name}
                        onChange={(e) =>
                          updateActiveRoom((prev) => ({ ...prev, name: e.target.value }))
                        }
                      />
                    </div>
                    {project.rooms.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        style={{ minHeight: 42 }}
                        onClick={() => setDeleteRoomTarget(activeRoom)}
                      >
                        刪此空間
                      </button>
                    )}
                  </div>
                </section>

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
