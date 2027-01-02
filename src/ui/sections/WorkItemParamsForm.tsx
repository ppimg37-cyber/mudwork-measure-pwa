import {
  computeOpeningFrameWaterproofGeometry,
  computeWallTileMetalTrimGeometry,
  formatLength,
  formatNumber,
  getEffectiveFinishHeightM,
} from '../../domain/geometry';
import {
  createDefaultFloorTileSpec,
  getRecommendedAdhesiveCoverage,
  getRecommendedTileWasteRate,
} from '../../domain/presets';
import type {
  BrickParams,
  BrickType,
  ConcreteMaterialMode,
  ConcreteParams,
  ConcreteThicknessMode,
  FloorBedMethod,
  FloorTileSystemParams,
  GlobalPresets,
  MixRatioKey,
  MortarMode,
  PaintBucketSize,
  PaintCategory,
  PaintParams,
  PlasterParams,
  Room,
  StairPlasterParams,
  StairTileCalcMode,
  StairTileParams,
  TileParams,
  TilePattern,
  TilePlacement,
  TileSpec,
  Unit,
  WallFinishMode,
  WallFinishParams,
  WallStructureType,
  WallWaterproofHeightMode,
  WaterproofMaterialKind,
  WaterproofParams,
  WindowWaterproofParams,
  WorkItemParams,
} from '../../domain/types';
import { LengthInput, NumericInput } from '../components/NumericInput';
import { QuickChips } from '../components/QuickChips';

interface WorkItemParamsFormProps {
  room: Room;
  unit: Unit;
  params: WorkItemParams;
  globalPresets: GlobalPresets;
  onChange: (next: WorkItemParams) => void;
  onResetToGlobalPresets?: () => void;
}

function WallSelector({
  room,
  selectedWallIds,
  onChange,
}: {
  room: Room;
  selectedWallIds: string[] | 'all';
  onChange: (next: string[] | 'all') => void;
}) {
  if (room.walls.length === 0) return null;
  const isAll = selectedWallIds === 'all';
  const currentSet = new Set(isAll ? room.walls.map((w) => w.id) : selectedWallIds);

  const toggleWall = (wallId: string) => {
    const next = new Set(currentSet);
    if (next.has(wallId)) next.delete(wallId);
    else next.add(wallId);
    if (next.size === room.walls.length) {
      onChange('all');
    } else {
      onChange(Array.from(next));
    }
  };

  return (
    <div className="field">
      <label>適用牆面（預設全部）</label>
      <div className="chips-row">
        <button
          type="button"
          className={`chip ${isAll ? 'active' : ''}`}
          onClick={() => onChange('all')}
        >
          全部牆面 ({room.walls.length})
        </button>
        {room.walls.map((w) => (
          <button
            key={w.id}
            type="button"
            className={`chip ${!isAll && currentSet.has(w.id) ? 'active' : ''}`}
            onClick={() => toggleWall(w.id)}
          >
            {w.name} ({w.structure === 'drywall' ? '輕隔間' : 'RC'})
          </button>
        ))}
      </div>
    </div>
  );
}

function FloorSelector({
  room,
  selectedFloorIds,
  onChange,
}: {
  room: Room;
  selectedFloorIds: string[] | 'all';
  onChange: (next: string[] | 'all') => void;
}) {
  if (room.floors.length <= 1) return null;
  const isAll = selectedFloorIds === 'all';
  const currentSet = new Set(isAll ? room.floors.map((f) => f.id) : selectedFloorIds);

  const toggleFloor = (floorId: string) => {
    const next = new Set(currentSet);
    if (next.has(floorId)) next.delete(floorId);
    else next.add(floorId);
    if (next.size === 0 || next.size === room.floors.length) {
      onChange('all');
    } else {
      onChange(Array.from(next));
    }
  };

  return (
    <div className="field">
      <label>適用地坪</label>
      <div className="chips-row">
        <button
          type="button"
          className={`chip ${isAll ? 'active' : ''}`}
          onClick={() => onChange('all')}
        >
          全部地坪
        </button>
        {room.floors.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`chip ${!isAll && currentSet.has(f.id) ? 'active' : ''}`}
            onClick={() => toggleFloor(f.id)}
          >
            {f.name}
          </button>
        ))}
      </div>
    </div>
  );
}

const TILE_SIZE_CHIPS: { label: string; w: number; h: number }[] = [
  { label: '30×60', w: 30, h: 60 },
  { label: '30×30', w: 30, h: 30 },
  { label: '60×60', w: 60, h: 60 },
  { label: '60×120', w: 60, h: 120 },
  { label: '20×20', w: 20, h: 20 },
  { label: '15×90', w: 15, h: 90 },
];

function TileSpecFields({
  heading,
  spec,
  globalPresets,
  onChange,
}: {
  heading?: string;
  spec: TileSpec;
  globalPresets: GlobalPresets;
  onChange: (patch: Partial<TileSpec>) => void;
}) {
  const applySize = (
    w: number,
    h: number,
    pattern: TilePattern = spec.pattern,
    forceRecommended = false,
  ) => {
    const prevRecWaste = getRecommendedTileWasteRate(
      spec.tileWidthCm,
      spec.tileHeightCm,
      spec.pattern,
      globalPresets,
    );
    const prevRecAdh = getRecommendedAdhesiveCoverage(
      spec.tileWidthCm,
      spec.tileHeightCm,
      globalPresets,
    );
    const nextRecWaste = getRecommendedTileWasteRate(w, h, pattern, globalPresets);
    const nextRecAdh = getRecommendedAdhesiveCoverage(w, h, globalPresets);

    const shouldUpdateWaste =
      forceRecommended || Math.abs(spec.wasteRate - prevRecWaste) < 1e-6;
    const shouldUpdateAdh =
      forceRecommended || Math.abs(spec.adhesiveCoverageSqmPerBag - prevRecAdh) < 1e-6;

    onChange({
      tileWidthCm: w,
      tileHeightCm: h,
      pattern,
      wasteRate: shouldUpdateWaste ? nextRecWaste : spec.wasteRate,
      adhesiveCoverageSqmPerBag: shouldUpdateAdh
        ? nextRecAdh
        : spec.adhesiveCoverageSqmPerBag,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {heading && <h3 style={{ margin: 0 }}>{heading}</h3>}
      <div className="grid-2">
        <div className="field">
          <label>品牌（選填）</label>
          <input
            className="input"
            type="text"
            placeholder="例如：冠軍、三洋、白馬"
            value={spec.brandName ?? ''}
            onChange={(e) => onChange({ brandName: e.target.value })}
          />
        </div>
        <div className="field">
          <label>型號／品名（選填）</label>
          <input
            className="input"
            type="text"
            placeholder="例如：霧灰、止滑石英磚"
            value={spec.modelName}
            onChange={(e) => onChange({ modelName: e.target.value })}
          />
        </div>
      </div>
      <div className="field">
        <label>常見磁磚規格快選（cm）</label>
        <QuickChips
          options={TILE_SIZE_CHIPS.map((c) => ({
            label: c.label,
            value: c,
            active: spec.tileWidthCm === c.w && spec.tileHeightCm === c.h,
          }))}
          onSelect={(c) => applySize(c.w, c.h, spec.pattern, true)}
        />
      </div>
      <div className="grid-3">
        <NumericInput
          label="磚寬"
          value={spec.tileWidthCm}
          unitLabel="cm"
          onChange={(v) => applySize(v, spec.tileHeightCm)}
        />
        <NumericInput
          label="磚長"
          value={spec.tileHeightCm}
          unitLabel="cm"
          onChange={(v) => applySize(spec.tileWidthCm, v)}
        />
        <NumericInput
          label="每箱片數"
          value={spec.piecesPerBox}
          unitLabel="片"
          placeholder="選填"
          allowEmpty
          onChange={() => {}}
          onChangeOptional={(v) =>
            onChange({ piecesPerBox: v && v > 0 ? Math.floor(v) : undefined })
          }
        />
      </div>
      <div className="field">
        <label>拼貼方式與損耗</label>
        <QuickChips
          options={[
            { label: '正貼', value: 'straight' as TilePattern, active: spec.pattern === 'straight' },
            { label: '交丁/工字 (10%)', value: 'stagger' as TilePattern, active: spec.pattern === 'stagger' },
            { label: '45°斜貼 (15%)', value: 'diagonal' as TilePattern, active: spec.pattern === 'diagonal' },
          ]}
          onSelect={(pat) => applySize(spec.tileWidthCm, spec.tileHeightCm, pat, true)}
        />
      </div>
      <div className="grid-2">
        <NumericInput
          label="損耗率"
          value={Number((spec.wasteRate * 100).toFixed(1))}
          unitLabel="%"
          onChange={(v) => onChange({ wasteRate: v / 100 })}
        />
        <NumericInput
          label="益膠泥覆蓋率"
          value={spec.adhesiveCoverageSqmPerBag}
          unitLabel="m²/包"
          onChange={(v) => onChange({ adhesiveCoverageSqmPerBag: v })}
        />
      </div>
    </div>
  );
}

interface MetalTrimFieldsProps {
  room: Room;
  unit: Unit;
  selectedWallIds: string[] | 'all';
  tileTopHeightM: number | 'full';
  includeMetalTrim: boolean;
  includeDoors: boolean;
  includeWindows: boolean;
  includeColumns: boolean;
  extraLengthM: number;
  wasteRate: number;
  onChange: (patch: {
    includeMetalTrim?: boolean;
    metalTrimIncludeDoors?: boolean;
    metalTrimIncludeWindows?: boolean;
    metalTrimIncludeColumns?: boolean;
    metalTrimExtraLengthM?: number;
    metalTrimWasteRate?: number;
  }) => void;
}

function MetalTrimFields({
  room,
  unit,
  selectedWallIds,
  tileTopHeightM,
  includeMetalTrim,
  includeDoors,
  includeWindows,
  includeColumns,
  extraLengthM,
  wasteRate,
  onChange,
}: MetalTrimFieldsProps) {
  const preview = includeMetalTrim
    ? computeWallTileMetalTrimGeometry(
        room.walls,
        room.openings,
        room.columns,
        selectedWallIds,
        tileTopHeightM,
        { includeDoors, includeWindows, includeColumns, extraLengthM },
        unit,
      )
    : null;

  return (
    <div className="card" style={{ background: 'var(--surface-alt)', borderWidth: 1, padding: 10 }}>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={includeMetalTrim}
          onChange={(e) =>
            onChange({
              includeMetalTrim: e.target.checked,
              metalTrimIncludeDoors: includeDoors,
              metalTrimIncludeWindows: includeWindows,
              metalTrimIncludeColumns: includeColumns,
              metalTrimExtraLengthM: extraLengthM,
              metalTrimWasteRate: wasteRate,
            })
          }
        />
        <span>附加工項：金屬收邊條（門框／窗框／柱子尖角）</span>
      </label>
      {includeMetalTrim && (
        <div style={{ paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={includeDoors}
              onChange={(e) => onChange({ metalTrimIncludeDoors: e.target.checked })}
            />
            <span>門框（3 邊：左右立邊＋上橫邊）</span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={includeWindows}
              onChange={(e) => onChange({ metalTrimIncludeWindows: e.target.checked })}
            />
            <span>窗框（4 邊：上下左右四邊）</span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={includeColumns}
              onChange={(e) => onChange({ metalTrimIncludeColumns: e.target.checked })}
            />
            <span>柱子尖角（角柱 1 條／邊柱 2 條陽角）</span>
          </label>
          <div className="grid-2">
            <LengthInput
              label="其他收邊長度（選填，如半高頂緣／壁龕）"
              meters={extraLengthM}
              unit={unit}
              onChangeMeters={(val) => onChange({ metalTrimExtraLengthM: val })}
            />
            <NumericInput
              label="收邊條損耗率"
              value={Number((wasteRate * 100).toFixed(1))}
              unitLabel="%"
              onChange={(v) => onChange({ metalTrimWasteRate: v / 100 })}
            />
          </div>
          {preview && (
            <div className="muted" style={{ fontSize: 13 }}>
              {preview.formulaText}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function WorkItemParamsForm({
  room,
  unit,
  params,
  globalPresets,
  onChange,
  onResetToGlobalPresets,
}: WorkItemParamsFormProps) {
  const renderForm = () => {
    switch (params.type) {
      case 'brick': {
        const p = params;
        const update = (patch: Partial<BrickParams>) => onChange({ ...p, ...patch });
        const handleBrickType = (bt: BrickType) => {
          const bp = globalPresets.brick;
          if (bt === 'red_half') {
            update({
              brickType: bt,
              bricksPerSqm: bp.halfBrickPerSqm,
              mortarM3PerSqm: bp.halfBrickMortarPerSqm,
              baggedMortarBagsPerSqm: bp.halfBrickBagPerSqm,
            });
          } else if (bt === 'red_full') {
            update({
              brickType: bt,
              bricksPerSqm: bp.fullBrickPerSqm,
              mortarM3PerSqm: bp.fullBrickMortarPerSqm,
              baggedMortarBagsPerSqm: bp.fullBrickBagPerSqm,
            });
          } else if (bt === 'light_brick') {
            update({
              brickType: bt,
              bricksPerSqm: bp.lightBrickPerSqm,
              baggedMortarBagsPerSqm: bp.lightBrickAdhesivePerSqm,
            });
          } else {
            update({ brickType: bt });
          }
        };

        return (
          <>
            <WallSelector
              room={room}
              selectedWallIds={p.selectedWallIds}
              onChange={(ids) => update({ selectedWallIds: ids })}
            />
            <div className="field">
              <label>磚種與砌法</label>
              <QuickChips
                options={[
                  { label: '紅磚 1/2B', value: 'red_half' as BrickType, active: p.brickType === 'red_half' },
                  { label: '紅磚 1B', value: 'red_full' as BrickType, active: p.brickType === 'red_full' },
                  { label: '白磚 60×20', value: 'light_brick' as BrickType, active: p.brickType === 'light_brick' },
                  { label: '自訂', value: 'custom' as BrickType, active: p.brickType === 'custom' },
                ]}
                onSelect={handleBrickType}
              />
            </div>
            <div className="grid-2">
              <NumericInput
                label="每 m² 磚塊數"
                value={p.bricksPerSqm}
                unitLabel="塊"
                onChange={(v) => update({ bricksPerSqm: v })}
              />
              <NumericInput
                label="損耗率"
                value={Number((p.wasteRate * 100).toFixed(1))}
                unitLabel="%"
                onChange={(v) => update({ wasteRate: v / 100 })}
              />
            </div>
            {p.brickType !== 'light_brick' && (
              <div className="grid-2">
                <div className="field">
                  <label>砌築砂漿方式</label>
                  <select
                    className="select"
                    value={p.mortarMode}
                    onChange={(e) => update({ mortarMode: e.target.value as MortarMode })}
                  >
                    <option value="self_mix">自拌水泥＋砂</option>
                    <option value="bagged">袋裝砌磚砂漿 (25kg)</option>
                  </select>
                </div>
                {p.mortarMode === 'self_mix' ? (
                  <div className="field">
                    <label>配比</label>
                    <select
                      className="select"
                      value={p.mixRatio}
                      onChange={(e) => update({ mixRatio: e.target.value as MixRatioKey })}
                    >
                      <option value="1:3">1:3（標準）</option>
                      <option value="1:2">1:2</option>
                      <option value="1:4">1:4</option>
                    </select>
                  </div>
                ) : (
                  <NumericInput
                    label="每 m² 袋裝包數"
                    value={p.baggedMortarBagsPerSqm}
                    unitLabel="包"
                    onChange={(v) => update({ baggedMortarBagsPerSqm: v })}
                  />
                )}
              </div>
            )}
          </>
        );
      }

      case 'plaster': {
        const p = params;
        const update = (patch: Partial<PlasterParams>) => onChange({ ...p, ...patch });
        const includeWall = p.surfaceTarget === 'wall' || p.surfaceTarget === 'both';
        const includeFloor = p.surfaceTarget === 'floor' || p.surfaceTarget === 'both';
        const isBoth = p.surfaceTarget === 'both';

        const toggleSurface = (nextWall: boolean, nextFloor: boolean) => {
          if (!nextWall && !nextFloor) return;
          if (nextWall && nextFloor) {
            update({
              surfaceTarget: 'both',
              thicknessCm:
                p.surfaceTarget === 'wall'
                  ? p.thicknessCm
                  : globalPresets.plaster.wallThicknessCm,
              floorThicknessCm:
                p.surfaceTarget === 'floor'
                  ? p.thicknessCm
                  : (p.floorThicknessCm ?? globalPresets.plaster.floorThicknessCm),
            });
          } else if (nextWall) {
            update({
              surfaceTarget: 'wall',
              thicknessCm:
                p.surfaceTarget === 'both'
                  ? p.thicknessCm
                  : globalPresets.plaster.wallThicknessCm,
            });
          } else {
            update({
              surfaceTarget: 'floor',
              thicknessCm: p.floorThicknessCm ?? globalPresets.plaster.floorThicknessCm,
            });
          }
        };

        return (
          <>
            <div className="field">
              <label>勾選施作部位（可單選或複選）</label>
              <div className="grid-2">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={includeWall}
                    onChange={(e) => toggleSurface(e.target.checked, includeFloor)}
                  />
                  <span>牆面打底</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={includeFloor}
                    onChange={(e) => toggleSurface(includeWall, e.target.checked)}
                  />
                  <span>地坪打底</span>
                </label>
              </div>
            </div>
            {includeWall && (
              <>
                <WallSelector
                  room={room}
                  selectedWallIds={p.selectedWallIds}
                  onChange={(ids) => update({ selectedWallIds: ids })}
                />
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={p.doubleSided}
                    onChange={(e) => update({ doubleSided: e.target.checked })}
                  />
                  <span>牆面雙面粉刷（牆面積 × 2，新砌隔間牆適用）</span>
                </label>
              </>
            )}
            {isBoth ? (
              <div className="grid-3">
                <NumericInput
                  label="牆面厚度"
                  value={p.thicknessCm}
                  unitLabel="cm"
                  onChange={(v) => update({ thicknessCm: v })}
                />
                <NumericInput
                  label="地坪厚度"
                  value={p.floorThicknessCm ?? globalPresets.plaster.floorThicknessCm}
                  unitLabel="cm"
                  onChange={(v) => update({ floorThicknessCm: v })}
                />
                <NumericInput
                  label="損耗率"
                  value={Number((p.wasteRate * 100).toFixed(1))}
                  unitLabel="%"
                  onChange={(v) => update({ wasteRate: v / 100 })}
                />
              </div>
            ) : (
              <div className="grid-2">
                <NumericInput
                  label="粉刷厚度"
                  value={p.thicknessCm}
                  unitLabel="cm"
                  onChange={(v) => update({ thicknessCm: v })}
                />
                <NumericInput
                  label="損耗率"
                  value={Number((p.wasteRate * 100).toFixed(1))}
                  unitLabel="%"
                  onChange={(v) => update({ wasteRate: v / 100 })}
                />
              </div>
            )}
            <div className="grid-2">
              <div className="field">
                <label>砂漿模式</label>
                <select
                  className="select"
                  value={p.mortarMode}
                  onChange={(e) => update({ mortarMode: e.target.value as MortarMode })}
                >
                  <option value="self_mix">自拌水泥＋沙子</option>
                  <option value="bagged">袋裝打底砂漿 (25kg)</option>
                </select>
              </div>
              {p.mortarMode === 'self_mix' ? (
                <div className="field">
                  <label>水泥砂配比</label>
                  <select
                    className="select"
                    value={p.mixRatio}
                    onChange={(e) => update({ mixRatio: e.target.value as MixRatioKey })}
                  >
                    <option value="1:3">1:3（標準打底）</option>
                    <option value="1:2">1:2（高強度）</option>
                    <option value="1:4">1:4</option>
                  </select>
                </div>
              ) : (
                <NumericInput
                  label="每 cm 耗材量"
                  value={p.bagKgPerSqmPerCm}
                  unitLabel="kg/m²"
                  onChange={(v) => update({ bagKgPerSqmPerCm: v })}
                />
              )}
            </div>
          </>
        );
      }

      case 'tile': {
        const p = params;
        const update = (patch: Partial<TileParams>) => onChange({ ...p, ...patch });
        const isBoth = p.placement === 'both';
        const sameTile = isBoth && (p.sameTileForFloor === true || (p.sameTileForFloor === undefined && !p.floorTile));
        const activeFloorTile: TileSpec = p.floorTile ?? createDefaultFloorTileSpec(globalPresets);

        const handlePlacementChange = (pl: TilePlacement) => {
          if (pl === 'both') {
            update({
              placement: 'both',
              sameTileForFloor: p.sameTileForFloor ?? false,
              floorTile: p.floorTile ?? createDefaultFloorTileSpec(globalPresets),
            });
          } else {
            update({ placement: pl });
          }
        };

        return (
          <>
            <div className="field">
              <label>施作面</label>
              <QuickChips
                options={[
                  { label: '牆面貼磚（壁磚）', value: 'wall' as TilePlacement, active: p.placement === 'wall' },
                  { label: '地坪貼磚（地磚）', value: 'floor' as TilePlacement, active: p.placement === 'floor' },
                  { label: '牆面＋地坪貼磚', value: 'both' as TilePlacement, active: p.placement === 'both' },
                ]}
                onSelect={handlePlacementChange}
              />
            </div>
            {(p.placement === 'wall' || p.placement === 'both') && (
              <>
                <WallSelector
                  room={room}
                  selectedWallIds={p.selectedWallIds}
                  onChange={(ids) => update({ selectedWallIds: ids })}
                />
                <div className="field">
                  <label>壁磚貼到高度（上方可搭配油漆工項從該高度以上起刷）</label>
                  <QuickChips
                    options={[
                      { label: '全高到頂', value: 'full' as number | 'full', active: (p.wallHeightLimitM ?? 'full') === 'full' },
                      { label: '120cm 腰牆', value: 1.2 as number | 'full', active: p.wallHeightLimitM === 1.2 },
                      { label: '150cm', value: 1.5 as number | 'full', active: p.wallHeightLimitM === 1.5 },
                      { label: '180cm', value: 1.8 as number | 'full', active: p.wallHeightLimitM === 1.8 },
                      { label: '210cm', value: 2.1 as number | 'full', active: p.wallHeightLimitM === 2.1 },
                    ]}
                    onSelect={(val) => update({ wallHeightLimitM: val })}
                  />
                </div>
                {p.wallHeightLimitM !== undefined && p.wallHeightLimitM !== 'full' && (
                  <LengthInput
                    label="自訂壁磚貼高上限"
                    meters={p.wallHeightLimitM}
                    unit={unit}
                    onChangeMeters={(val) => update({ wallHeightLimitM: val })}
                  />
                )}
              </>
            )}

            {isBoth ? (
              <>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={sameTile}
                    onChange={(e) =>
                      update({
                        sameTileForFloor: e.target.checked,
                        floorTile: p.floorTile ?? createDefaultFloorTileSpec(globalPresets),
                      })
                    }
                  />
                  <span>地坪貼磚與牆面貼磚使用同款同尺寸（通鋪）</span>
                </label>

                <div
                  className="card"
                  style={{ background: 'var(--surface-alt)', borderWidth: 1 }}
                >
                  <TileSpecFields
                    heading={sameTile ? '牆面＋地坪共用磁磚規格' : '牆面貼磚規格（壁磚）'}
                    spec={p}
                    globalPresets={globalPresets}
                    onChange={(patch) => update(patch)}
                  />
                </div>

                {!sameTile && (
                  <div
                    className="card"
                    style={{ background: 'var(--surface-alt)', borderWidth: 1 }}
                  >
                    <TileSpecFields
                      heading="地坪貼磚規格（地磚）"
                      spec={activeFloorTile}
                      globalPresets={globalPresets}
                      onChange={(patch) =>
                        update({ floorTile: { ...activeFloorTile, ...patch } })
                      }
                    />
                  </div>
                )}
              </>
            ) : (
              <TileSpecFields
                spec={p}
                globalPresets={globalPresets}
                onChange={(patch) => update(patch)}
              />
            )}

            <div className="grid-2">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeAdhesive}
                  onChange={(e) => update({ includeAdhesive: e.target.checked })}
                />
                <span>計算益膠泥 (25kg)</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeGrout}
                  onChange={(e) => update({ includeGrout: e.target.checked })}
                />
                <span>計算填縫劑 (2kg)</span>
              </label>
            </div>

            {(p.placement === 'wall' || p.placement === 'both') && (
              <MetalTrimFields
                room={room}
                unit={unit}
                selectedWallIds={p.selectedWallIds}
                tileTopHeightM={p.wallHeightLimitM ?? 'full'}
                includeMetalTrim={Boolean(p.includeMetalTrim)}
                includeDoors={p.metalTrimIncludeDoors ?? true}
                includeWindows={p.metalTrimIncludeWindows ?? true}
                includeColumns={p.metalTrimIncludeColumns ?? true}
                extraLengthM={p.metalTrimExtraLengthM ?? 0}
                wasteRate={p.metalTrimWasteRate ?? 0.05}
                onChange={(patch) => update(patch)}
              />
            )}

            {(p.placement === 'floor' || p.placement === 'both') && (
              <div
                className="card"
                style={{ background: 'var(--surface-alt)', borderWidth: 1 }}
              >
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={Boolean(p.includeFloorBed)}
                    onChange={(e) =>
                      update({
                        includeFloorBed: e.target.checked,
                        floorBedThicknessCm:
                          p.floorBedThicknessCm ?? globalPresets.plaster.floorThicknessCm,
                        floorBedMortarMode: p.floorBedMortarMode ?? 'self_mix',
                        floorBedMixRatio: p.floorBedMixRatio ?? '1:3',
                        floorBedWasteRate: p.floorBedWasteRate ?? globalPresets.plaster.wasteRate,
                      })
                    }
                  />
                  <span>一併計算地坪打底（水泥砂漿打底，與地坪貼磚共用面積）</span>
                </label>
                {p.includeFloorBed && (
                  <>
                    <QuickChips
                      ariaLabel="地坪打底厚度快選"
                      options={[2, 3, 4, 5].map((cm) => ({
                        label: cm === 3 ? '3cm（標準）' : `${cm}cm`,
                        value: cm,
                        active: (p.floorBedThicknessCm ?? 3) === cm,
                      }))}
                      onSelect={(cm) => update({ floorBedThicknessCm: cm })}
                    />
                    <div className="grid-2">
                      <NumericInput
                        label="地坪打底厚度"
                        value={p.floorBedThicknessCm ?? globalPresets.plaster.floorThicknessCm}
                        unitLabel="cm"
                        onChange={(v) => update({ floorBedThicknessCm: v })}
                      />
                      <NumericInput
                        label="打底損耗率"
                        value={Number(
                          ((p.floorBedWasteRate ?? globalPresets.plaster.wasteRate) * 100).toFixed(1),
                        )}
                        unitLabel="%"
                        onChange={(v) => update({ floorBedWasteRate: v / 100 })}
                      />
                    </div>
                    <div className="grid-2">
                      <div className="field">
                        <label>地坪打底砂漿模式</label>
                        <select
                          className="select"
                          value={p.floorBedMortarMode ?? 'self_mix'}
                          onChange={(e) =>
                            update({ floorBedMortarMode: e.target.value as MortarMode })
                          }
                        >
                          <option value="self_mix">自拌水泥＋沙子</option>
                          <option value="bagged">袋裝打底砂漿 (25kg)</option>
                        </select>
                      </div>
                      {(p.floorBedMortarMode ?? 'self_mix') === 'self_mix' && (
                        <div className="field">
                          <label>打底配比</label>
                          <select
                            className="select"
                            value={p.floorBedMixRatio ?? '1:3'}
                            onChange={(e) =>
                              update({ floorBedMixRatio: e.target.value as MixRatioKey })
                            }
                          >
                            <option value="1:3">1:3（標準打底）</option>
                            <option value="1:2">1:2（高強度）</option>
                            <option value="1:4">1:4</option>
                          </select>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        );
      }

      case 'concrete': {
        const p = params;
        const update = (patch: Partial<ConcreteParams>) => onChange({ ...p, ...patch });
        return (
          <>
            <div className="field">
              <label>厚度計算模式</label>
              <QuickChips
                options={[
                  { label: '固定厚度', value: 'fixed' as ConcreteThicknessMode, active: p.thicknessMode === 'fixed' },
                  { label: '找坡均厚（最薄＋最厚）', value: 'slope' as ConcreteThicknessMode, active: p.thicknessMode === 'slope' },
                ]}
                onSelect={(m) => update({ thicknessMode: m })}
              />
            </div>
            {p.thicknessMode === 'fixed' ? (
              <div className="grid-2">
                <NumericInput
                  label="墊高／澆置厚度"
                  value={p.thicknessCm}
                  unitLabel="cm"
                  onChange={(v) => update({ thicknessCm: v })}
                />
                <NumericInput
                  label="損耗率"
                  value={Number((p.wasteRate * 100).toFixed(1))}
                  unitLabel="%"
                  onChange={(v) => update({ wasteRate: v / 100 })}
                />
              </div>
            ) : (
              <div className="grid-3">
                <NumericInput
                  label="最薄"
                  value={p.minThicknessCm}
                  unitLabel="cm"
                  onChange={(v) => update({ minThicknessCm: v })}
                />
                <NumericInput
                  label="最厚"
                  value={p.maxThicknessCm}
                  unitLabel="cm"
                  onChange={(v) => update({ maxThicknessCm: v })}
                />
                <NumericInput
                  label="損耗"
                  value={Number((p.wasteRate * 100).toFixed(1))}
                  unitLabel="%"
                  onChange={(v) => update({ wasteRate: v / 100 })}
                />
              </div>
            )}
            <div className="grid-2">
              <div className="field">
                <label>叫料方式</label>
                <select
                  className="select"
                  value={p.materialMode}
                  onChange={(e) => update({ materialMode: e.target.value as ConcreteMaterialMode })}
                >
                  <option value="ready_mix">預拌混凝土車 (m³)</option>
                  <option value="self_mix_1_3">自拌 1:3 水泥砂（乾濕墊高）</option>
                  <option value="self_mix_1_2_4">自拌 1:2:4 混凝土（含碎石）</option>
                </select>
              </div>
              {p.materialMode === 'ready_mix' && (
                <div className="field">
                  <label>叫料進位級距</label>
                  <select
                    className="select"
                    value={String(p.readyMixStepM3)}
                    onChange={(e) => update({ readyMixStepM3: Number(e.target.value) as 0.5 | 0.1 })}
                  >
                    <option value="0.5">每 0.5 m³ 進位</option>
                    <option value="0.1">每 0.1 m³ 進位</option>
                  </select>
                </div>
              )}
            </div>
          </>
        );
      }

      case 'waterproof': {
        const p = params;
        const update = (patch: Partial<WaterproofParams>) => onChange({ ...p, ...patch });
        const includeOpeningFrames = p.includeOpeningFrames ?? true;
        const frameWpGeom = computeOpeningFrameWaterproofGeometry(room.openings, unit);
        return (
          <>
            <div className="grid-2">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeFloor}
                  onChange={(e) => update({ includeFloor: e.target.checked })}
                />
                <span>含地坪防水</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeWall}
                  onChange={(e) => update({ includeWall: e.target.checked })}
                />
                <span>含牆面翻起防水</span>
              </label>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={includeOpeningFrames}
                onChange={(e) => update({ includeOpeningFrames: e.target.checked })}
              />
              <span>
                含窗框四周防水（外牆／對外側開孔四邊
                {frameWpGeom.openingCount > 0
                  ? `，已標記 ${formatNumber(frameWpGeom.openingCount, 0)} 處／${formatNumber(frameWpGeom.netAreaSqm, 2)} m²`
                  : '，目前尚未標記開孔'}
                ）
              </span>
            </label>
            {includeOpeningFrames && frameWpGeom.openingCount === 0 && room.openings.length > 0 && (
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                提示：室內面不需做窗框防水；若窗戶對面（外牆側）需要施作，請至上方「牆面洞口扣減」勾選該窗戶的「需施作窗框四周防水」。
              </p>
            )}

            {p.includeWall && (
              <>
                <WallSelector
                  room={room}
                  selectedWallIds={p.selectedWallIds}
                  onChange={(ids) => update({ selectedWallIds: ids })}
                />
                <div className="field">
                  <label>牆面翻起高度</label>
                  <QuickChips
                    options={[
                      { label: '30cm 翻邊', value: 0.3 as number | 'full', active: p.riseHeightM === 0.3 },
                      { label: '180cm 衛浴', value: 1.8 as number | 'full', active: p.riseHeightM === 1.8 },
                      { label: '全高到頂', value: 'full' as number | 'full', active: p.riseHeightM === 'full' },
                    ]}
                    onSelect={(val) => update({ riseHeightM: val })}
                  />
                </div>
                {p.riseHeightM !== 'full' && (
                  <LengthInput
                    label="自訂翻起高度"
                    meters={p.riseHeightM}
                    unit={unit}
                    onChangeMeters={(val) => update({ riseHeightM: val })}
                  />
                )}
              </>
            )}

            <div className="grid-3">
              <NumericInput
                label="塗佈道數"
                value={p.coats}
                unitLabel="道"
                onChange={(v) => update({ coats: Math.max(1, Math.min(6, Math.round(v || 1))) })}
              />
              <NumericInput
                label="單道覆蓋"
                value={p.coverageSqmPerBucketPerCoat}
                unitLabel="m²/桶"
                onChange={(v) => update({ coverageSqmPerBucketPerCoat: v })}
              />
              <NumericInput
                label="損耗"
                value={Number((p.wasteRate * 100).toFixed(1))}
                unitLabel="%"
                onChange={(v) => update({ wasteRate: v / 100 })}
              />
            </div>

            <div className="field">
              <label>防水材名稱</label>
              <input
                className="input"
                type="text"
                value={p.materialName}
                onChange={(e) => update({ materialName: e.target.value })}
              />
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={p.includeMesh}
                onChange={(e) => update({ includeMesh: e.target.checked })}
              />
              <span>選配：全區抗裂不織布（{p.meshRollSqm} m²/捲，+5% 損耗）</span>
            </label>

            {p.includeWall && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeCornerTape}
                  onChange={(e) => update({ includeCornerTape: e.target.checked })}
                />
                <span>選配：牆地角加強帶（{p.tapeRollM} m/捲，牆底總長 +5% 不扣門）</span>
              </label>
            )}
          </>
        );
      }

      case 'stair_plaster': {
        const p = params;
        const update = (patch: Partial<StairPlasterParams>) => onChange({ ...p, ...patch });
        return (
          <>
            <div className="field">
              <label>勾選要粉刷的樓梯部位（自動依上方樓梯尺寸計算）</label>
              <div className="grid-2">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={p.includeTreadRiser}
                    onChange={(e) => update({ includeTreadRiser: e.target.checked })}
                  />
                  <span>① 踏面＋踢面</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={p.includeLandingTop}
                    onChange={(e) => update({ includeLandingTop: e.target.checked })}
                  />
                  <span>② 轉台正面</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={p.includeSoffit}
                    onChange={(e) => update({ includeSoffit: e.target.checked })}
                  />
                  <span>③ 梯底斜面</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={p.includeLandingBottom}
                    onChange={(e) => update({ includeLandingBottom: e.target.checked })}
                  />
                  <span>④ 轉台底面</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={p.includeUnderWall}
                    onChange={(e) => update({ includeUnderWall: e.target.checked })}
                  />
                  <span>⑥ 梯下封牆</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={p.includeStairwellWalls}
                    onChange={(e) => update({ includeStairwellWalls: e.target.checked })}
                  />
                  <span>⑦ 樓梯間牆面</span>
                </label>
              </div>
            </div>

            <div className="field">
              <label>⑤ 外露階梯側邊（含 N 階三角側緣＋斜板厚）</label>
              <QuickChips
                options={[
                  { label: '無側邊', value: 0 as 0 | 1 | 2, active: p.sideFaces === 0 },
                  { label: '單側 (1面)', value: 1 as 0 | 1 | 2, active: p.sideFaces === 1 },
                  { label: '雙側 (2面)', value: 2 as 0 | 1 | 2, active: p.sideFaces === 2 },
                ]}
                onSelect={(faces) => update({ sideFaces: faces })}
              />
            </div>

            {p.includeStairwellWalls && (
              <WallSelector
                room={room}
                selectedWallIds={p.selectedWallIds}
                onChange={(ids) => update({ selectedWallIds: ids })}
              />
            )}

            <div className="grid-2">
              <NumericInput
                label="粉刷厚度"
                value={p.thicknessCm}
                unitLabel="cm"
                onChange={(v) => update({ thicknessCm: v })}
              />
              <NumericInput
                label="損耗率"
                value={Number((p.wasteRate * 100).toFixed(1))}
                unitLabel="%"
                onChange={(v) => update({ wasteRate: v / 100 })}
              />
            </div>
            <div className="grid-2">
              <div className="field">
                <label>砂漿模式</label>
                <select
                  className="select"
                  value={p.mortarMode}
                  onChange={(e) => update({ mortarMode: e.target.value as MortarMode })}
                >
                  <option value="self_mix">自拌水泥＋沙子</option>
                  <option value="bagged">袋裝打底砂漿 (25kg)</option>
                </select>
              </div>
              {p.mortarMode === 'self_mix' ? (
                <div className="field">
                  <label>水泥砂配比</label>
                  <select
                    className="select"
                    value={p.mixRatio}
                    onChange={(e) => update({ mixRatio: e.target.value as MixRatioKey })}
                  >
                    <option value="1:3">1:3（標準打底）</option>
                    <option value="1:2">1:2</option>
                    <option value="1:4">1:4</option>
                  </select>
                </div>
              ) : (
                <NumericInput
                  label="每 cm 耗材量"
                  value={p.bagKgPerSqmPerCm}
                  unitLabel="kg/m²"
                  onChange={(v) => update({ bagKgPerSqmPerCm: v })}
                />
              )}
            </div>
          </>
        );
      }

      case 'stair_tile': {
        const p = params;
        const update = (patch: Partial<StairTileParams>) => onChange({ ...p, ...patch });
        const activeRiserTile: TileSpec = p.riserTile ?? {
          brandName: '',
          modelName: '',
          tileWidthCm: 20,
          tileHeightCm: 60,
          pattern: 'straight',
          wasteRate: globalPresets.stair.tileWasteRate,
          adhesiveCoverageSqmPerBag: getRecommendedAdhesiveCoverage(20, 60, globalPresets),
        };
        return (
          <>
            <div className="field">
              <label>磁磚計算法</label>
              <QuickChips
                options={[
                  { label: '面積＋高損耗法 (12%)', value: 'area' as StairTileCalcMode, active: p.calcMode === 'area' },
                  { label: '按階整片法（不拼碎料）', value: 'per_step' as StairTileCalcMode, active: p.calcMode === 'per_step' },
                ]}
                onSelect={(mode) =>
                  update({
                    calcMode: mode,
                    wasteRate: mode === 'per_step' ? 0.05 : globalPresets.stair.tileWasteRate,
                  })
                }
              />
            </div>

            <div className="grid-2">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeTreadRiser}
                  onChange={(e) => update({ includeTreadRiser: e.target.checked })}
                />
                <span>① 踏面＋踢面</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeLandingTop}
                  onChange={(e) => update({ includeLandingTop: e.target.checked })}
                />
                <span>② 轉台正面</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeStairwellWalls}
                  onChange={(e) => update({ includeStairwellWalls: e.target.checked })}
                />
                <span>⑦ 含梯間牆面</span>
              </label>
            </div>

            {p.includeStairwellWalls && (
              <>
                <WallSelector
                  room={room}
                  selectedWallIds={p.selectedWallIds}
                  onChange={(ids) => update({ selectedWallIds: ids })}
                />
                <div className="field">
                  <label>梯間牆面貼磚高度</label>
                  <QuickChips
                    options={[
                      { label: '全高', value: 'full' as number | 'full', active: (p.wallHeightLimitM ?? 'full') === 'full' },
                      { label: '120cm 腰牆', value: 1.2 as number | 'full', active: p.wallHeightLimitM === 1.2 },
                      { label: '150cm', value: 1.5 as number | 'full', active: p.wallHeightLimitM === 1.5 },
                      { label: '180cm', value: 1.8 as number | 'full', active: p.wallHeightLimitM === 1.8 },
                    ]}
                    onSelect={(val) => update({ wallHeightLimitM: val })}
                  />
                </div>
              </>
            )}

            <div className="field">
              <label>外露側邊貼磚</label>
              <QuickChips
                options={[
                  { label: '不貼側邊', value: 0 as 0 | 1 | 2, active: p.sideFaces === 0 },
                  { label: '單側 (1面)', value: 1 as 0 | 1 | 2, active: p.sideFaces === 1 },
                  { label: '雙側 (2面)', value: 2 as 0 | 1 | 2, active: p.sideFaces === 2 },
                ]}
                onSelect={(faces) => update({ sideFaces: faces })}
              />
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={p.sameTileForRiser}
                onChange={(e) =>
                  update({ sameTileForRiser: e.target.checked, riserTile: activeRiserTile })
                }
              />
              <span>踏面與踢面使用同款同尺寸磁磚</span>
            </label>

            <div className="card" style={{ background: 'var(--surface-alt)', borderWidth: 1 }}>
              <TileSpecFields
                heading={p.sameTileForRiser ? '樓梯共用磁磚規格' : '踏面＋轉台磁磚規格'}
                spec={p}
                globalPresets={globalPresets}
                onChange={(patch) => update(patch)}
              />
            </div>

            {!p.sameTileForRiser && (
              <div className="card" style={{ background: 'var(--surface-alt)', borderWidth: 1 }}>
                <TileSpecFields
                  heading="踢面（與梯牆）磁磚規格"
                  spec={activeRiserTile}
                  globalPresets={globalPresets}
                  onChange={(patch) => update({ riserTile: { ...activeRiserTile, ...patch } })}
                />
              </div>
            )}

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={p.includeNosing}
                onChange={(e) => update({ includeNosing: e.target.checked })}
              />
              <span>計算樓梯止滑條／樓梯鼻收邊條長度（每階前緣總長，單位 m）</span>
            </label>

            <div className="grid-2">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeAdhesive}
                  onChange={(e) => update({ includeAdhesive: e.target.checked })}
                />
                <span>計算益膠泥 (25kg)</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeGrout}
                  onChange={(e) => update({ includeGrout: e.target.checked })}
                />
                <span>計算填縫劑 (2kg)</span>
              </label>
            </div>
          </>
        );
      }

      case 'paint': {
        const p = params;
        const update = (patch: Partial<PaintParams>) => onChange({ ...p, ...patch });

        // Detect existing lower wall-tile height in the same room for one-tap alignment
        const roomWallTileLimit = room.workItems.reduce<number | null>((found, wi) => {
          if (found !== null) return found;
          if (
            wi.enabled &&
            wi.params.type === 'tile' &&
            (wi.params.placement === 'wall' || wi.params.placement === 'both') &&
            typeof wi.params.wallHeightLimitM === 'number'
          ) {
            return wi.params.wallHeightLimitM;
          }
          if (
            wi.enabled &&
            wi.params.type === 'stair_tile' &&
            wi.params.includeStairwellWalls &&
            typeof wi.params.wallHeightLimitM === 'number'
          ) {
            return wi.params.wallHeightLimitM;
          }
          return null;
        }, null);

        const handlePaintTypeOrBucket = (
          nextType: PaintCategory,
          nextBucket: PaintBucketSize,
        ) => {
          const base1Gal =
            nextType === 'latex'
              ? globalPresets.paint.latex1GalCoverage
              : nextType === 'exterior_waterproof'
                ? globalPresets.paint.exterior1GalCoverage
                : globalPresets.paint.cement1GalCoverage;
          const mult = nextBucket === '5gal' ? 5 : 1;
          update({
            paintType: nextType,
            bucketSize: nextBucket,
            coverageSqmPerBucketPerCoat: base1Gal * mult,
            primerCoverageSqmPerBucket: globalPresets.paint.primer1GalCoverage * mult,
          });
        };

        return (
          <>
            <div className="grid-2">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeWalls}
                  onChange={(e) => update({ includeWalls: e.target.checked })}
                />
                <span>刷牆面（自動扣門窗）</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeCeiling}
                  onChange={(e) => update({ includeCeiling: e.target.checked })}
                />
                <span>含天花板（帶入地坪）</span>
              </label>
            </div>

            {p.includeWalls && (
              <>
                <WallSelector
                  room={room}
                  selectedWallIds={p.selectedWallIds}
                  onChange={(ids) => update({ selectedWallIds: ids })}
                />
                <div className="field">
                  <label>牆面油漆起刷高度（下方貼磚、上方刷油漆適用）</label>
                  <QuickChips
                    options={[
                      { label: '0cm 全高', value: 0, active: p.wallStartHeightM === 0 },
                      { label: '120cm 以上', value: 1.2, active: p.wallStartHeightM === 1.2 },
                      { label: '150cm 以上', value: 1.5, active: p.wallStartHeightM === 1.5 },
                      { label: '180cm 以上', value: 1.8, active: p.wallStartHeightM === 1.8 },
                      { label: '210cm 以上', value: 2.1, active: p.wallStartHeightM === 2.1 },
                    ]}
                    onSelect={(val) => update({ wallStartHeightM: val })}
                  />
                </div>
                {roomWallTileLimit !== null && roomWallTileLimit !== p.wallStartHeightM && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => update({ wallStartHeightM: roomWallTileLimit })}
                  >
                    一鍵對齊本空間壁磚高度（從 {Math.round(roomWallTileLimit * 100)}cm 以上起刷）
                  </button>
                )}
                {p.wallStartHeightM > 0 && (
                  <LengthInput
                    label="自訂起刷高度（離地）"
                    meters={p.wallStartHeightM}
                    unit={unit}
                    onChangeMeters={(val) => update({ wallStartHeightM: val })}
                  />
                )}
              </>
            )}

            {room.stair && (
              <div className="card" style={{ background: 'var(--surface-alt)', borderWidth: 1 }}>
                <strong>樓梯連帶油漆部位（選配）</strong>
                <div className="grid-2">
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={p.includeStairSoffit}
                      onChange={(e) => update({ includeStairSoffit: e.target.checked })}
                    />
                    <span>梯底斜面＋轉台底</span>
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={p.includeStairUnderWall}
                      onChange={(e) => update({ includeStairUnderWall: e.target.checked })}
                    />
                    <span>梯下三角封牆</span>
                  </label>
                </div>
                <div className="field">
                  <label>樓梯外露側邊油漆</label>
                  <QuickChips
                    options={[
                      { label: '不刷側邊', value: 0 as 0 | 1 | 2, active: p.stairSideFaces === 0 },
                      { label: '單側 (1面)', value: 1 as 0 | 1 | 2, active: p.stairSideFaces === 1 },
                      { label: '雙側 (2面)', value: 2 as 0 | 1 | 2, active: p.stairSideFaces === 2 },
                    ]}
                    onSelect={(faces) => update({ stairSideFaces: faces })}
                  />
                </div>
              </div>
            )}

            <div className="field">
              <label>油漆種類</label>
              <QuickChips
                options={[
                  { label: '水泥漆', value: 'cement' as PaintCategory, active: p.paintType === 'cement' },
                  { label: '乳膠漆', value: 'latex' as PaintCategory, active: p.paintType === 'latex' },
                  { label: '外牆防水漆', value: 'exterior_waterproof' as PaintCategory, active: p.paintType === 'exterior_waterproof' },
                ]}
                onSelect={(t) => handlePaintTypeOrBucket(t, p.bucketSize)}
              />
            </div>

            <div className="grid-2">
              <div className="field">
                <label>包裝規格</label>
                <select
                  className="select"
                  value={p.bucketSize}
                  onChange={(e) =>
                    handlePaintTypeOrBucket(p.paintType, e.target.value as PaintBucketSize)
                  }
                >
                  <option value="1gal">1 加侖桶 (約 3.8L)</option>
                  <option value="5gal">5 加侖大桶 (約 19L)</option>
                </select>
              </div>
              <div className="field">
                <label>色號／顏色</label>
                <input
                  className="input"
                  type="text"
                  placeholder="例如：百合白、特白"
                  value={p.colorName}
                  onChange={(e) => update({ colorName: e.target.value })}
                />
              </div>
            </div>
            <QuickChips
              ariaLabel="常用油漆色號"
              options={['百合白', '特白', '玫瑰白', '象牙白'].map((c) => ({
                label: c,
                value: c,
                active: p.colorName === c,
              }))}
              onSelect={(c) => update({ colorName: c })}
            />

            <div className="grid-3">
              <NumericInput
                label="塗刷道數"
                value={p.coats}
                unitLabel="道"
                onChange={(v) => update({ coats: Math.max(1, Math.min(5, Math.round(v || 1))) })}
              />
              <NumericInput
                label="單道覆蓋"
                value={p.coverageSqmPerBucketPerCoat}
                unitLabel="m²/桶"
                onChange={(v) => update({ coverageSqmPerBucketPerCoat: v })}
              />
              <NumericInput
                label="損耗"
                value={Number((p.wasteRate * 100).toFixed(1))}
                unitLabel="%"
                onChange={(v) => update({ wasteRate: v / 100 })}
              />
            </div>

            <div className="grid-2">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includePutty}
                  onChange={(e) => update({ includePutty: e.target.checked })}
                />
                <span>計算批土 (20kg 桶)</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includePrimer}
                  onChange={(e) => update({ includePrimer: e.target.checked })}
                />
                <span>計算封閉底漆 (1道)</span>
              </label>
            </div>

            <div
              className="card"
              style={{ background: 'var(--surface-alt)', borderWidth: 1 }}
            >
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(p.includeSkimCoat)}
                  onChange={(e) =>
                    update({
                      includeSkimCoat: e.target.checked,
                      skimCoatThicknessCm: p.skimCoatThicknessCm ?? 0.4,
                      skimCoatMode: p.skimCoatMode ?? 'self_mix',
                    })
                  }
                />
                <span>一併計算水泥粉光（與油漆面共用面積，粉光後接批土油漆）</span>
              </label>
              {p.includeSkimCoat && (
                <>
                  <QuickChips
                    ariaLabel="粉光厚度快選"
                    options={[0.3, 0.4, 0.5].map((cm) => ({
                      label: cm === 0.4 ? '0.4cm（標準）' : `${cm}cm`,
                      value: cm,
                      active: (p.skimCoatThicknessCm ?? 0.4) === cm,
                    }))}
                    onSelect={(cm) => update({ skimCoatThicknessCm: cm })}
                  />
                  <div className="grid-2">
                    <NumericInput
                      label="粉光厚度"
                      value={p.skimCoatThicknessCm ?? 0.4}
                      unitLabel="cm"
                      onChange={(v) => update({ skimCoatThicknessCm: v })}
                    />
                    <div className="field">
                      <label>粉光砂漿模式</label>
                      <select
                        className="select"
                        value={p.skimCoatMode ?? 'self_mix'}
                        onChange={(e) => update({ skimCoatMode: e.target.value as MortarMode })}
                      >
                        <option value="self_mix">自拌 1:2 水泥＋細沙</option>
                        <option value="bagged">袋裝粉光砂漿 (25kg)</option>
                      </select>
                    </div>
                  </div>
                </>
              )}
            </div>
          </>
        );
      }

      case 'wall_finish': {
        const p = params;
        const update = (patch: Partial<WallFinishParams>) => onChange({ ...p, ...patch });
        const hasPaint = p.finishMode === 'paint_full' || p.finishMode === 'tile_and_paint';
        const hasTile = p.finishMode === 'tile_full' || p.finishMode === 'tile_and_paint';
        const hasCeiling = Boolean(room.ceilingHeightM && room.ceilingHeightM > 0);
        const unitLabel = unit === 'cm' ? 'cm' : 'm';

        const selectedWalls =
          p.selectedWallIds === 'all'
            ? room.walls
            : room.walls.filter((w) => p.selectedWallIds.includes(w.id));
        const autoRcCount = selectedWalls.filter((w) => w.structure !== 'drywall').length;
        const autoDrywallCount = selectedWalls.filter((w) => w.structure === 'drywall').length;
        const showRcControls =
          p.wallStructure === 'rc' || (p.wallStructure === 'auto' && autoRcCount > 0);
        const showDrywallControls =
          p.wallStructure === 'drywall' || (p.wallStructure === 'auto' && autoDrywallCount > 0);

        const applyModeOrStructure = (
          nextMode: WallFinishMode,
          nextStruct: WallStructureType,
        ) => {
          const nextHasRc = nextStruct === 'rc' || nextStruct === 'auto';
          const nextHasDrywall = nextStruct === 'drywall' || nextStruct === 'auto';
          const nextHasPaint = nextMode === 'paint_full' || nextMode === 'tile_and_paint';
          const nextHasTile = nextMode === 'tile_full' || nextMode === 'tile_and_paint';
          update({
            finishMode: nextMode,
            wallStructure: nextStruct,
            includePlaster: nextHasRc,
            includeSkimCoat: nextHasRc && nextHasPaint,
            includeAbGlue: nextHasDrywall && nextHasPaint,
            includePutty: nextHasPaint,
            includePaint: nextHasPaint,
            includeTile: nextHasTile,
          });
        };

        return (
          <>
            <WallSelector
              room={room}
              selectedWallIds={p.selectedWallIds}
              onChange={(ids) => update({ selectedWallIds: ids })}
            />

            {hasCeiling && room.ceilingHeightM && (
              <div className="alert-info" style={{ fontSize: 13 }}>
                📏 已套用空間天花板高度 {formatLength(room.ceilingHeightM, unit)} {unitLabel} →
                貼磚／油漆／打底預設算至{' '}
                <strong>
                  {formatLength(room.ceilingHeightM + 0.1, unit)} {unitLabel}
                </strong>
                （天花板 + 10cm）
              </div>
            )}

            <div className="field">
              <label>① 牆面施作方式</label>
              <QuickChips
                ariaLabel="牆面施作方式"
                options={[
                  {
                    label: '整面油漆',
                    value: 'paint_full' as WallFinishMode,
                    active: p.finishMode === 'paint_full',
                  },
                  {
                    label: '整面貼磚',
                    value: 'tile_full' as WallFinishMode,
                    active: p.finishMode === 'tile_full',
                  },
                  {
                    label: '半高貼磚＋上半油漆',
                    value: 'tile_and_paint' as WallFinishMode,
                    active: p.finishMode === 'tile_and_paint',
                  },
                ]}
                onSelect={(mode) =>
                  applyModeOrStructure(mode, mode === 'tile_full' ? 'rc' : p.wallStructure)
                }
              />
            </div>

            {p.finishMode === 'tile_and_paint' && (
              <div className="card" style={{ background: 'var(--surface-alt)', borderWidth: 1 }}>
                <LengthInput
                  label="貼磚高度（0 ~ 此高度貼磚，以上至天花板+10cm 油漆）"
                  meters={p.tileHeightM}
                  unit={unit}
                  onChangeMeters={(v) => update({ tileHeightM: v })}
                />
                <QuickChips
                  ariaLabel="貼磚高度快選"
                  options={[1.2, 1.5, 1.8, 2.1].map((m) => ({
                    label: `${Math.round(m * 100)}cm`,
                    value: m,
                    active: Math.abs(p.tileHeightM - m) < 0.001,
                  }))}
                  onSelect={(m) => update({ tileHeightM: m })}
                />
              </div>
            )}

            <div className="field">
              <label>② 牆面結構類型（可依上方各牆材質自動分流 RC／輕隔間）</label>
              <QuickChips
                ariaLabel="牆面結構類型"
                options={[
                  {
                    label: '依各牆設定（自動分流）',
                    value: 'auto' as WallStructureType,
                    active: p.wallStructure === 'auto',
                  },
                  {
                    label: '全 RC 結構牆面',
                    value: 'rc' as WallStructureType,
                    active: p.wallStructure === 'rc',
                  },
                  {
                    label: '全輕隔間結構牆面',
                    value: 'drywall' as WallStructureType,
                    active: p.wallStructure === 'drywall',
                  },
                ]}
                onSelect={(struct) => applyModeOrStructure(p.finishMode, struct)}
              />
              {p.wallStructure === 'auto' && (
                <div className="muted" style={{ fontSize: 13 }}>
                  目前選取：<strong>{autoRcCount} 面 RC 牆</strong>＋
                  <strong>{autoDrywallCount} 面輕隔間牆</strong>
                  （RC 牆算打底／粉光／防水／RC批土，輕隔間牆分開算 AB膠批土，油漆合計）
                </div>
              )}
            </div>

            <div
              className="card"
              style={{
                background: 'var(--surface-alt)',
                borderWidth: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <strong>③ 依施工順序勾選工序</strong>

              {showRcControls && (
                <>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={p.includePlaster}
                      onChange={(e) => update({ includePlaster: e.target.checked })}
                    />
                    <span>粉刷打底（預設 {p.plasterThicknessCm} cm）</span>
                  </label>
                  {p.includePlaster && (
                    <div style={{ paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {hasCeiling && (
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={p.plasterToFullHeight}
                            onChange={(e) => update({ plasterToFullHeight: e.target.checked })}
                          />
                          <span>粉刷打底算至樓板全高（未勾選則依天花板 + 10cm 計算）</span>
                        </label>
                      )}
                      <div className="grid-2">
                        <NumericInput
                          label="打底厚度"
                          value={p.plasterThicknessCm}
                          unitLabel="cm"
                          onChange={(v) => update({ plasterThicknessCm: v })}
                        />
                        <div className="field">
                          <label>砂漿模式</label>
                          <select
                            className="select"
                            value={p.plasterMortarMode}
                            onChange={(e) =>
                              update({ plasterMortarMode: e.target.value as MortarMode })
                            }
                          >
                            <option value="self_mix">自拌水泥＋沙子 ({p.plasterMixRatio})</option>
                            <option value="bagged">袋裝打底砂漿 (25kg)</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  )}

                  {hasPaint && (
                    <>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={p.includeSkimCoat}
                          onChange={(e) => update({ includeSkimCoat: e.target.checked })}
                        />
                        <span>粉光（油漆段，預設 {p.skimCoatThicknessCm} cm）</span>
                      </label>
                      {p.includeSkimCoat && (
                        <div className="grid-2" style={{ paddingLeft: 20 }}>
                          <NumericInput
                            label="粉光厚度"
                            value={p.skimCoatThicknessCm}
                            unitLabel="cm"
                            onChange={(v) => update({ skimCoatThicknessCm: v })}
                          />
                          <div className="field">
                            <label>粉光模式</label>
                            <select
                              className="select"
                              value={p.skimCoatMode}
                              onChange={(e) =>
                                update({ skimCoatMode: e.target.value as MortarMode })
                              }
                            >
                              <option value="self_mix">自拌 1:2 水泥＋細沙</option>
                              <option value="bagged">袋裝粉光砂漿 (25kg)</option>
                            </select>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}

              {showDrywallControls && hasPaint && (
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={p.includeAbGlue}
                    onChange={(e) => update({ includeAbGlue: e.target.checked })}
                  />
                  <span>AB膠批土 (20kg 桶・輕隔間專用，依批土面積算式與 RC 批土分開計算)</span>
                </label>
              )}

              {showRcControls && (
                <>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={p.includeWaterproof}
                      onChange={(e) => update({ includeWaterproof: e.target.checked })}
                    />
                    <span>防水（選配：浴廁 180cm／天花板高度／指定高度）</span>
                  </label>
                  {p.includeWaterproof && (
                    <div style={{ paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <QuickChips
                        ariaLabel="牆面防水高度"
                        options={[
                          {
                            label: '180cm（浴廁標準）',
                            value: '180cm' as WallWaterproofHeightMode,
                            active: p.waterproofHeightMode === '180cm',
                          },
                          {
                            label: '天花板高度',
                            value: 'ceiling' as WallWaterproofHeightMode,
                            active: p.waterproofHeightMode === 'ceiling',
                          },
                          {
                            label: '樓板全高',
                            value: 'full' as WallWaterproofHeightMode,
                            active: p.waterproofHeightMode === 'full',
                          },
                          {
                            label: '指定高度',
                            value: 'custom' as WallWaterproofHeightMode,
                            active: p.waterproofHeightMode === 'custom',
                          },
                        ]}
                        onSelect={(mode) => update({ waterproofHeightMode: mode })}
                      />
                      {p.waterproofHeightMode === 'custom' && (
                        <LengthInput
                          label="指定防水高度"
                          meters={p.waterproofCustomHeightM}
                          unit={unit}
                          onChangeMeters={(v) => update({ waterproofCustomHeightM: v })}
                        />
                      )}
                      <div className="grid-2">
                        <div className="field">
                          <label>防水材種類</label>
                          <select
                            className="select"
                            value={p.waterproofMaterial}
                            onChange={(e) =>
                              update({
                                waterproofMaterial: e.target.value as WaterproofMaterialKind,
                              })
                            }
                          >
                            <option value="elastic_cement">彈性水泥 (20kg)</option>
                            <option value="pu">PU 防水材 (20kg)</option>
                          </select>
                        </div>
                        <NumericInput
                          label="塗刷道數"
                          value={p.waterproofCoats}
                          unitLabel="道"
                          onChange={(v) => update({ waterproofCoats: Math.max(1, Math.round(v)) })}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              {hasPaint && (
                <>
                  {showRcControls && (
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={p.includePutty}
                        onChange={(e) => update({ includePutty: e.target.checked })}
                      />
                      <span>RC 批土 (20kg 桶)</span>
                    </label>
                  )}
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={p.includePaint}
                      onChange={(e) => update({ includePaint: e.target.checked })}
                    />
                    <span>油漆（{p.paintCoats} 道）</span>
                  </label>
                  {p.includePaint && (
                    <div style={{ paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="grid-2">
                        <div className="field">
                          <label>油漆種類</label>
                          <select
                            className="select"
                            value={p.paintType}
                            onChange={(e) => {
                              const nextType = e.target.value as PaintCategory;
                              const base1Gal =
                                nextType === 'latex'
                                  ? globalPresets.paint.latex1GalCoverage
                                  : nextType === 'exterior_waterproof'
                                    ? globalPresets.paint.exterior1GalCoverage
                                    : globalPresets.paint.cement1GalCoverage;
                              update({
                                paintType: nextType,
                                paintCoverageSqmPerBucket:
                                  base1Gal * (p.paintBucketSize === '5gal' ? 5 : 1),
                              });
                            }}
                          >
                            <option value="cement">水泥漆</option>
                            <option value="latex">乳膠漆</option>
                            <option value="exterior_waterproof">外牆防水彈性漆</option>
                          </select>
                        </div>
                        <div className="field">
                          <label>色號／顏色</label>
                          <input
                            className="input"
                            type="text"
                            value={p.paintColorName}
                            onChange={(e) => update({ paintColorName: e.target.value })}
                          />
                        </div>
                      </div>
                      <div className="grid-2">
                        <NumericInput
                          label="塗刷道數"
                          value={p.paintCoats}
                          unitLabel="道"
                          onChange={(v) => update({ paintCoats: Math.max(1, Math.round(v)) })}
                        />
                        <div className="field">
                          <label>桶裝容量</label>
                          <select
                            className="select"
                            value={p.paintBucketSize}
                            onChange={(e) => {
                              const nextSize = e.target.value as PaintBucketSize;
                              const base1Gal =
                                p.paintType === 'latex'
                                  ? globalPresets.paint.latex1GalCoverage
                                  : p.paintType === 'exterior_waterproof'
                                    ? globalPresets.paint.exterior1GalCoverage
                                    : globalPresets.paint.cement1GalCoverage;
                              update({
                                paintBucketSize: nextSize,
                                paintCoverageSqmPerBucket: base1Gal * (nextSize === '5gal' ? 5 : 1),
                                primerCoverageSqmPerBucket:
                                  globalPresets.paint.primer1GalCoverage *
                                  (nextSize === '5gal' ? 5 : 1),
                              });
                            }}
                          >
                            <option value="1gal">1 加侖桶</option>
                            <option value="5gal">5 加侖大桶</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {hasTile && (
                <>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={p.includeTile}
                      onChange={(e) => update({ includeTile: e.target.checked })}
                    />
                    <span>牆面貼磚（壁磚＋益膠泥＋填縫劑）</span>
                  </label>
                  {p.includeTile && (
                    <div
                      className="card"
                      style={{ background: 'var(--surface)', borderWidth: 1 }}
                    >
                      <TileSpecFields
                        heading="壁磚規格"
                        spec={p.tileSpec}
                        globalPresets={globalPresets}
                        onChange={(patch) => update({ tileSpec: { ...p.tileSpec, ...patch } })}
                      />
                      <div className="grid-2">
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={p.includeAdhesive}
                            onChange={(e) => update({ includeAdhesive: e.target.checked })}
                          />
                          <span>含益膠泥 (25kg)</span>
                        </label>
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={p.includeGrout}
                            onChange={(e) => update({ includeGrout: e.target.checked })}
                          />
                          <span>含填縫劑 (2kg)</span>
                        </label>
                      </div>
                      <MetalTrimFields
                        room={room}
                        unit={unit}
                        selectedWallIds={p.selectedWallIds}
                        tileTopHeightM={
                          p.finishMode === 'tile_and_paint'
                            ? (() => {
                                const cap = getEffectiveFinishHeightM(room.ceilingHeightM);
                                return cap === 'full' ? p.tileHeightM : Math.min(p.tileHeightM, cap);
                              })()
                            : getEffectiveFinishHeightM(room.ceilingHeightM)
                        }
                        includeMetalTrim={Boolean(p.includeMetalTrim)}
                        includeDoors={p.metalTrimIncludeDoors ?? true}
                        includeWindows={p.metalTrimIncludeWindows ?? true}
                        includeColumns={p.metalTrimIncludeColumns ?? true}
                        extraLengthM={p.metalTrimExtraLengthM ?? 0}
                        wasteRate={p.metalTrimWasteRate ?? 0.05}
                        onChange={(patch) => update(patch)}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        );
      }

      case 'floor_tile_system': {
        const p = params;
        const update = (patch: Partial<FloorTileSystemParams>) => onChange({ ...p, ...patch });

        const switchBedMethod = (method: FloorBedMethod) => {
          update({
            bedMethod: method,
            bedThicknessCm: method === 'soft' ? 5.0 : 3.0,
            includeAdhesive: method === 'hard',
          });
        };

        return (
          <>
            <FloorSelector
              room={room}
              selectedFloorIds={p.selectedFloorIds}
              onChange={(ids) => update({ selectedFloorIds: ids })}
            />

            <div className="field">
              <label>① 地坪貼磚工法</label>
              <QuickChips
                ariaLabel="地坪貼磚工法"
                options={[
                  {
                    label: '硬底貼磚（打硬底 3cm＋益膠泥貼磚）',
                    value: 'hard' as FloorBedMethod,
                    active: p.bedMethod === 'hard',
                  },
                  {
                    label: '軟底貼磚（打軟底 5cm＋直接貼磚）',
                    value: 'soft' as FloorBedMethod,
                    active: p.bedMethod === 'soft',
                  },
                ]}
                onSelect={switchBedMethod}
              />
            </div>

            <div
              className="card"
              style={{
                background: 'var(--surface-alt)',
                borderWidth: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <strong>② 依施工順序勾選工序</strong>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeWaterproof}
                  onChange={(e) => update({ includeWaterproof: e.target.checked })}
                />
                <span>防水（選配：彈性水泥或 PU 防水，含牆面翻邊高度 +30cm）</span>
              </label>
              {p.includeWaterproof && (
                <div style={{ paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="grid-2">
                    <div className="field">
                      <label>防水材種類</label>
                      <select
                        className="select"
                        value={p.waterproofMaterial}
                        onChange={(e) =>
                          update({ waterproofMaterial: e.target.value as WaterproofMaterialKind })
                        }
                      >
                        <option value="elastic_cement">彈性水泥 (20kg)</option>
                        <option value="pu">PU 防水材 (20kg)</option>
                      </select>
                    </div>
                    <NumericInput
                      label="塗刷道數"
                      value={p.waterproofCoats}
                      unitLabel="道"
                      onChange={(v) => update({ waterproofCoats: Math.max(1, Math.round(v)) })}
                    />
                  </div>
                  <LengthInput
                    label="牆面翻邊高度（預設 30cm）"
                    meters={p.waterproofRiseHeightM}
                    unit={unit}
                    onChangeMeters={(v) => update({ waterproofRiseHeightM: v })}
                  />
                  <QuickChips
                    ariaLabel="地坪防水翻邊高度"
                    options={[0, 0.3, 0.5, 1.8].map((m) => ({
                      label: m === 0 ? '不翻邊' : m === 0.3 ? '30cm（標準）' : `${Math.round(m * 100)}cm`,
                      value: m,
                      active: Math.abs(p.waterproofRiseHeightM - m) < 0.001,
                    }))}
                    onSelect={(m) => update({ waterproofRiseHeightM: m })}
                  />
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={p.includeCornerTape}
                      onChange={(e) => update({ includeCornerTape: e.target.checked })}
                    />
                    <span>選配：牆地角加強帶（50 m/捲，牆底總長 +5% 不扣門）</span>
                  </label>
                </div>
              )}

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeBed}
                  onChange={(e) => update({ includeBed: e.target.checked })}
                />
                <span>
                  {p.bedMethod === 'soft' ? '粉刷打軟底' : '粉刷打硬底'}（{p.bedThicknessCm} cm）
                </span>
              </label>
              {p.includeBed && (
                <div className="grid-2" style={{ paddingLeft: 20 }}>
                  <NumericInput
                    label="打底厚度"
                    value={p.bedThicknessCm}
                    unitLabel="cm"
                    onChange={(v) => update({ bedThicknessCm: v })}
                  />
                  <div className="field">
                    <label>砂漿模式</label>
                    <select
                      className="select"
                      value={p.bedMortarMode}
                      onChange={(e) => update({ bedMortarMode: e.target.value as MortarMode })}
                    >
                      <option value="self_mix">自拌水泥＋沙子 ({p.bedMixRatio})</option>
                      <option value="bagged">袋裝打底砂漿 (25kg)</option>
                    </select>
                  </div>
                </div>
              )}

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={p.includeTile}
                  onChange={(e) => update({ includeTile: e.target.checked })}
                />
                <span>地坪貼磚</span>
              </label>
              {p.includeTile && (
                <div className="card" style={{ background: 'var(--surface)', borderWidth: 1 }}>
                  <TileSpecFields
                    heading="地磚規格"
                    spec={p.tileSpec}
                    globalPresets={globalPresets}
                    onChange={(patch) => update({ tileSpec: { ...p.tileSpec, ...patch } })}
                  />
                  <div className="grid-2">
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={p.includeAdhesive}
                        onChange={(e) => update({ includeAdhesive: e.target.checked })}
                      />
                      <span>含益膠泥 (25kg)</span>
                    </label>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={p.includeGrout}
                        onChange={(e) => update({ includeGrout: e.target.checked })}
                      />
                      <span>含填縫劑 (2kg)</span>
                    </label>
                  </div>
                </div>
              )}
            </div>
          </>
        );
      }

      case 'window_waterproof': {
        const p = params;
        const update = (patch: Partial<WindowWaterproofParams>) => onChange({ ...p, ...patch });
        const frameGeom = computeOpeningFrameWaterproofGeometry(room.openings, unit);
        return (
          <>
            <div className="alert-info" style={{ fontSize: 13 }}>
              {frameGeom.openingCount > 0 ? (
                <>
                  🪟 已帶入上方 <strong>{formatNumber(frameGeom.openingCount, 0)} 樘</strong>
                  勾選窗框防水的窗戶／開孔：
                  <br />
                  ・崁縫長度（4邊總長）：<strong>{formatNumber(frameGeom.totalPerimeterM, 2)} m</strong>
                  <br />
                  ・崁縫防水面積（4邊總長×30cm）：<strong>{formatNumber(frameGeom.netAreaSqm, 2)} m²</strong>
                </>
              ) : (
                '請先在上方「牆面洞口扣減」展開窗戶並勾選「需施作窗框四周防水」，此處即會自動計算崁縫長度與防水材料。'
              )}
            </div>

            <div className="grid-2">
              <div className="field">
                <label>防水材種類</label>
                <select
                  className="select"
                  value={p.waterproofMaterial}
                  onChange={(e) =>
                    update({ waterproofMaterial: e.target.value as WaterproofMaterialKind })
                  }
                >
                  <option value="elastic_cement">彈性水泥 (20kg)</option>
                  <option value="pu">PU 防水材 (20kg)</option>
                </select>
              </div>
              <NumericInput
                label="塗刷道數"
                value={p.coats}
                unitLabel="道"
                onChange={(v) => update({ coats: Math.max(1, Math.round(v)) })}
              />
            </div>

            <div className="grid-2">
              <NumericInput
                label="每桶單道塗佈"
                value={p.coverageSqmPerBucketPerCoat}
                unitLabel="m²/桶"
                onChange={(v) => update({ coverageSqmPerBucketPerCoat: v })}
              />
              <NumericInput
                label="防水材損耗率"
                value={Number((p.wasteRate * 100).toFixed(1))}
                unitLabel="%"
                onChange={(v) => update({ wasteRate: Math.max(0, v / 100) })}
              />
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={p.includeCornerTape}
                onChange={(e) => update({ includeCornerTape: e.target.checked })}
              />
              <span>選配：牆地角加強帶（50 m/捲，牆底總長 +5% 不扣門）</span>
            </label>
          </>
        );
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {renderForm()}
      {onResetToGlobalPresets && (
        <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onResetToGlobalPresets}
          >
            套用目前全域預設
          </button>
        </div>
      )}
    </div>
  );
}
