import { useState } from 'react';
import {
  BEAM_TYPE_LABELS,
  COLUMN_TYPE_LABELS,
  computeBeamGeometry,
  computeFloorGeometry,
  computeOpeningFrameWaterproofGeometry,
  computeSingleBeamSqm,
  computeSingleColumnExtraPerimeterM,
  computeSingleColumnExtraWallSqm,
  computeSingleColumnFloorDeductSqm,
  computeSingleOpeningFrameWaterproofSqm,
  computeSingleOpeningPerimeterM,
  computeWallGeometry,
  formatLength,
  formatNumber,
  isEdgeBeam,
} from '../../domain/geometry';
import { DEFAULT_OPENING_WATERPROOF_BAND_M } from '../../domain/presets';
import { reconcileRoomWallReferences } from '../../domain/roomHelpers';
import type {
  BeamSurface,
  BeamType,
  ColumnSurface,
  ColumnType,
  FloorSurface,
  Opening,
  OpeningType,
  Room,
  Unit,
  WallSurface,
} from '../../domain/types';
import { createRectangularWalls, generateId } from '../../storage/repository';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { LengthInput, NumericInput } from '../components/NumericInput';
import { QuickChips } from '../components/QuickChips';
import { StairEditorSection } from './StairEditorSection';

interface RoomEditorSectionProps {
  room: Room;
  unit: Unit;
  onChangeRoom: (updater: (prev: Room) => Room) => void;
  onEnsureWindowWaterproof?: () => void;
  onToast: (msg: string) => void;
}

const WALL_HEIGHT_CHIPS = [
  { label: '240cm', value: 2.4 },
  { label: '260cm', value: 2.6 },
  { label: '280cm', value: 2.8 },
  { label: '300cm', value: 3.0 },
];

const OPENING_WP_BAND_CHIPS = [
  { label: '20cm', value: 0.2 },
  { label: '30cm（標準）', value: 0.3 },
  { label: '45cm', value: 0.45 },
];

const CEILING_HEIGHT_CHIPS: { label: string; value: number | undefined }[] = [
  { label: '無天花板（算至樓板）', value: undefined },
  { label: '240cm', value: 2.4 },
  { label: '250cm', value: 2.5 },
  { label: '260cm', value: 2.6 },
  { label: '270cm', value: 2.7 },
];

const QUICK_OPENING_PRESETS: {
  label: string;
  type: OpeningType;
  name: string;
  widthM: number;
  heightM: number;
  sillHeightM: number;
}[] = [
  { label: '＋門 85×210', type: 'door', name: '房間門', widthM: 0.85, heightM: 2.1, sillHeightM: 0 },
  { label: '＋門 90×210', type: 'door', name: '大門', widthM: 0.9, heightM: 2.1, sillHeightM: 0 },
  { label: '＋窗 60×90', type: 'window', name: '衛浴窗', widthM: 0.6, heightM: 0.9, sillHeightM: 0.9 },
  { label: '＋窗 120×120', type: 'window', name: '鋁窗', widthM: 1.2, heightM: 1.2, sillHeightM: 0.9 },
];

export function RoomEditorSection({
  room,
  unit,
  onChangeRoom,
  onEnsureWindowWaterproof,
  onToast,
}: RoomEditorSectionProps) {
  const [showRectBuilder, setShowRectBuilder] = useState(
    room.walls.length === 0 && room.floors.length === 0,
  );
  const [rectLenM, setRectLenM] = useState(2.4);
  const [rectWidM, setRectWidM] = useState(1.8);
  const [rectHeightM, setRectHeightM] = useState(room.floorClearHeightM || 2.6);
  const [rectIncludeFloor, setRectIncludeFloor] = useState(true);
  const [confirmOverwriteRect, setConfirmOverwriteRect] = useState(false);

  const wallGeom = computeWallGeometry(room.walls, room.openings, 'all', unit, room.columns);
  const floorGeom = computeFloorGeometry(room.floors, 'all', unit, room.columns);
  const frameWpGeom = computeOpeningFrameWaterproofGeometry(room.openings, unit);
  const beamGeom = computeBeamGeometry(room.beams, room.ceilingHeightM, unit);
  const totalColCount = (room.columns ?? []).reduce((s, c) => s + (c.count || 0), 0);
  const totalColFloorDed = (room.columns ?? []).reduce(
    (s, c) => s + computeSingleColumnFloorDeductSqm(c),
    0,
  );
  const totalColExtraWall = (room.columns ?? []).reduce(
    (s, c) => s + computeSingleColumnExtraWallSqm(c, 0, 'full'),
    0,
  );
  const totalColExtraPerim = (room.columns ?? []).reduce(
    (s, c) => s + computeSingleColumnExtraPerimeterM(c),
    0,
  );

  const commitApplyRect = () => {
    const newWalls = createRectangularWalls(rectLenM, rectWidM, rectHeightM);
    const newFloor: FloorSurface | null = rectIncludeFloor
      ? {
          id: generateId('floor'),
          name: `${room.name}地坪`,
          lengthM: rectLenM,
          widthM: rectWidM,
        }
      : null;

    onChangeRoom((prev) => {
      const reconciled = reconcileRoomWallReferences(prev, newWalls);
      return {
        ...reconciled,
        floors: newFloor ? [newFloor] : reconciled.floors,
      };
    });
    setShowRectBuilder(false);
    setConfirmOverwriteRect(false);
    onToast('已套用矩形 4 面牆與地坪尺寸（舊綁定洞口已自動轉為全牆通用）');
  };

  const handleApplyRect = () => {
    if (rectLenM <= 0 || rectWidM <= 0 || rectHeightM <= 0) {
      onToast('請輸入大於 0 的長、寬、高');
      return;
    }
    if (room.walls.length > 0) {
      setConfirmOverwriteRect(true);
      return;
    }
    commitApplyRect();
  };

  const addWall = () => {
    const idx = room.walls.length + 1;
    const defaultH = room.walls[room.walls.length - 1]?.heightM || room.floorClearHeightM || 2.6;
    const nextWall: WallSurface = {
      id: generateId('wall'),
      name: `牆面 ${idx}`,
      lengthM: 2.0,
      heightM: defaultH,
    };
    onChangeRoom((prev) => ({ ...prev, walls: [...prev.walls, nextWall] }));
  };

  const updateWall = (wallId: string, patch: Partial<WallSurface>) => {
    onChangeRoom((prev) => ({
      ...prev,
      walls: prev.walls.map((w) => (w.id === wallId ? { ...w, ...patch } : w)),
    }));
  };

  const removeWall = (wallId: string) => {
    onChangeRoom((prev) =>
      reconcileRoomWallReferences(
        prev,
        prev.walls.filter((w) => w.id !== wallId),
      ),
    );
  };

  const addFloor = () => {
    const idx = room.floors.length + 1;
    const nextFloor: FloorSurface = {
      id: generateId('floor'),
      name: `地坪區 ${idx}`,
      lengthM: 2.0,
      widthM: 1.5,
    };
    onChangeRoom((prev) => ({ ...prev, floors: [...prev.floors, nextFloor] }));
  };

  const updateFloor = (floorId: string, patch: Partial<FloorSurface>) => {
    onChangeRoom((prev) => ({
      ...prev,
      floors: prev.floors.map((f) => (f.id === floorId ? { ...f, ...patch } : f)),
    }));
  };

  const removeFloor = (floorId: string) => {
    onChangeRoom((prev) => ({
      ...prev,
      floors: prev.floors.filter((f) => f.id !== floorId),
    }));
  };

  const addOpening = (preset?: (typeof QUICK_OPENING_PRESETS)[number]) => {
    const nextOpening: Opening = preset
      ? {
          id: generateId('open'),
          type: preset.type,
          name: preset.name,
          widthM: preset.widthM,
          heightM: preset.heightM,
          count: 1,
          sillHeightM: preset.sillHeightM,
          wallId: 'all_walls',
        }
      : {
          id: generateId('open'),
          type: 'other',
          name: '其他開口',
          widthM: 0.8,
          heightM: 1.0,
          count: 1,
          sillHeightM: 0,
          wallId: 'all_walls',
        };
    onChangeRoom((prev) => ({ ...prev, openings: [...prev.openings, nextOpening] }));
  };

  const updateOpening = (openingId: string, patch: Partial<Opening>) => {
    onChangeRoom((prev) => ({
      ...prev,
      openings: prev.openings.map((o) => (o.id === openingId ? { ...o, ...patch } : o)),
    }));
  };

  const removeOpening = (openingId: string) => {
    onChangeRoom((prev) => ({
      ...prev,
      openings: prev.openings.filter((o) => o.id !== openingId),
    }));
  };

  const addBeam = (beamType: BeamType) => {
    const isLong = beamType === 'long_edge' || beamType === 'long_middle';
    const wallLengths = room.walls.map((w) => w.lengthM).filter((l) => l > 0);
    const floorDims = room.floors.flatMap((f) => [f.lengthM, f.widthM]).filter((d) => d > 0);
    const candidates = floorDims.length > 0 ? floorDims : wallLengths;
    const defaultLengthM =
      candidates.length > 0
        ? isLong
          ? Math.max(...candidates)
          : Math.min(...candidates)
        : isLong
          ? 3.0
          : 2.0;

    const nextBeam: BeamSurface = {
      id: generateId('beam'),
      type: beamType,
      name: BEAM_TYPE_LABELS[beamType],
      lengthM: defaultLengthM,
      widthM: 0.3,
      dropHeightM: 0.4,
      count: 1,
    };
    onChangeRoom((prev) => ({
      ...prev,
      beams: [...(prev.beams ?? []), nextBeam],
    }));
  };

  const updateBeam = (beamId: string, patch: Partial<BeamSurface>) => {
    onChangeRoom((prev) => ({
      ...prev,
      beams: (prev.beams ?? []).map((b) => (b.id === beamId ? { ...b, ...patch } : b)),
    }));
  };

  const removeBeam = (beamId: string) => {
    onChangeRoom((prev) => ({
      ...prev,
      beams: (prev.beams ?? []).filter((b) => b.id !== beamId),
    }));
  };

  const addColumn = (colType: ColumnType) => {
    const defaultH = room.floorClearHeightM || room.walls[0]?.heightM || 2.6;
    const nextCol: ColumnSurface = {
      id: generateId('col'),
      type: colType,
      name: colType === 'corner' ? '角柱' : '邊柱',
      widthM: colType === 'corner' ? 0.4 : 0.5,
      depthM: colType === 'corner' ? 0.4 : 0.3,
      heightM: defaultH,
      count: 1,
    };
    onChangeRoom((prev) => ({
      ...prev,
      columns: [...(prev.columns ?? []), nextCol],
    }));
  };

  const updateColumn = (colId: string, patch: Partial<ColumnSurface>) => {
    onChangeRoom((prev) => ({
      ...prev,
      columns: (prev.columns ?? []).map((c) => (c.id === colId ? { ...c, ...patch } : c)),
    }));
  };

  const removeColumn = (colId: string) => {
    onChangeRoom((prev) => ({
      ...prev,
      columns: (prev.columns ?? []).filter((c) => c.id !== colId),
    }));
  };

  return (
    <section className="card" aria-label="空間尺寸與洞口扣減">
      <div className="card-title-row">
        <h2>① 尺寸與洞口（量一次共用）</h2>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => setShowRectBuilder((v) => !v)}
        >
          {showRectBuilder ? '收合矩形快建' : '矩形快建 4 牆'}
        </button>
      </div>

      {/* Live summary strip */}
      <div className="grid-2">
        <div className="alert-info">
          <div className="muted">牆面淨面積</div>
          <div className="kpi-primary">
            {formatNumber(wallGeom.netAreaSqm, 2)} m²
          </div>
          <div className="muted">{formatNumber(wallGeom.netPing, 2)} 坪</div>
        </div>
        <div className="alert-info">
          <div className="muted">地坪淨面積</div>
          <div className="kpi-primary">
            {formatNumber(floorGeom.netAreaSqm, 2)} m²
          </div>
          <div className="muted">{formatNumber(floorGeom.netPing, 2)} 坪</div>
        </div>
      </div>

      {wallGeom.deductionExceedsGross && (
        <div className="alert-warn">
          ⚠️ 洞口扣減面積（{formatNumber(wallGeom.deductionAreaSqm, 2)} m²）大於牆面總面積，請確認尺寸。
        </div>
      )}

      {floorGeom.deductionExceedsGross && (
        <div className="alert-warn">
          ⚠️ 柱子佔用地坪面積（{formatNumber(floorGeom.deductionAreaSqm, 2)} m²）大於地坪總面積，請確認尺寸。
        </div>
      )}

      {totalColCount > 0 && (
        <div className="alert-info">
          🏛️ 柱子修正（共 {formatNumber(totalColCount, 0)} 支）：
          地坪已扣 <strong>{formatNumber(totalColFloorDed, 2)} m²</strong>
          {totalColExtraWall > 0 && (
            <>
              ；邊柱左右側面牆面＋<strong>{formatNumber(totalColExtraWall, 2)} m²</strong>
              （周長／翻邊＋<strong>{formatNumber(totalColExtraPerim, 2)} m</strong>）
            </>
          )}
        </div>
      )}

      {frameWpGeom.openingCount > 0 && (
        <div className="alert-info">
          💧 窗框防水（{formatNumber(frameWpGeom.openingCount, 0)} 處）：
          崁縫總長 <strong>{formatNumber(frameWpGeom.totalPerimeterM, 2)} m</strong>、
          崁縫防水 <strong>{formatNumber(frameWpGeom.netAreaSqm, 2)} m²（{formatNumber(frameWpGeom.netPing, 2)} 坪）</strong>
          （於下方「窗框防水」工項自動計料）
        </div>
      )}

      {beamGeom.beamCount > 0 && (
        <div className="alert-info">
          {beamGeom.excludedByCeiling ? (
            <>
              🏗️ 已輸入 {formatNumber(beamGeom.beamCount, 0)} 支樑（原始 {formatNumber(beamGeom.rawAreaSqm, 2)} m²），
              因已設定天花板高度（有木作天花板包覆），目前<strong>不計入</strong>牆面粉刷／油漆；若無木作天花板請將天花板高度設為「無」。
            </>
          ) : (
            <>
              🏗️ 無木作天花板・樑面自動計入牆面粉刷／油漆：
              <strong>
                {formatNumber(beamGeom.netAreaSqm, 2)} m²（{formatNumber(beamGeom.netPing, 2)} 坪）
              </strong>
              （共 {formatNumber(beamGeom.beamCount, 0)} 支樑）
            </>
          )}
        </div>
      )}

      {showRectBuilder && (
        <div
          className="card"
          style={{ background: 'var(--surface-alt)', borderStyle: 'dashed' }}
        >
          <h3>矩形房間快速建置（自動產生 4 面牆）</h3>
          <div className="grid-3">
            <LengthInput
              label="房長"
              meters={rectLenM}
              unit={unit}
              onChangeMeters={setRectLenM}
            />
            <LengthInput
              label="房寬"
              meters={rectWidM}
              unit={unit}
              onChangeMeters={setRectWidM}
            />
            <LengthInput
              label="牆高"
              meters={rectHeightM}
              unit={unit}
              onChangeMeters={setRectHeightM}
            />
          </div>
          <QuickChips
            ariaLabel="常用牆高快選"
            options={WALL_HEIGHT_CHIPS.map((c) => ({
              ...c,
              active: Math.abs(rectHeightM - c.value) < 0.001,
            }))}
            onSelect={setRectHeightM}
          />
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={rectIncludeFloor}
              onChange={(e) => setRectIncludeFloor(e.target.checked)}
            />
            <span>同時建立同尺寸地坪（長×寬）</span>
          </label>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={handleApplyRect}
          >
            套用並覆寫牆面（生成後可逐牆微調）
          </button>
        </div>
      )}

      {/* Ceiling height (optional) */}
      <div
        className="card"
        style={{ background: 'var(--surface-alt)', borderWidth: 1, padding: 10 }}
      >
        <div className="field">
          <label>天花板高度（選填：有設定時，牆面貼磚／油漆／打底預設算至「天花板 + 10cm」）</label>
          <QuickChips
            ariaLabel="天花板高度快選"
            options={CEILING_HEIGHT_CHIPS.map((c) => ({
              ...c,
              active:
                c.value === undefined
                  ? !room.ceilingHeightM || room.ceilingHeightM <= 0
                  : room.ceilingHeightM !== undefined &&
                    Math.abs(room.ceilingHeightM - c.value) < 0.001,
            }))}
            onSelect={(val) =>
              onChangeRoom((prev) => ({ ...prev, ceilingHeightM: val }))
            }
          />
        </div>
        <div className="grid-2" style={{ alignItems: 'end' }}>
          <LengthInput
            label="自訂天花板高度（填 0 代表無天花板）"
            meters={room.ceilingHeightM ?? 0}
            unit={unit}
            onChangeMeters={(val) =>
              onChangeRoom((prev) => ({
                ...prev,
                ceilingHeightM: val > 0 ? val : undefined,
              }))
            }
          />
          <div className="muted" style={{ fontSize: 13 }}>
            {room.ceilingHeightM && room.ceilingHeightM > 0 ? (
              <>
                有效計算上限：
                <strong>
                  {formatLength(room.ceilingHeightM + 0.1, unit)} {unit}
                </strong>
                （天花板 + 10cm）
              </>
            ) : (
              '未設定天花板：牆面將依上方各牆樓板高度計算'
            )}
          </div>
        </div>
      </div>

      {/* Room note */}
      <div className="field">
        <label htmlFor={`room-note-${room.id}`}>空間現場備註</label>
        <input
          id={`room-note-${room.id}`}
          className="input"
          type="text"
          placeholder="例如：窗台加做人造石、淋浴區防水刷到頂"
          value={room.note}
          onChange={(e) => onChangeRoom((prev) => ({ ...prev, note: e.target.value }))}
        />
      </div>

      <hr className="divider" />

      {/* Walls */}
      <div className="card-title-row">
        <h3>牆面（{room.walls.length} 面）</h3>
        <button type="button" className="btn btn-outline btn-sm" onClick={addWall}>
          ＋新增單面牆
        </button>
      </div>
      {room.walls.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          尚無牆面，請用上方「矩形快建」或「＋新增單面牆」。
        </p>
      ) : (
        room.walls.map((w) => (
          <div
            key={w.id}
            className="card"
            style={{ padding: 10, background: 'var(--surface-alt)', borderWidth: 1 }}
          >
            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
              <input
                className="input"
                style={{ flex: 1, minHeight: 40, padding: '6px 10px', fontSize: 15 }}
                value={w.name}
                aria-label="牆面名稱"
                onChange={(e) => updateWall(w.id, { name: e.target.value })}
              />
              <select
                className="select"
                style={{ width: 'auto', minHeight: 40, padding: '6px 10px', fontSize: 14 }}
                aria-label="牆面材質"
                value={w.structure ?? 'rc'}
                onChange={(e) =>
                  updateWall(w.id, { structure: e.target.value as 'rc' | 'drywall' })
                }
              >
                <option value="rc">RC 牆</option>
                <option value="drywall">輕隔間</option>
              </select>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => removeWall(w.id)}
              >
                刪
              </button>
            </div>
            <div className="grid-2">
              <LengthInput
                label="長"
                meters={w.lengthM}
                unit={unit}
                onChangeMeters={(val) => updateWall(w.id, { lengthM: val })}
              />
              <LengthInput
                label="高"
                meters={w.heightM}
                unit={unit}
                onChangeMeters={(val) => updateWall(w.id, { heightM: val })}
              />
            </div>
          </div>
        ))
      )}

      <hr className="divider" />

      {/* Floors */}
      <div className="card-title-row">
        <h3>地坪（{room.floors.length} 區）</h3>
        <button type="button" className="btn btn-outline btn-sm" onClick={addFloor}>
          ＋新增地坪區
        </button>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        遇不規則空間、管道間或樓梯口，可拆成多塊矩形地坪相加。
      </p>
      {room.floors.map((f) => (
        <div
          key={f.id}
          className="card"
          style={{ padding: 10, background: 'var(--surface-alt)', borderWidth: 1 }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <input
              className="input"
              style={{ flex: 1, minHeight: 40, padding: '6px 10px', fontSize: 15 }}
              value={f.name}
              aria-label="地坪名稱"
              onChange={(e) => updateFloor(f.id, { name: e.target.value })}
            />
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => removeFloor(f.id)}
            >
              刪
            </button>
          </div>
          <div className="grid-2">
            <LengthInput
              label="長"
              meters={f.lengthM}
              unit={unit}
              onChangeMeters={(val) => updateFloor(f.id, { lengthM: val })}
            />
            <LengthInput
              label="寬"
              meters={f.widthM}
              unit={unit}
              onChangeMeters={(val) => updateFloor(f.id, { widthM: val })}
            />
          </div>
        </div>
      ))}

      <hr className="divider" />

      {/* Openings */}
      <div className="card-title-row" id={`openings-anchor-${room.id}`}>
        <h3>牆面洞口扣減（{room.openings.length} 處）</h3>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => addOpening()}>
          ＋自訂開口
        </button>
      </div>
      <div className="chips-row">
        {QUICK_OPENING_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className="chip"
            onClick={() => addOpening(preset)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {room.openings.map((o) => {
        const wpBandM = o.waterproofBandWidthM ?? DEFAULT_OPENING_WATERPROOF_BAND_M;
        const singleFrameArea = o.waterproofFrame
          ? computeSingleOpeningFrameWaterproofSqm(o.widthM, o.heightM, wpBandM, o.count)
          : 0;
        return (
          <div
            key={o.id}
            className="card"
            style={{ padding: 10, background: 'var(--surface-alt)', borderWidth: 1 }}
          >
            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
              <input
                className="input"
                style={{ flex: 1, minHeight: 40, padding: '6px 10px', fontSize: 15 }}
                value={o.name}
                aria-label="洞口名稱"
                onChange={(e) => updateOpening(o.id, { name: e.target.value })}
              />
              <select
                className="select"
                style={{ width: 'auto', minHeight: 40, padding: '6px 10px', fontSize: 14 }}
                aria-label="所屬牆面"
                value={o.wallId}
                onChange={(e) => updateOpening(o.id, { wallId: e.target.value })}
              >
                <option value="all_walls">全牆通用</option>
                {room.walls.map((w) => (
                  <option key={w.id} value={w.id}>
                    僅扣：{w.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => removeOpening(o.id)}
              >
                刪
              </button>
            </div>
            <div className="grid-2">
              <LengthInput
                label="寬"
                meters={o.widthM}
                unit={unit}
                onChangeMeters={(val) => updateOpening(o.id, { widthM: val })}
              />
              <LengthInput
                label="高"
                meters={o.heightM}
                unit={unit}
                onChangeMeters={(val) => updateOpening(o.id, { heightM: val })}
              />
              <LengthInput
                label="離地高（防水用）"
                meters={o.sillHeightM}
                unit={unit}
                onChangeMeters={(val) => updateOpening(o.id, { sillHeightM: val })}
              />
              <NumericInput
                label="數量"
                value={o.count}
                unitLabel="處"
                onChange={(val) => updateOpening(o.id, { count: Math.max(1, Math.round(val || 1)) })}
              />
            </div>
            <label className="checkbox-row" style={{ marginTop: 4 }}>
              <input
                type="checkbox"
                checked={Boolean(o.waterproofFrame)}
                onChange={(e) => {
                  const checked = e.target.checked;
                  updateOpening(o.id, {
                    waterproofFrame: checked,
                    waterproofBandWidthM:
                      checked && o.waterproofBandWidthM === undefined
                        ? DEFAULT_OPENING_WATERPROOF_BAND_M
                        : o.waterproofBandWidthM,
                  });
                  if (checked) {
                    onEnsureWindowWaterproof?.();
                  }
                }}
              />
              <span>需施作窗框四周防水（外牆／對面四邊塗佈，室內面免勾）</span>
            </label>
            {o.waterproofFrame && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                }}
              >
                <LengthInput
                  label="窗框四周防水塗佈寬度（四邊邊緣）"
                  meters={wpBandM}
                  unit={unit}
                  onChangeMeters={(val) => updateOpening(o.id, { waterproofBandWidthM: val })}
                />
                <QuickChips
                  ariaLabel="窗框防水寬度快選"
                  options={OPENING_WP_BAND_CHIPS.map((c) => ({
                    ...c,
                    active: Math.abs(wpBandM - c.value) < 0.001,
                  }))}
                  onSelect={(val) => updateOpening(o.id, { waterproofBandWidthM: val })}
                />
                <div className="muted" style={{ fontSize: 13 }}>
                  崁縫長度（4邊總長）：
                  <strong>
                    {formatNumber(computeSingleOpeningPerimeterM(o.widthM, o.heightM, o.count), 2)} m
                  </strong>
                  ；崁縫防水（4邊總長×塗寬）：
                  <strong>{formatNumber(singleFrameArea, 2)} m²</strong>
                </div>
              </div>
            )}
          </div>
        );
      })}

      <hr className="divider" />

      {/* Beams (counted in wall plaster/paint when no wood ceiling) */}
      <div className="card-title-row">
        <h3>樑面（無木作天花板時計入粉刷／油漆，{(room.beams ?? []).length} 筆）</h3>
      </div>
      <div className="chips-row">
        {(['long_edge', 'long_middle', 'short_edge', 'short_middle'] as BeamType[]).map((bt) => (
          <button
            key={bt}
            type="button"
            className="chip"
            onClick={() => addBeam(bt)}
          >
            ＋{BEAM_TYPE_LABELS[bt]}
          </button>
        ))}
      </div>
      {(room.beams ?? []).length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          若無木作天花板且需算樑面粉刷／油漆，可點上方新增「長邊樑／長中間樑／短邊樑／短中間樑」。
        </p>
      ) : (
        (room.beams ?? []).map((b) => {
          const singleBeamArea = computeSingleBeamSqm(b);
          const edge = isEdgeBeam(b.type);
          return (
            <div
              key={b.id}
              className="card"
              style={{ padding: 10, background: 'var(--surface-alt)', borderWidth: 1 }}
            >
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <select
                  className="select"
                  style={{ width: 'auto', minHeight: 38, padding: '6px 10px' }}
                  aria-label="樑類型"
                  value={b.type}
                  onChange={(e) => {
                    const nextType = e.target.value as BeamType;
                    updateBeam(b.id, {
                      type: nextType,
                      name: BEAM_TYPE_LABELS[nextType],
                    });
                  }}
                >
                  <option value="long_edge">長邊樑（1底+1側）</option>
                  <option value="long_middle">長中間樑（1底+2側）</option>
                  <option value="short_edge">短邊樑（1底+1側）</option>
                  <option value="short_middle">短中間樑（1底+2側）</option>
                </select>
                <input
                  className="input"
                  style={{ flex: 1, minHeight: 38 }}
                  aria-label="樑名稱"
                  value={b.name}
                  onChange={(e) => updateBeam(b.id, { name: e.target.value })}
                />
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  style={{ minHeight: 38 }}
                  onClick={() => removeBeam(b.id)}
                >
                  刪
                </button>
              </div>
              <div className="grid-2">
                <LengthInput
                  label="樑長"
                  meters={b.lengthM}
                  unit={unit}
                  onChangeMeters={(val) => updateBeam(b.id, { lengthM: val })}
                />
                <LengthInput
                  label="樑寬（樑底寬）"
                  meters={b.widthM}
                  unit={unit}
                  onChangeMeters={(val) => updateBeam(b.id, { widthM: val })}
                />
                <LengthInput
                  label="樑深（下垂高度）"
                  meters={b.dropHeightM}
                  unit={unit}
                  onChangeMeters={(val) => updateBeam(b.id, { dropHeightM: val })}
                />
                <NumericInput
                  label="支數"
                  value={b.count}
                  unitLabel="支"
                  onChange={(val) => updateBeam(b.id, { count: Math.max(1, Math.round(val || 1)) })}
                />
              </div>
              <div className="muted" style={{ fontSize: 13 }}>
                {edge ? '邊樑（1樑底＋1樑側）' : '中間樑（1樑底＋2樑側）'}：
                <strong>{formatNumber(singleBeamArea, 2)} m²</strong>
                {beamGeom.excludedByCeiling ? '（目前因有木作天花板暫不計入）' : '（已自動計入牆面粉刷／油漆）'}
              </div>
            </div>
          );
        })
      )}

      <hr className="divider" />

      {/* Columns (corner columns deduct floor; edge columns add 2*depth*H to wall/perimeter & deduct floor) */}
      <div className="card-title-row">
        <h3>柱子（角柱／邊柱，{(room.columns ?? []).length} 筆）</h3>
      </div>
      <div className="chips-row">
        <button type="button" className="chip" onClick={() => addColumn('corner')}>
          ＋角柱（四邊角）
        </button>
        <button type="button" className="chip" onClick={() => addColumn('edge')}>
          ＋邊柱（靠牆凸出）
        </button>
      </div>
      {(room.columns ?? []).length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          採外圍大尺丈量基準：<strong>角柱</strong>牆面淨增 0、自動扣地坪（寬×深）；<strong>邊柱</strong>自動加計左右兩側面（2×凸出深×高）至牆面／防水翻邊／加強帶並扣地坪。
        </p>
      ) : (
        (room.columns ?? []).map((c) => {
          const floorDed = computeSingleColumnFloorDeductSqm(c);
          const extraWall = computeSingleColumnExtraWallSqm(c, 0, 'full');
          const extraPerim = computeSingleColumnExtraPerimeterM(c);
          return (
            <div
              key={c.id}
              className="card"
              style={{ padding: 10, background: 'var(--surface-alt)', borderWidth: 1 }}
            >
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <select
                  className="select"
                  style={{ width: 'auto', minHeight: 38, padding: '6px 10px' }}
                  aria-label="柱子類型"
                  value={c.type}
                  onChange={(e) => {
                    const nextType = e.target.value as ColumnType;
                    updateColumn(c.id, {
                      type: nextType,
                      name: nextType === 'corner' ? '角柱' : '邊柱',
                    });
                  }}
                >
                  <option value="corner">{COLUMN_TYPE_LABELS.corner}</option>
                  <option value="edge">{COLUMN_TYPE_LABELS.edge}</option>
                </select>
                <input
                  className="input"
                  style={{ flex: 1, minHeight: 38 }}
                  aria-label="柱子名稱"
                  value={c.name}
                  onChange={(e) => updateColumn(c.id, { name: e.target.value })}
                />
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  style={{ minHeight: 38 }}
                  onClick={() => removeColumn(c.id)}
                >
                  刪
                </button>
              </div>
              <div className="grid-2">
                <LengthInput
                  label="柱寬（沿牆面寬）"
                  meters={c.widthM}
                  unit={unit}
                  onChangeMeters={(val) => updateColumn(c.id, { widthM: val })}
                />
                <LengthInput
                  label="凸出深度（往室內）"
                  meters={c.depthM}
                  unit={unit}
                  onChangeMeters={(val) => updateColumn(c.id, { depthM: val })}
                />
                {c.type === 'edge' && (
                  <LengthInput
                    label="柱高"
                    meters={c.heightM}
                    unit={unit}
                    onChangeMeters={(val) => updateColumn(c.id, { heightM: val })}
                  />
                )}
                <NumericInput
                  label="支數"
                  value={c.count}
                  unitLabel="支"
                  onChange={(val) => updateColumn(c.id, { count: Math.max(1, Math.round(val || 1)) })}
                />
              </div>
              <div className="muted" style={{ fontSize: 13 }}>
                {c.type === 'corner' ? (
                  <>
                    角柱（牆面淨增 0）：地坪扣減 <strong>{formatNumber(floorDed, 2)} m²</strong>
                  </>
                ) : (
                  <>
                    邊柱：牆面＋<strong>{formatNumber(extraWall, 2)} m²</strong>（左右側面 2×深×高）、
                    周長／翻邊＋<strong>{formatNumber(extraPerim, 2)} m</strong>、
                    地坪扣減 <strong>{formatNumber(floorDed, 2)} m²</strong>
                  </>
                )}
              </div>
            </div>
          );
        })
      )}

      <hr className="divider" />

      <StairEditorSection
        room={room}
        unit={unit}
        onChangeRoom={onChangeRoom}
        onToast={onToast}
      />

      <ConfirmDialog
        open={confirmOverwriteRect}
        title="覆寫現有牆面確認"
        message="此空間已有牆面資料，套用矩形快建將重新建立 4 面牆；原本綁定特定牆面的洞口會自動轉為「全牆通用」，局部選牆工項會重置為「全部牆面」。確定覆寫嗎？"
        confirmLabel="確認覆寫"
        onCancel={() => setConfirmOverwriteRect(false)}
        onConfirm={commitApplyRect}
      />
    </section>
  );
}
