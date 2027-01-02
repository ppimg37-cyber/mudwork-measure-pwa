import { DEFAULT_OPENING_WATERPROOF_BAND_M, PING_PER_SQM } from './presets';
import type {
  BeamSurface,
  BeamType,
  ColumnSurface,
  ColumnType,
  FloorSurface,
  Opening,
  Unit,
  WallSurface,
} from './types';

export const COLUMN_TYPE_LABELS: Record<ColumnType, string> = {
  corner: '角柱（四邊角）',
  edge: '邊柱（靠牆凸出）',
};

export function computeSingleColumnFloorDeductSqm(col: ColumnSurface): number {
  const w = safePositive(col.widthM);
  const d = safePositive(col.depthM);
  const c = safePositive(col.count);
  if (w === 0 || d === 0 || c === 0) return 0;
  return w * d * c;
}

export function computeSingleColumnExtraPerimeterM(col: ColumnSurface): number {
  if (col.type !== 'edge') return 0;
  const d = safePositive(col.depthM);
  const c = safePositive(col.count);
  if (d === 0 || c === 0) return 0;
  return 2 * d * c;
}

export function computeSingleColumnExtraWallSqm(
  col: ColumnSurface,
  fromHeightM = 0,
  toHeightM: number | 'full' = 'full',
): number {
  if (col.type !== 'edge') return 0;
  const d = safePositive(col.depthM);
  const h = safePositive(col.heightM);
  const c = safePositive(col.count);
  if (d === 0 || h === 0 || c === 0) return 0;
  const bottom = safeNonNegative(fromHeightM);
  const top = toHeightM === 'full' ? h : Math.min(h, safePositive(toHeightM));
  const effH = Math.max(0, top - bottom);
  if (effH <= 0) return 0;
  return 2 * d * effH * c;
}

export const BEAM_TYPE_LABELS: Record<BeamType, string> = {
  long_edge: '長邊樑',
  long_middle: '長中間樑',
  short_edge: '短邊樑',
  short_middle: '短中間樑',
};

export interface BeamGeometryResult {
  beamCount: number;
  /** Total exposed beam area if no wood ceiling */
  rawAreaSqm: number;
  /** Effective area counted in plaster/paint (0 when wood ceilingHeightM is set) */
  netAreaSqm: number;
  netPing: number;
  excludedByCeiling: boolean;
  formulaText: string;
}

export function isEdgeBeam(type: BeamType): boolean {
  return type === 'long_edge' || type === 'short_edge';
}

/**
 * Computes exposed plastering/painting area of a single beam entry when no wood ceiling exists:
 * - Edge beam (邊樑): 1 soffit + 1 inner side = L * (W + D) * count
 * - Middle beam (中間樑): 1 soffit + 2 sides = L * (W + 2 * D) * count
 */
export function computeSingleBeamSqm(beam: BeamSurface): number {
  const l = safePositive(beam.lengthM);
  const w = safePositive(beam.widthM);
  const d = safePositive(beam.dropHeightM);
  const c = safePositive(beam.count);
  if (l === 0 || c === 0 || (w === 0 && d === 0)) return 0;
  const exposedProfile = isEdgeBeam(beam.type) ? w + d : w + 2 * d;
  return l * exposedProfile * c;
}

export function computeBeamGeometry(
  beams: BeamSurface[] | undefined,
  ceilingHeightM: number | undefined,
  unit: Unit,
): BeamGeometryResult {
  const list = beams ?? [];
  const excludedByCeiling =
    ceilingHeightM !== undefined && Number.isFinite(ceilingHeightM) && ceilingHeightM > 0;
  const unitLabel = unit === 'cm' ? 'cm' : 'm';

  let beamCount = 0;
  let rawAreaSqm = 0;
  const parts: string[] = [];

  for (const b of list) {
    const area = computeSingleBeamSqm(b);
    const c = safePositive(b.count);
    if (area <= 0 || c <= 0) continue;
    beamCount += c;
    rawAreaSqm += area;
    const countLabel = c > 1 ? `×${formatNumber(c, 0)}` : '';
    const sideExpr = isEdgeBeam(b.type)
      ? `寬${formatLength(b.widthM, unit)}+深${formatLength(b.dropHeightM, unit)}`
      : `寬${formatLength(b.widthM, unit)}+2×深${formatLength(b.dropHeightM, unit)}`;
    parts.push(`${b.name || BEAM_TYPE_LABELS[b.type]}(${formatLength(b.lengthM, unit)}×(${sideExpr})${countLabel})`);
  }

  const netAreaSqm = excludedByCeiling ? 0 : rawAreaSqm;
  const netPing = toPing(netAreaSqm);
  const formulaText =
    !excludedByCeiling && parts.length > 0
      ? `樑面粉刷[${unitLabel}](${parts.join(' + ')}) = ${formatNumber(netAreaSqm, 2)} m² (${formatNumber(netPing, 2)} 坪)`
      : '';

  return {
    beamCount,
    rawAreaSqm,
    netAreaSqm,
    netPing,
    excludedByCeiling,
    formulaText,
  };
}

export interface SurfaceGeometryResult {
  grossAreaSqm: number;
  deductionAreaSqm: number;
  netAreaSqm: number;
  netPing: number;
  formulaText: string;
  deductionExceedsGross: boolean;
  unassignedOpeningsWarningCount: number;
}

export interface WaterproofWallGeometryResult extends SurfaceGeometryResult {
  selectedWallTotalLengthM: number;
}

export interface OpeningFrameWaterproofGeometryResult {
  openingCount: number;
  /** Total 4-edge perimeter length of all selected openings in meters (崁縫長度) */
  totalPerimeterM: number;
  /** Detailed perimeter formula text (e.g. 衛浴窗 2×(60+90)×3 = 9 m) */
  perimeterFormulaText: string;
  netAreaSqm: number;
  netPing: number;
  formulaText: string;
}

/**
 * Returns the effective finish height cap for wall tile/paint/plaster:
 * when ceilingHeightM > 0, returns ceilingHeightM + 0.1m (ceiling + 10cm);
 * otherwise returns 'full' (slab height).
 */
export function getEffectiveFinishHeightM(ceilingHeightM?: number): number | 'full' {
  if (ceilingHeightM !== undefined && Number.isFinite(ceilingHeightM) && ceilingHeightM > 0) {
    return ceilingHeightM + 0.1;
  }
  return 'full';
}

export function computeWallTotalLengthM(
  walls: WallSurface[],
  selectedWallIds: string[] | 'all',
  columns?: ColumnSurface[],
): number {
  const { selected } = selectWalls(walls, selectedWallIds);
  const wallSum = selected.reduce((sum, w) => sum + safePositive(w.lengthM), 0);
  if (selected.length === 0 || !columns || columns.length === 0) return wallSum;
  const colExtra = columns.reduce((sum, col) => sum + computeSingleColumnExtraPerimeterM(col), 0);
  return wallSum + colExtra;
}

export function computeWallTotalLengthFormula(
  walls: WallSurface[],
  selectedWallIds: string[] | 'all',
  unit: Unit,
  columns?: ColumnSurface[],
): string {
  const { selected } = selectWalls(walls, selectedWallIds);
  const unitLabel = unit === 'cm' ? 'cm' : 'm';
  let totalM = selected.reduce((sum, w) => sum + safePositive(w.lengthM), 0);
  const parts = selected
    .map((w) => safePositive(w.lengthM))
    .filter((l) => l > 0)
    .map((l) => formatLength(l, unit));

  if (selected.length > 0 && columns && columns.length > 0) {
    for (const col of columns) {
      const extraM = computeSingleColumnExtraPerimeterM(col);
      if (extraM <= 0) continue;
      totalM += extraM;
      const c = safePositive(col.count);
      const countLabel = c > 1 ? `×${formatNumber(c, 0)}` : '';
      const label = col.name?.trim() || '邊柱';
      parts.push(`${label}側面(2×${formatLength(col.depthM, unit)}${countLabel})`);
    }
  }

  if (parts.length === 0) return '0 m';
  return `[${unitLabel}](${parts.join(' + ')}) = ${formatNumber(totalM, 2)} m`;
}

export function safePositive(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n;
}

export function safeNonNegative(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

export function toPing(sqm: number): number {
  return safePositive(sqm) * PING_PER_SQM;
}

export function formatNumber(n: number, maxDecimals = 2): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Number(n.toFixed(maxDecimals));
  return String(rounded);
}

export function formatLength(meters: number, unit: Unit): string {
  const m = safeNonNegative(meters);
  if (unit === 'cm') {
    return formatNumber(m * 100, 1);
  }
  return formatNumber(m, 2);
}

function selectWalls(
  walls: WallSurface[],
  selectedWallIds: string[] | 'all',
): { selected: WallSurface[]; isPartial: boolean } {
  if (selectedWallIds === 'all') {
    return { selected: walls, isPartial: false };
  }
  const idSet = new Set(selectedWallIds);
  const selected = walls.filter((w) => idSet.has(w.id));
  const isPartial = selected.length < walls.length;
  return { selected, isPartial };
}

function selectFloors(
  floors: FloorSurface[],
  selectedFloorIds: string[] | 'all',
): FloorSurface[] {
  if (selectedFloorIds === 'all') return floors;
  const idSet = new Set(selectedFloorIds);
  return floors.filter((f) => idSet.has(f.id));
}

export function computeWallGeometry(
  walls: WallSurface[],
  openings: Opening[],
  selectedWallIds: string[] | 'all',
  unit: Unit,
  columns?: ColumnSurface[],
): SurfaceGeometryResult {
  const { selected, isPartial } = selectWalls(walls, selectedWallIds);
  const selectedIdSet = new Set(selected.map((w) => w.id));

  let grossAreaSqm = 0;
  const wallParts: string[] = [];
  for (const w of selected) {
    const l = safePositive(w.lengthM);
    const h = safePositive(w.heightM);
    grossAreaSqm += l * h;
    wallParts.push(`${formatLength(l, unit)}×${formatLength(h, unit)}`);
  }

  if (selected.length > 0 && columns && columns.length > 0) {
    for (const col of columns) {
      const extraSqm = computeSingleColumnExtraWallSqm(col, 0, 'full');
      if (extraSqm <= 0) continue;
      grossAreaSqm += extraSqm;
      const c = safePositive(col.count);
      const countLabel = c > 1 ? `×${formatNumber(c, 0)}` : '';
      const label = col.name?.trim() || '邊柱';
      wallParts.push(
        `${label}側面(2×${formatLength(col.depthM, unit)}×${formatLength(col.heightM, unit)}${countLabel})`,
      );
    }
  }

  let deductionAreaSqm = 0;
  let unassignedOpeningsWarningCount = 0;
  const dedParts: string[] = [];

  for (const o of openings) {
    const w = safePositive(o.widthM);
    const h = safePositive(o.heightM);
    const count = safePositive(o.count);
    if (w === 0 || h === 0 || count === 0) continue;

    if (o.wallId === 'all_walls') {
      if (isPartial) {
        unassignedOpeningsWarningCount += 1;
        continue;
      }
      deductionAreaSqm += w * h * count;
      const countLabel = count > 1 ? `×${formatNumber(count, 0)}` : '';
      dedParts.push(`${o.name}(${formatLength(w, unit)}×${formatLength(h, unit)}${countLabel})`);
    } else if (selectedIdSet.has(o.wallId)) {
      const boundWall = selected.find((wall) => wall.id === o.wallId);
      const effWallH = boundWall ? safePositive(boundWall.heightM) : h;
      const sill = safeNonNegative(o.sillHeightM);
      const overlapH = Math.max(0, Math.min(sill + h, effWallH) - sill);
      if (overlapH <= 0) continue;
      deductionAreaSqm += w * overlapH * count;
      const countLabel = count > 1 ? `×${formatNumber(count, 0)}` : '';
      dedParts.push(
        `${o.name}(${formatLength(w, unit)}×${formatLength(overlapH, unit)}${countLabel})`,
      );
    }
  }

  const deductionExceedsGross = deductionAreaSqm > grossAreaSqm + 1e-9;
  const netAreaSqm = Math.max(0, grossAreaSqm - deductionAreaSqm);
  const netPing = toPing(netAreaSqm);
  const unitLabel = unit === 'cm' ? 'cm' : 'm';

  const wallExpr =
    wallParts.length > 0 ? `牆面[${unitLabel}](${wallParts.join(' + ')})` : '牆面(無)';
  const dedExpr = dedParts.length > 0 ? ` - 扣${dedParts.join(' - 扣')}` : '';
  const formulaText = `${wallExpr}${dedExpr} = ${formatNumber(netAreaSqm, 2)} m² (${formatNumber(netPing, 2)} 坪)`;

  return {
    grossAreaSqm,
    deductionAreaSqm,
    netAreaSqm,
    netPing,
    formulaText,
    deductionExceedsGross,
    unassignedOpeningsWarningCount,
  };
}

export function computeFloorGeometry(
  floors: FloorSurface[],
  selectedFloorIds: string[] | 'all',
  unit: Unit,
  columns?: ColumnSurface[],
): SurfaceGeometryResult {
  const selected = selectFloors(floors, selectedFloorIds);
  let grossAreaSqm = 0;
  const parts: string[] = [];

  for (const f of selected) {
    const l = safePositive(f.lengthM);
    const w = safePositive(f.widthM);
    grossAreaSqm += l * w;
    parts.push(`${formatLength(l, unit)}×${formatLength(w, unit)}`);
  }

  let deductionAreaSqm = 0;
  const dedParts: string[] = [];
  if (selected.length > 0 && columns && columns.length > 0) {
    for (const col of columns) {
      const ded = computeSingleColumnFloorDeductSqm(col);
      if (ded <= 0) continue;
      deductionAreaSqm += ded;
      const c = safePositive(col.count);
      const countLabel = c > 1 ? `×${formatNumber(c, 0)}` : '';
      const label = col.name?.trim() || (col.type === 'corner' ? '角柱' : '邊柱');
      dedParts.push(
        `${label}(${formatLength(col.widthM, unit)}×${formatLength(col.depthM, unit)}${countLabel})`,
      );
    }
  }

  const deductionExceedsGross = deductionAreaSqm > grossAreaSqm + 1e-9;
  const netAreaSqm = Math.max(0, grossAreaSqm - deductionAreaSqm);
  const netPing = toPing(netAreaSqm);
  const unitLabel = unit === 'cm' ? 'cm' : 'm';
  const expr = parts.length > 0 ? `地坪[${unitLabel}](${parts.join(' + ')})` : '地坪(無)';
  const dedExpr = dedParts.length > 0 ? ` - 扣${dedParts.join(' - 扣')}` : '';
  const formulaText = `${expr}${dedExpr} = ${formatNumber(netAreaSqm, 2)} m² (${formatNumber(netPing, 2)} 坪)`;

  return {
    grossAreaSqm,
    deductionAreaSqm,
    netAreaSqm,
    netPing,
    formulaText,
    deductionExceedsGross,
    unassignedOpeningsWarningCount: 0,
  };
}

export function computeWaterproofWallRiseGeometry(
  walls: WallSurface[],
  openings: Opening[],
  selectedWallIds: string[] | 'all',
  riseHeightM: number | 'full',
  unit: Unit,
  columns?: ColumnSurface[],
): WaterproofWallGeometryResult {
  const { selected, isPartial } = selectWalls(walls, selectedWallIds);
  const selectedIdSet = new Set(selected.map((w) => w.id));
  const fixedRise = riseHeightM === 'full' ? null : safePositive(riseHeightM);

  let grossAreaSqm = 0;
  let selectedWallTotalLengthM = 0;
  const wallParts: string[] = [];
  const wallEffHeightMap = new Map<string, number>();

  for (const w of selected) {
    const l = safePositive(w.lengthM);
    const h = safePositive(w.heightM);
    const effH = fixedRise === null ? h : Math.min(h, fixedRise);
    wallEffHeightMap.set(w.id, effH);
    selectedWallTotalLengthM += l;
    grossAreaSqm += l * effH;
    wallParts.push(`${formatLength(l, unit)}×${formatLength(effH, unit)}`);
  }

  if (selected.length > 0 && columns && columns.length > 0) {
    for (const col of columns) {
      if (col.type !== 'edge') continue;
      const d = safePositive(col.depthM);
      const h = safePositive(col.heightM);
      const c = safePositive(col.count);
      if (d === 0 || h === 0 || c === 0) continue;
      const effH = fixedRise === null ? h : Math.min(h, fixedRise);
      if (effH <= 0) continue;
      selectedWallTotalLengthM += 2 * d * c;
      grossAreaSqm += 2 * d * effH * c;
      const countLabel = c > 1 ? `×${formatNumber(c, 0)}` : '';
      const label = col.name?.trim() || '邊柱';
      wallParts.push(
        `${label}側面(2×${formatLength(d, unit)}×${formatLength(effH, unit)}${countLabel})`,
      );
    }
  }

  let deductionAreaSqm = 0;
  let unassignedOpeningsWarningCount = 0;
  const dedParts: string[] = [];

  for (const o of openings) {
    const w = safePositive(o.widthM);
    const h = safePositive(o.heightM);
    const count = safePositive(o.count);
    const sill = safeNonNegative(o.sillHeightM);
    if (w === 0 || h === 0 || count === 0) continue;

    if (o.wallId === 'all_walls') {
      if (isPartial) {
        unassignedOpeningsWarningCount += 1;
        continue;
      }
      const overlapH =
        fixedRise === null ? h : Math.max(0, Math.min(sill + h, fixedRise) - sill);
      if (overlapH <= 0) continue;
      deductionAreaSqm += w * overlapH * count;
      const countLabel = count > 1 ? `×${formatNumber(count, 0)}` : '';
      dedParts.push(
        `${o.name}(${formatLength(w, unit)}×${formatLength(overlapH, unit)}${countLabel})`,
      );
    } else if (selectedIdSet.has(o.wallId)) {
      const effH = wallEffHeightMap.get(o.wallId) ?? 0;
      const overlapH = Math.max(0, Math.min(sill + h, effH) - sill);
      if (overlapH <= 0) continue;
      deductionAreaSqm += w * overlapH * count;
      const countLabel = count > 1 ? `×${formatNumber(count, 0)}` : '';
      dedParts.push(
        `${o.name}(${formatLength(w, unit)}×${formatLength(overlapH, unit)}${countLabel})`,
      );
    }
  }

  const deductionExceedsGross = deductionAreaSqm > grossAreaSqm + 1e-9;
  const netAreaSqm = Math.max(0, grossAreaSqm - deductionAreaSqm);
  const netPing = toPing(netAreaSqm);
  const unitLabel = unit === 'cm' ? 'cm' : 'm';
  const riseLabel =
    fixedRise === null ? '全高' : `翻高${formatLength(fixedRise, unit)}${unitLabel}`;
  const wallExpr =
    wallParts.length > 0 ? `牆面${riseLabel}(${wallParts.join(' + ')})` : '牆面(無)';
  const dedExpr = dedParts.length > 0 ? ` - 扣${dedParts.join(' - 扣')}` : '';
  const formulaText = `${wallExpr}${dedExpr} = ${formatNumber(netAreaSqm, 2)} m² (${formatNumber(netPing, 2)} 坪)`;

  return {
    grossAreaSqm,
    deductionAreaSqm,
    netAreaSqm,
    netPing,
    formulaText,
    deductionExceedsGross,
    unassignedOpeningsWarningCount,
    selectedWallTotalLengthM,
  };
}

/**
 * Computes wall net area within a vertical height band [fromHeightM, toHeightM]
 * (e.g. lower wall tile 0..1.8m, upper wall paint 1.8m..full) with exact opening overlap.
 */
export function computeWallBandGeometry(
  walls: WallSurface[],
  openings: Opening[],
  selectedWallIds: string[] | 'all',
  fromHeightM: number,
  toHeightM: number | 'full',
  unit: Unit,
  columns?: ColumnSurface[],
): SurfaceGeometryResult {
  const bandBottom = safeNonNegative(fromHeightM);
  const fixedTop = toHeightM === 'full' ? null : safePositive(toHeightM);

  if (bandBottom === 0 && fixedTop === null) {
    return computeWallGeometry(walls, openings, selectedWallIds, unit, columns);
  }

  const { selected, isPartial } = selectWalls(walls, selectedWallIds);
  const selectedIdSet = new Set(selected.map((w) => w.id));

  let grossAreaSqm = 0;
  let maxBandTop = 0;
  const wallParts: string[] = [];
  const wallBandMap = new Map<string, { bottom: number; top: number }>();

  for (const w of selected) {
    const l = safePositive(w.lengthM);
    const h = safePositive(w.heightM);
    const top = fixedTop === null ? h : Math.min(h, fixedTop);
    const effH = Math.max(0, top - bandBottom);
    wallBandMap.set(w.id, { bottom: bandBottom, top });
    if (top > maxBandTop) maxBandTop = top;
    grossAreaSqm += l * effH;
    wallParts.push(`${formatLength(l, unit)}×${formatLength(effH, unit)}`);
  }

  if (selected.length > 0 && columns && columns.length > 0) {
    for (const col of columns) {
      if (col.type !== 'edge') continue;
      const d = safePositive(col.depthM);
      const h = safePositive(col.heightM);
      const c = safePositive(col.count);
      if (d === 0 || h === 0 || c === 0) continue;
      const top = fixedTop === null ? h : Math.min(h, fixedTop);
      const effH = Math.max(0, top - bandBottom);
      if (effH <= 0) continue;
      if (top > maxBandTop) maxBandTop = top;
      grossAreaSqm += 2 * d * effH * c;
      const countLabel = c > 1 ? `×${formatNumber(c, 0)}` : '';
      const label = col.name?.trim() || '邊柱';
      wallParts.push(
        `${label}側面(2×${formatLength(d, unit)}×${formatLength(effH, unit)}${countLabel})`,
      );
    }
  }

  let deductionAreaSqm = 0;
  let unassignedOpeningsWarningCount = 0;
  const dedParts: string[] = [];

  for (const o of openings) {
    const w = safePositive(o.widthM);
    const h = safePositive(o.heightM);
    const count = safePositive(o.count);
    const sill = safeNonNegative(o.sillHeightM);
    if (w === 0 || h === 0 || count === 0) continue;

    if (o.wallId === 'all_walls') {
      if (isPartial) {
        unassignedOpeningsWarningCount += 1;
        continue;
      }
      const effectiveTop = fixedTop === null ? maxBandTop : fixedTop;
      const overlapH = Math.max(0, Math.min(sill + h, effectiveTop) - Math.max(sill, bandBottom));
      if (overlapH <= 0) continue;
      deductionAreaSqm += w * overlapH * count;
      const countLabel = count > 1 ? `×${formatNumber(count, 0)}` : '';
      dedParts.push(
        `${o.name}(${formatLength(w, unit)}×${formatLength(overlapH, unit)}${countLabel})`,
      );
    } else if (selectedIdSet.has(o.wallId)) {
      const band = wallBandMap.get(o.wallId);
      if (!band) continue;
      const overlapH = Math.max(0, Math.min(sill + h, band.top) - Math.max(sill, band.bottom));
      if (overlapH <= 0) continue;
      deductionAreaSqm += w * overlapH * count;
      const countLabel = count > 1 ? `×${formatNumber(count, 0)}` : '';
      dedParts.push(
        `${o.name}(${formatLength(w, unit)}×${formatLength(overlapH, unit)}${countLabel})`,
      );
    }
  }

  const deductionExceedsGross = deductionAreaSqm > grossAreaSqm + 1e-9;
  const netAreaSqm = Math.max(0, grossAreaSqm - deductionAreaSqm);
  const netPing = toPing(netAreaSqm);
  const unitLabel = unit === 'cm' ? 'cm' : 'm';

  let bandLabel: string;
  if (bandBottom === 0 && fixedTop !== null) {
    bandLabel = `貼高${formatLength(fixedTop, unit)}${unitLabel}`;
  } else if (bandBottom > 0 && fixedTop === null) {
    bandLabel = `${formatLength(bandBottom, unit)}${unitLabel}以上`;
  } else {
    bandLabel = `${formatLength(bandBottom, unit)}~${formatLength(fixedTop ?? 0, unit)}${unitLabel}`;
  }

  const wallExpr =
    wallParts.length > 0 ? `牆面${bandLabel}(${wallParts.join(' + ')})` : '牆面(無)';
  const dedExpr = dedParts.length > 0 ? ` - 扣${dedParts.join(' - 扣')}` : '';
  const formulaText = `${wallExpr}${dedExpr} = ${formatNumber(netAreaSqm, 2)} m² (${formatNumber(netPing, 2)} 坪)`;

  return {
    grossAreaSqm,
    deductionAreaSqm,
    netAreaSqm,
    netPing,
    formulaText,
    deductionExceedsGross,
    unassignedOpeningsWarningCount,
  };
}

/**
 * Computes total 4-edge perimeter length (崁縫長度) of an opening type: 2 * (W + H) * count.
 */
export function computeSingleOpeningPerimeterM(
  widthM: number,
  heightM: number,
  count = 1,
): number {
  const w = safePositive(widthM);
  const h = safePositive(heightM);
  const c = safePositive(count);
  if (w === 0 || h === 0 || c === 0) return 0;
  return 2 * (w + h) * c;
}

/**
 * Computes perimeter waterproofing band area around all 4 edges of a single opening type:
 * 4-edge total length × bandWidth = 2 * (W + H) * B * count.
 */
export function computeSingleOpeningFrameWaterproofSqm(
  widthM: number,
  heightM: number,
  bandWidthM: number,
  count = 1,
): number {
  const perim = computeSingleOpeningPerimeterM(widthM, heightM, count);
  const b = safePositive(bandWidthM);
  if (perim === 0 || b === 0) return 0;
  return perim * b;
}

/**
 * Computes total exterior/opposite-side perimeter waterproofing area & caulking length
 * for all openings marked with `waterproofFrame: true`.
 */
export function computeOpeningFrameWaterproofGeometry(
  openings: Opening[],
  unit: Unit,
): OpeningFrameWaterproofGeometryResult {
  let openingCount = 0;
  let totalPerimeterM = 0;
  let netAreaSqm = 0;
  const parts: string[] = [];
  const perimParts: string[] = [];
  const unitLabel = unit === 'cm' ? 'cm' : 'm';

  for (const o of openings) {
    if (!o.waterproofFrame) continue;
    const w = safePositive(o.widthM);
    const h = safePositive(o.heightM);
    const count = safePositive(o.count);
    const bandM = safePositive(o.waterproofBandWidthM ?? DEFAULT_OPENING_WATERPROOF_BAND_M);
    if (w === 0 || h === 0 || count === 0 || bandM === 0) continue;

    const perim = computeSingleOpeningPerimeterM(w, h, count);
    const area = computeSingleOpeningFrameWaterproofSqm(w, h, bandM, count);
    totalPerimeterM += perim;
    netAreaSqm += area;
    openingCount += count;
    const countLabel = count > 1 ? `×${formatNumber(count, 0)}` : '';
    perimParts.push(
      `${o.name} 2×(${formatLength(w, unit)}+${formatLength(h, unit)})${countLabel}`,
    );
    parts.push(
      `${o.name}(周長${formatNumber(perim, 2)}m × 寬${formatLength(bandM, unit)}${unitLabel}${countLabel})`,
    );
  }

  const netPing = toPing(netAreaSqm);
  const perimeterFormulaText =
    perimParts.length > 0
      ? `[${unitLabel}](${perimParts.join(' + ')}) = ${formatNumber(totalPerimeterM, 2)} m`
      : '';
  const formulaText =
    parts.length > 0
      ? `窗框四周防水(${parts.join(' + ')}) = ${formatNumber(netAreaSqm, 2)} m² (${formatNumber(netPing, 2)} 坪)`
      : '';

  return {
    openingCount,
    totalPerimeterM,
    perimeterFormulaText,
    netAreaSqm,
    netPing,
    formulaText,
  };
}

export interface WallTileMetalTrimOptions {
  includeDoors: boolean;
  includeWindows: boolean;
  includeColumns: boolean;
  extraLengthM?: number;
}

export interface WallTileMetalTrimGeometryResult {
  doorLengthM: number;
  windowLengthM: number;
  columnLengthM: number;
  extraLengthM: number;
  totalLengthM: number;
  formulaText: string;
}

/**
 * Computes total metal edge trim (金屬收邊條) length in meters for wall tiling:
 * - Door frames: 3 edges (2 jambs + top header within tile height)
 * - Window frames: 4 edges (top + bottom + 2 jambs within tile height)
 * - Column sharp corners (陽角): corner column = 1 edge, edge column = 2 edges (capped by tile height)
 * - Optional extra manual length (e.g. half-wall top edge or niche)
 */
export function computeWallTileMetalTrimGeometry(
  walls: WallSurface[],
  openings: Opening[],
  columns: ColumnSurface[] | undefined,
  selectedWallIds: string[] | 'all',
  tileTopHeightM: number | 'full',
  options: WallTileMetalTrimOptions,
  unit: Unit,
): WallTileMetalTrimGeometryResult {
  const { selected, isPartial } = selectWalls(walls, selectedWallIds);
  const selectedIdSet = new Set(selected.map((w) => w.id));
  const fixedTop = tileTopHeightM === 'full' ? null : safePositive(tileTopHeightM);
  const maxWallH = selected.reduce((m, w) => Math.max(m, safePositive(w.heightM)), 0);
  const unitLabel = unit === 'cm' ? 'cm' : 'm';

  let doorLengthM = 0;
  let windowLengthM = 0;
  let columnLengthM = 0;
  const parts: string[] = [];

  for (const o of openings) {
    const isDoor = o.type === 'door';
    const isWindow = o.type === 'window';
    if (isDoor && !options.includeDoors) continue;
    if (isWindow && !options.includeWindows) continue;
    if (!isDoor && !isWindow) continue;

    if (o.wallId === 'all_walls') {
      if (isPartial) continue;
    } else if (!selectedIdSet.has(o.wallId)) {
      continue;
    }

    const w = safePositive(o.widthM);
    const h = safePositive(o.heightM);
    const c = safePositive(o.count);
    const sill = safeNonNegative(o.sillHeightM);
    if (w === 0 || h === 0 || c === 0) continue;

    const boundWall = o.wallId === 'all_walls' ? undefined : selected.find((x) => x.id === o.wallId);
    const refWallH = boundWall ? safePositive(boundWall.heightM) : maxWallH;
    const effTop =
      fixedTop === null ? (refWallH > 0 ? refWallH : sill + h) : refWallH > 0 ? Math.min(refWallH, fixedTop) : fixedTop;

    const overlapH = Math.max(0, Math.min(sill + h, effTop) - sill);
    if (overlapH <= 0) continue;

    const countLabel = c > 1 ? `×${formatNumber(c, 0)}` : '';
    const hasTop = sill + h <= effTop + 1e-6;

    if (isDoor) {
      const perUnit = 2 * overlapH + (hasTop ? w : 0);
      const len = perUnit * c;
      doorLengthM += len;
      if (hasTop) {
        parts.push(
          `${o.name}(${formatLength(w, unit)}+2×${formatLength(overlapH, unit)}${countLabel})`,
        );
      } else {
        parts.push(`${o.name}立邊(2×${formatLength(overlapH, unit)}${countLabel})`);
      }
    } else if (isWindow) {
      const hasBottom = sill < effTop - 1e-6;
      const horizCount = (hasTop ? 1 : 0) + (hasBottom ? 1 : 0);
      const perUnit = horizCount * w + 2 * overlapH;
      const len = perUnit * c;
      windowLengthM += len;
      if (horizCount === 2) {
        parts.push(
          `${o.name}(2×(${formatLength(w, unit)}+${formatLength(overlapH, unit)})${countLabel})`,
        );
      } else if (horizCount === 1) {
        parts.push(
          `${o.name}(${formatLength(w, unit)}+2×${formatLength(overlapH, unit)}${countLabel})`,
        );
      } else {
        parts.push(`${o.name}立邊(2×${formatLength(overlapH, unit)}${countLabel})`);
      }
    }
  }

  if (options.includeColumns && selected.length > 0 && columns && columns.length > 0) {
    for (const col of columns) {
      const h = safePositive(col.heightM) || maxWallH;
      const c = safePositive(col.count);
      if (h === 0 || c === 0) continue;
      const effH = fixedTop === null ? h : Math.min(h, fixedTop);
      if (effH <= 0) continue;
      const cornersPerCol = col.type === 'edge' ? 2 : 1;
      const len = cornersPerCol * effH * c;
      columnLengthM += len;
      const countLabel = c > 1 ? `×${formatNumber(c, 0)}` : '';
      const label = col.name?.trim() || (col.type === 'edge' ? '邊柱' : '角柱');
      const expr =
        cornersPerCol === 2
          ? `2×${formatLength(effH, unit)}${countLabel}`
          : `${formatLength(effH, unit)}${countLabel}`;
      parts.push(`${label}${cornersPerCol}角(${expr})`);
    }
  }

  const extraLengthM = safeNonNegative(options.extraLengthM ?? 0);
  if (extraLengthM > 0) {
    parts.push(`其他收邊(${formatLength(extraLengthM, unit)})`);
  }

  const totalLengthM = doorLengthM + windowLengthM + columnLengthM + extraLengthM;
  const formulaText =
    parts.length > 0
      ? `金屬收邊條[${unitLabel}](${parts.join(' + ')}) = ${formatNumber(totalLengthM, 2)} m`
      : '金屬收邊條 0 m';

  return {
    doorLengthM,
    windowLengthM,
    columnLengthM,
    extraLengthM,
    totalLengthM,
    formulaText,
  };
}
