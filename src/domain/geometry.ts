import { PING_PER_SQM } from './presets';
import type { FloorSurface, Opening, Unit, WallSurface } from './types';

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

  const netAreaSqm = grossAreaSqm;
  const netPing = toPing(netAreaSqm);
  const unitLabel = unit === 'cm' ? 'cm' : 'm';
  const expr = parts.length > 0 ? `地坪[${unitLabel}](${parts.join(' + ')})` : '地坪(無)';
  const formulaText = `${expr} = ${formatNumber(netAreaSqm, 2)} m² (${formatNumber(netPing, 2)} 坪)`;

  return {
    grossAreaSqm,
    deductionAreaSqm: 0,
    netAreaSqm,
    netPing,
    formulaText,
    deductionExceedsGross: false,
    unassignedOpeningsWarningCount: 0,
  };
}

export function computeWaterproofWallRiseGeometry(
  walls: WallSurface[],
  openings: Opening[],
  selectedWallIds: string[] | 'all',
  riseHeightM: number | 'full',
  unit: Unit,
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
