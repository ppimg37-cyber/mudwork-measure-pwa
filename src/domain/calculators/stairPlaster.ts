import { computeWallGeometry, formatNumber, safeNonNegative, safePositive, toPing } from '../geometry';
import { DEFAULT_GLOBAL_PRESETS } from '../presets';
import { computeStairGeometry } from '../stairGeometry';
import type {
  MaterialLine,
  Room,
  StairPlasterParams,
  Unit,
  WorkItem,
  WorkItemCalcResult,
} from '../types';
import { roundByStrategy } from './rounding';

export function calculateStairPlaster(
  room: Room,
  item: WorkItem & { params: StairPlasterParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const stairGeom = computeStairGeometry(room.stair, unit);
  const wallGeom = p.includeStairwellWalls
    ? computeWallGeometry(room.walls, room.openings, p.selectedWallIds, unit)
    : null;

  const warnings: string[] = [];
  if (!room.stair) {
    warnings.push('此空間尚未設定樓梯尺寸，請先在上方展開「樓梯尺寸」填寫。');
  }
  if (wallGeom?.deductionExceedsGross) {
    warnings.push('樓梯間牆面洞口扣減大於牆面積，牆面淨面積已歸零。');
  }
  if ((wallGeom?.unassignedOpeningsWarningCount ?? 0) > 0) {
    warnings.push(
      `有 ${wallGeom?.unassignedOpeningsWarningCount} 筆洞口未指定所屬牆面，未計入局部牆面扣減。`,
    );
  }

  const parts: string[] = [];
  let totalArea = 0;

  if (p.includeTreadRiser && stairGeom.frontStepAreaSqm > 0) {
    totalArea += stairGeom.frontStepAreaSqm;
    parts.push(`踏踢面 ${formatNumber(stairGeom.frontStepAreaSqm, 2)}`);
  }
  if (p.includeLandingTop && stairGeom.landingTopAreaSqm > 0) {
    totalArea += stairGeom.landingTopAreaSqm;
    parts.push(`轉台正面 ${formatNumber(stairGeom.landingTopAreaSqm, 2)}`);
  }
  if (p.includeSoffit && stairGeom.soffitSlopeAreaSqm > 0) {
    totalArea += stairGeom.soffitSlopeAreaSqm;
    parts.push(`梯底斜面 ${formatNumber(stairGeom.soffitSlopeAreaSqm, 2)}`);
  }
  if (p.includeLandingBottom && stairGeom.landingBottomAreaSqm > 0) {
    totalArea += stairGeom.landingBottomAreaSqm;
    parts.push(`轉台底面 ${formatNumber(stairGeom.landingBottomAreaSqm, 2)}`);
  }
  if (p.sideFaces > 0 && stairGeom.sideSingleAreaSqm > 0) {
    const sideArea = stairGeom.sideSingleAreaSqm * p.sideFaces;
    totalArea += sideArea;
    parts.push(`階梯側邊×${p.sideFaces} ${formatNumber(sideArea, 2)}`);
  }
  if (p.includeUnderWall && stairGeom.underWallAreaSqm > 0) {
    totalArea += stairGeom.underWallAreaSqm;
    parts.push(`梯下封牆 ${formatNumber(stairGeom.underWallAreaSqm, 2)}`);
  }
  if (wallGeom && wallGeom.netAreaSqm > 0) {
    totalArea += wallGeom.netAreaSqm;
    parts.push(`梯間牆面 ${formatNumber(wallGeom.netAreaSqm, 2)}`);
  }

  const thicknessCm = safePositive(p.thicknessCm);
  const wasteRate = safeNonNegative(p.wasteRate);
  if (thicknessCm <= 0) {
    warnings.push('粉刷厚度必須大於 0 cm。');
  }

  const volumeM3 = totalArea * (thicknessCm / 100) * (1 + wasteRate);
  const materials: MaterialLine[] = [];

  if (p.mortarMode === 'bagged') {
    const kgPerSqmPerCm = safePositive(p.bagKgPerSqmPerCm);
    const bagWeightKg = safePositive(p.bagWeightKg);
    const rawBags =
      bagWeightKg > 0 ? (totalArea * thicknessCm * kgPerSqmPerCm * (1 + wasteRate)) / bagWeightKg : 0;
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
      formulaNote: `${formatNumber(totalArea, 2)} m² × ${formatNumber(thicknessCm, 1)}cm × ${formatNumber(kgPerSqmPerCm, 1)}kg ÷ ${formatNumber(bagWeightKg || 25, 0)}kg × (1 + ${formatNumber(wasteRate * 100, 1)}%)`,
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
        formulaNote: `樓梯砂漿 ${formatNumber(volumeM3, 3)} m³ (${p.mixRatio}) × ${ratio.cementBags} 包/m³`,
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
        formulaNote: `樓梯砂漿 ${formatNumber(volumeM3, 3)} m³ × ${ratio.sandM3}（約 ${approxSandBags} 袋）`,
      },
    );
  }

  const netPing = toPing(totalArea);
  const partsExpr = parts.length > 0 ? parts.join(' + ') : '未勾選部位';
  const formulaText = `${stairGeom.formulaSummary}；${partsExpr} = ${formatNumber(totalArea, 2)} m² (${formatNumber(netPing, 2)} 坪)；厚 ${formatNumber(thicknessCm, 1)}cm、損耗 ${formatNumber(wasteRate * 100, 1)}% → ${formatNumber(volumeM3, 3)} m³`;

  return {
    workItemId: item.id,
    type: 'stair_plaster',
    title: item.label?.trim() || `樓梯粉刷打底（${formatNumber(thicknessCm, 1)}cm）`,
    grossAreaSqm: totalArea + (wallGeom?.deductionAreaSqm ?? 0),
    deductionAreaSqm: wallGeom?.deductionAreaSqm ?? 0,
    netAreaSqm: totalArea,
    netPing,
    volumeM3,
    formulaText,
    materials,
    deductionExceedsGross: Boolean(wallGeom?.deductionExceedsGross),
    unassignedOpeningsWarningCount: wallGeom?.unassignedOpeningsWarningCount ?? 0,
    warnings,
  };
}
