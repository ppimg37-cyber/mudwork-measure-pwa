import { DEFAULT_GLOBAL_PRESETS } from '../presets';
import { computeWallGeometry, formatNumber, safeNonNegative, safePositive } from '../geometry';
import type {
  BrickParams,
  MaterialLine,
  Room,
  Unit,
  WorkItem,
  WorkItemCalcResult,
} from '../types';
import { roundByStrategy } from './rounding';

const BRICK_TYPE_NAMES: Record<BrickParams['brickType'], { name: string; spec: string }> = {
  red_half: { name: '紅磚 (1/2B 半磚牆)', spec: '1/2B (12cm)' },
  red_full: { name: '紅磚 (1B 全磚牆)', spec: '1B (24cm)' },
  light_brick: { name: '白磚／輕質磚', spec: '60×20×10cm' },
  custom: { name: '自訂磚材', spec: '自訂規格' },
};

export function calculateBrick(
  room: Room,
  item: WorkItem & { params: BrickParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const geom = computeWallGeometry(room.walls, room.openings, p.selectedWallIds, unit);
  const wasteRate = safeNonNegative(p.wasteRate);
  const bricksPerSqm = safePositive(p.bricksPerSqm);
  const warnings: string[] = [];

  if (geom.deductionExceedsGross) {
    warnings.push('洞口扣減面積大於牆面總面積，淨面積已歸零，請確認尺寸。');
  }
  if (geom.unassignedOpeningsWarningCount > 0) {
    warnings.push(
      `有 ${geom.unassignedOpeningsWarningCount} 筆洞口未指定所屬牆面，未計入局部牆面扣減。`,
    );
  }
  if (bricksPerSqm <= 0) {
    warnings.push('每平方公尺磚塊數必須大於 0。');
  }

  const brickInfo = BRICK_TYPE_NAMES[p.brickType];
  const rawBricks = geom.netAreaSqm * bricksPerSqm * (1 + wasteRate);
  const materials: MaterialLine[] = [
    {
      aggregationKey: `磚材|${brickInfo.name}|${brickInfo.spec}|塊`,
      category: '磚材',
      name: brickInfo.name,
      spec: brickInfo.spec,
      rawQty: rawBricks,
      displayQty: roundByStrategy(rawBricks, 'ceil_int'),
      unit: '塊',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(geom.netAreaSqm, 2)} m² × ${formatNumber(bricksPerSqm, 2)} 塊/m² × (1 + ${formatNumber(wasteRate * 100, 1)}%)`,
    },
  ];

  let volumeM3: number | undefined;

  if (p.brickType === 'light_brick') {
    const adhPerSqm = safePositive(p.baggedMortarBagsPerSqm);
    const rawAdh = geom.netAreaSqm * adhPerSqm * (1 + wasteRate);
    materials.push({
      aggregationKey: '黏著材|白磚專用黏著劑 (25kg)|25kg/包|包',
      category: '黏著材',
      name: '白磚專用黏著劑 (25kg)',
      spec: '25kg/包',
      rawQty: rawAdh,
      displayQty: roundByStrategy(rawAdh, 'ceil_int'),
      unit: '包',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(geom.netAreaSqm, 2)} m² × ${formatNumber(adhPerSqm, 2)} 包/m² × (1 + ${formatNumber(wasteRate * 100, 1)}%)`,
    });
  } else if (p.mortarMode === 'bagged') {
    const bagsPerSqm = safePositive(p.baggedMortarBagsPerSqm);
    const rawBags = geom.netAreaSqm * bagsPerSqm * (1 + wasteRate);
    materials.push({
      aggregationKey: '水泥砂漿|袋裝砌磚砂漿 (25kg)|25kg/包|包',
      category: '水泥砂漿',
      name: '袋裝砌磚砂漿 (25kg)',
      spec: '25kg/包',
      rawQty: rawBags,
      displayQty: roundByStrategy(rawBags, 'ceil_int'),
      unit: '包',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(geom.netAreaSqm, 2)} m² × ${formatNumber(bagsPerSqm, 2)} 包/m² × (1 + ${formatNumber(wasteRate * 100, 1)}%)`,
    });
  } else {
    const mortarPerSqm = safePositive(p.mortarM3PerSqm);
    const mortarVol = geom.netAreaSqm * mortarPerSqm * (1 + wasteRate);
    volumeM3 = mortarVol;
    const ratio = DEFAULT_GLOBAL_PRESETS.plaster.mixRatios[p.mixRatio];
    const rawCement = mortarVol * ratio.cementBags;
    const rawSand = mortarVol * ratio.sandM3;
    const approxSandBags = roundByStrategy(rawSand * DEFAULT_GLOBAL_PRESETS.plaster.sandBagsPerM3, 'ceil_int');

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
        formulaNote: `砌築砂漿 ${formatNumber(mortarVol, 3)} m³ (${p.mixRatio}) × ${ratio.cementBags} 包/m³`,
      },
      {
        aggregationKey: '水泥砂漿|河砂|散裝|m³',
        category: '水泥砂漿',
        name: '河砂',
        spec: '散裝',
        rawQty: rawSand,
        displayQty: roundByStrategy(rawSand, 'ceil_0_1'),
        unit: 'm³',
        rounding: 'ceil_0_1',
        formulaNote: `砌築砂漿 ${formatNumber(mortarVol, 3)} m³ × ${ratio.sandM3}（約 ${approxSandBags} 袋）`,
      },
    );
  }

  return {
    workItemId: item.id,
    type: 'brick',
    title: item.label?.trim() || `砌磚（${brickInfo.spec}）`,
    grossAreaSqm: geom.grossAreaSqm,
    deductionAreaSqm: geom.deductionAreaSqm,
    netAreaSqm: geom.netAreaSqm,
    netPing: geom.netPing,
    volumeM3,
    formulaText: `${geom.formulaText}；損耗 ${formatNumber(wasteRate * 100, 1)}%`,
    materials,
    deductionExceedsGross: geom.deductionExceedsGross,
    unassignedOpeningsWarningCount: geom.unassignedOpeningsWarningCount,
    warnings,
  };
}
