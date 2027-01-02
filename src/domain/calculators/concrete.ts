import { DEFAULT_GLOBAL_PRESETS } from '../presets';
import {
  computeFloorGeometry,
  formatNumber,
  safeNonNegative,
  safePositive,
} from '../geometry';
import type {
  ConcreteParams,
  MaterialLine,
  Room,
  Unit,
  WorkItem,
  WorkItemCalcResult,
} from '../types';
import { roundByStrategy } from './rounding';

export function calculateConcrete(
  room: Room,
  item: WorkItem & { params: ConcreteParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const geom = computeFloorGeometry(room.floors, p.selectedFloorIds, unit, room.columns);
  const wasteRate = safeNonNegative(p.wasteRate);
  const warnings: string[] = [];

  const avgThicknessCm =
    p.thicknessMode === 'slope'
      ? (safePositive(p.minThicknessCm) + safePositive(p.maxThicknessCm)) / 2
      : safePositive(p.thicknessCm);

  if (avgThicknessCm <= 0) {
    warnings.push('地坪墊高／澆置厚度必須大於 0 cm。');
  }

  const volumeM3 = geom.netAreaSqm * (avgThicknessCm / 100) * (1 + wasteRate);
  const materials: MaterialLine[] = [];

  if (p.materialMode === 'ready_mix') {
    const rounding = p.readyMixStepM3 === 0.1 ? 'ceil_0_1' : 'ceil_0_5';
    const orderVol = roundByStrategy(volumeM3, rounding);
    materials.push({
      aggregationKey: '混凝土|預拌混凝土|預拌車叫料|m³',
      category: '混凝土',
      name: '預拌混凝土',
      spec: '預拌車叫料',
      rawQty: volumeM3,
      displayQty: orderVol,
      unit: 'm³',
      rounding,
      formulaNote: `${formatNumber(geom.netAreaSqm, 2)} m² × ${formatNumber(avgThicknessCm, 2)}cm × (1 + ${formatNumber(wasteRate * 100, 1)}%)（單車參考 6~8 m³）`,
    });
  } else if (p.materialMode === 'self_mix_1_3') {
    const ratio = DEFAULT_GLOBAL_PRESETS.plaster.mixRatios['1:3'];
    const rawCement = volumeM3 * ratio.cementBags;
    const rawSand = volumeM3 * ratio.sandM3;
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
        formulaNote: `墊高體積 ${formatNumber(volumeM3, 3)} m³ (1:3) × ${ratio.cementBags} 包/m³`,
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
        formulaNote: `墊高體積 ${formatNumber(volumeM3, 3)} m³ (1:3) × ${ratio.sandM3}`,
      },
    );
  } else {
    const mix = DEFAULT_GLOBAL_PRESETS.concrete.mix124;
    const rawCement = volumeM3 * mix.cementBags;
    const rawSand = volumeM3 * mix.sandM3;
    const rawGravel = volumeM3 * mix.gravelM3;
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
        formulaNote: `混凝土 ${formatNumber(volumeM3, 3)} m³ (1:2:4) × ${mix.cementBags} 包/m³`,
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
        formulaNote: `混凝土 ${formatNumber(volumeM3, 3)} m³ (1:2:4) × ${mix.sandM3}`,
      },
      {
        aggregationKey: '混凝土|碎石|散裝|m³',
        category: '混凝土',
        name: '碎石',
        spec: '散裝',
        rawQty: rawGravel,
        displayQty: roundByStrategy(rawGravel, 'ceil_0_1'),
        unit: 'm³',
        rounding: 'ceil_0_1',
        formulaNote: `混凝土 ${formatNumber(volumeM3, 3)} m³ (1:2:4) × ${mix.gravelM3}`,
      },
    );
  }

  const thickExpr =
    p.thicknessMode === 'slope'
      ? `找坡 (${formatNumber(safePositive(p.minThicknessCm), 1)}~${formatNumber(safePositive(p.maxThicknessCm), 1)}cm，均厚 ${formatNumber(avgThicknessCm, 2)}cm)`
      : `厚 ${formatNumber(avgThicknessCm, 1)}cm`;

  return {
    workItemId: item.id,
    type: 'concrete',
    title: item.label?.trim() || `地坪墊高／澆置（${formatNumber(avgThicknessCm, 1)}cm）`,
    grossAreaSqm: geom.grossAreaSqm,
    deductionAreaSqm: 0,
    netAreaSqm: geom.netAreaSqm,
    netPing: geom.netPing,
    volumeM3,
    formulaText: `${geom.formulaText}；${thickExpr}、損耗 ${formatNumber(wasteRate * 100, 1)}% → ${formatNumber(volumeM3, 3)} m³`,
    materials,
    deductionExceedsGross: false,
    unassignedOpeningsWarningCount: 0,
    warnings,
  };
}
