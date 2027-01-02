import { DEFAULT_GLOBAL_PRESETS } from '../presets';
import {
  computeBeamGeometry,
  computeFloorGeometry,
  computeWallGeometry,
  formatNumber,
  safeNonNegative,
  safePositive,
  toPing,
} from '../geometry';
import type {
  MaterialLine,
  PlasterParams,
  Room,
  Unit,
  WorkItem,
  WorkItemCalcResult,
} from '../types';
import { roundByStrategy } from './rounding';

export function calculatePlaster(
  room: Room,
  item: WorkItem & { params: PlasterParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const includeWall = p.surfaceTarget === 'wall' || p.surfaceTarget === 'both';
  const includeFloor = p.surfaceTarget === 'floor' || p.surfaceTarget === 'both';
  const isBoth = p.surfaceTarget === 'both';

  const wallGeom = includeWall
    ? computeWallGeometry(room.walls, room.openings, p.selectedWallIds, unit, room.columns)
    : null;
  const floorGeom = includeFloor
    ? computeFloorGeometry(room.floors, p.selectedFloorIds, unit, room.columns)
    : null;
  const beamGeom = includeWall
    ? computeBeamGeometry(room.beams, room.ceilingHeightM, unit)
    : null;
  const beamAreaSqm = beamGeom?.netAreaSqm ?? 0;

  const wallMultiplier = includeWall && p.doubleSided ? 2 : 1;
  const wallCalcAreaSqm = (wallGeom?.netAreaSqm ?? 0) * wallMultiplier + beamAreaSqm;
  const floorCalcAreaSqm = floorGeom?.netAreaSqm ?? 0;
  const calcAreaSqm = wallCalcAreaSqm + floorCalcAreaSqm;
  const calcPing = toPing(calcAreaSqm);

  const primaryThicknessCm = safePositive(p.thicknessCm);
  const floorThicknessCm = isBoth
    ? safePositive(p.floorThicknessCm ?? DEFAULT_GLOBAL_PRESETS.plaster.floorThicknessCm)
    : primaryThicknessCm;
  const wasteRate = safeNonNegative(p.wasteRate);
  const warnings: string[] = [];

  if (wallGeom?.deductionExceedsGross) {
    warnings.push('洞口扣減面積大於牆面總面積，淨面積已歸零，請確認尺寸。');
  }
  if ((wallGeom?.unassignedOpeningsWarningCount ?? 0) > 0) {
    warnings.push(
      `有 ${wallGeom?.unassignedOpeningsWarningCount} 筆洞口未指定所屬牆面，未計入局部牆面扣減。`,
    );
  }
  if (isBoth) {
    if (primaryThicknessCm <= 0 && floorThicknessCm <= 0) {
      warnings.push('牆面與地坪粉刷厚度必須大於 0 cm。');
    }
  } else if (primaryThicknessCm <= 0) {
    warnings.push('粉刷厚度必須大於 0 cm。');
  }

  // Area * thickness(cm) sum used for both volumetric self-mix and bagged mortar weight
  const areaCmProduct = isBoth
    ? wallCalcAreaSqm * primaryThicknessCm + floorCalcAreaSqm * floorThicknessCm
    : calcAreaSqm * primaryThicknessCm;

  const volumeM3 = (areaCmProduct / 100) * (1 + wasteRate);
  const materials: MaterialLine[] = [];

  if (p.mortarMode === 'bagged') {
    const kgPerSqmPerCm = safePositive(p.bagKgPerSqmPerCm);
    const bagWeightKg = safePositive(p.bagWeightKg);
    if (bagWeightKg <= 0) {
      warnings.push('袋裝砂漿每包重量必須大於 0 kg。');
    }
    const rawBags =
      bagWeightKg > 0 ? (areaCmProduct * kgPerSqmPerCm * (1 + wasteRate)) / bagWeightKg : 0;
    const specLabel = `${formatNumber(bagWeightKg || 25, 0)}kg/包`;
    const areaThickNote = isBoth
      ? `(牆面 ${formatNumber(wallCalcAreaSqm, 2)}×${formatNumber(primaryThicknessCm, 1)} + 地坪 ${formatNumber(floorCalcAreaSqm, 2)}×${formatNumber(floorThicknessCm, 1)})`
      : `${formatNumber(calcAreaSqm, 2)} m² × ${formatNumber(primaryThicknessCm, 1)}cm`;
    materials.push({
      aggregationKey: `水泥砂漿|袋裝打底砂漿 (${formatNumber(bagWeightKg || 25, 0)}kg)|${specLabel}|包`,
      category: '水泥砂漿',
      name: `袋裝打底砂漿 (${formatNumber(bagWeightKg || 25, 0)}kg)`,
      spec: specLabel,
      rawQty: rawBags,
      displayQty: roundByStrategy(rawBags, 'ceil_int'),
      unit: '包',
      rounding: 'ceil_int',
      formulaNote: `${areaThickNote} × ${formatNumber(kgPerSqmPerCm, 1)}kg ÷ ${formatNumber(bagWeightKg || 25, 0)}kg × (1 + ${formatNumber(wasteRate * 100, 1)}%)`,
    });
  } else {
    const ratio = DEFAULT_GLOBAL_PRESETS.plaster.mixRatios[p.mixRatio];
    const rawCement = volumeM3 * ratio.cementBags;
    const rawSand = volumeM3 * ratio.sandM3;
    const approxSandBags = roundByStrategy(
      rawSand * DEFAULT_GLOBAL_PRESETS.plaster.sandBagsPerM3,
      'ceil_int',
    );
    materials.push(
      {
        aggregationKey: '水泥砂漿|水泥 (50kg)|50kg/包|包',
        category: '水泥砂漿',
        name: '水泥 (50kg)',
        spec: '50kg/包',
        rawQty: rawCement,
        displayQty: roundByStrategy(rawCement, 'ceil_int'),
        unit: '包',
        rounding: 'ceil_int',
        formulaNote: `砂漿體積 ${formatNumber(volumeM3, 3)} m³ (${p.mixRatio}) × ${ratio.cementBags} 包/m³`,
      },
      {
        aggregationKey: '水泥砂漿|沙子|散裝|m³',
        category: '水泥砂漿',
        name: '沙子',
        spec: '散裝',
        rawQty: rawSand,
        displayQty: roundByStrategy(rawSand, 'ceil_0_1'),
        unit: 'm³',
        rounding: 'ceil_0_1',
        formulaNote: `砂漿體積 ${formatNumber(volumeM3, 3)} m³ × ${ratio.sandM3}（約 ${approxSandBags} 袋）`,
      },
    );
  }

  let title: string;
  let formulaText: string;

  const beamExpr = beamAreaSqm > 0 && beamGeom?.formulaText ? ` ＋ ${beamGeom.formulaText}` : '';

  if (isBoth && wallGeom && floorGeom) {
    const doubleExpr = p.doubleSided ? ` × 2(雙面) = ${formatNumber(wallCalcAreaSqm, 2)} m²` : '';
    title =
      item.label?.trim() ||
      `牆面＋地坪打底（牆面${formatNumber(primaryThicknessCm, 1)}/地坪${formatNumber(floorThicknessCm, 1)}cm）`;
    formulaText = `${wallGeom.formulaText}${doubleExpr}${beamExpr} ＋ ${floorGeom.formulaText}；牆面厚 ${formatNumber(primaryThicknessCm, 1)}cm、地坪厚 ${formatNumber(floorThicknessCm, 1)}cm、損耗 ${formatNumber(wasteRate * 100, 1)}% → ${formatNumber(volumeM3, 3)} m³`;
  } else {
    const isWall = p.surfaceTarget === 'wall';
    const sideTag = isWall ? (p.doubleSided ? '雙面牆面' : '牆面') : '地坪';
    const doubleExpr = isWall && p.doubleSided ? ` × 2(雙面) = ${formatNumber(calcAreaSqm, 2)} m²` : '';
    const geomExpr = (isWall ? wallGeom : floorGeom)?.formulaText ?? '';
    title = item.label?.trim() || `${sideTag}打底（${formatNumber(primaryThicknessCm, 1)}cm）`;
    formulaText = `${geomExpr}${doubleExpr}${isWall ? beamExpr : ''}；厚 ${formatNumber(primaryThicknessCm, 1)}cm、損耗 ${formatNumber(wasteRate * 100, 1)}% → ${formatNumber(volumeM3, 3)} m³`;
  }

  return {
    workItemId: item.id,
    type: 'plaster',
    title,
    grossAreaSqm: (wallGeom?.grossAreaSqm ?? 0) * wallMultiplier + (floorGeom?.grossAreaSqm ?? 0),
    deductionAreaSqm: (wallGeom?.deductionAreaSqm ?? 0) * wallMultiplier,
    netAreaSqm: calcAreaSqm,
    netPing: calcPing,
    volumeM3,
    formulaText,
    materials,
    deductionExceedsGross: Boolean(wallGeom?.deductionExceedsGross),
    unassignedOpeningsWarningCount: wallGeom?.unassignedOpeningsWarningCount ?? 0,
    warnings,
  };
}
