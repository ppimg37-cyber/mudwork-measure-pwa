import { DEFAULT_GLOBAL_PRESETS } from '../presets';
import {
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
  const isWall = p.surfaceTarget === 'wall';
  const geom = isWall
    ? computeWallGeometry(room.walls, room.openings, p.selectedWallIds, unit)
    : computeFloorGeometry(room.floors, p.selectedFloorIds, unit);

  const multiplier = isWall && p.doubleSided ? 2 : 1;
  const calcAreaSqm = geom.netAreaSqm * multiplier;
  const calcPing = toPing(calcAreaSqm);
  const thicknessCm = safePositive(p.thicknessCm);
  const wasteRate = safeNonNegative(p.wasteRate);
  const warnings: string[] = [];

  if (geom.deductionExceedsGross) {
    warnings.push('洞口扣減面積大於牆面總面積，淨面積已歸零，請確認尺寸。');
  }
  if (geom.unassignedOpeningsWarningCount > 0) {
    warnings.push(
      `有 ${geom.unassignedOpeningsWarningCount} 筆洞口未指定所屬牆面，未計入局部牆面扣減。`,
    );
  }
  if (thicknessCm <= 0) {
    warnings.push('粉刷厚度必須大於 0 cm。');
  }

  const volumeM3 = calcAreaSqm * (thicknessCm / 100) * (1 + wasteRate);
  const materials: MaterialLine[] = [];

  if (p.mortarMode === 'bagged') {
    const kgPerSqmPerCm = safePositive(p.bagKgPerSqmPerCm);
    const bagWeightKg = safePositive(p.bagWeightKg);
    if (bagWeightKg <= 0) {
      warnings.push('袋裝砂漿每包重量必須大於 0 kg。');
    }
    const rawBags =
      bagWeightKg > 0 ? (calcAreaSqm * thicknessCm * kgPerSqmPerCm * (1 + wasteRate)) / bagWeightKg : 0;
    const specLabel = `${formatNumber(bagWeightKg || 25, 0)}kg/包`;
    materials.push({
      aggregationKey: `水泥砂漿|袋裝打底砂漿 (${formatNumber(bagWeightKg || 25, 0)}kg)|${specLabel}|包`,
      category: '水泥砂漿',
      name: `袋裝打底砂漿 (${formatNumber(bagWeightKg || 25, 0)}kg)`,
      spec: specLabel,
      rawQty: rawBags,
      displayQty: roundByStrategy(rawBags, 'ceil_int'),
      unit: '包',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(calcAreaSqm, 2)} m² × ${formatNumber(thicknessCm, 1)}cm × ${formatNumber(kgPerSqmPerCm, 1)}kg ÷ ${formatNumber(bagWeightKg || 25, 0)}kg × (1 + ${formatNumber(wasteRate * 100, 1)}%)`,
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

  const sideTag = isWall ? (p.doubleSided ? '雙面牆' : '牆面') : '地坪';
  const doubleExpr = isWall && p.doubleSided ? ` × 2(雙面) = ${formatNumber(calcAreaSqm, 2)} m²` : '';

  return {
    workItemId: item.id,
    type: 'plaster',
    title: item.label?.trim() || `${sideTag}粉刷打底（${formatNumber(thicknessCm, 1)}cm）`,
    grossAreaSqm: geom.grossAreaSqm * multiplier,
    deductionAreaSqm: geom.deductionAreaSqm * multiplier,
    netAreaSqm: calcAreaSqm,
    netPing: calcPing,
    volumeM3,
    formulaText: `${geom.formulaText}${doubleExpr}；厚 ${formatNumber(thicknessCm, 1)}cm、損耗 ${formatNumber(wasteRate * 100, 1)}% → ${formatNumber(volumeM3, 3)} m³`,
    materials,
    deductionExceedsGross: geom.deductionExceedsGross,
    unassignedOpeningsWarningCount: geom.unassignedOpeningsWarningCount,
    warnings,
  };
}
