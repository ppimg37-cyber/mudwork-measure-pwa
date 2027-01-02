import {
  computeOpeningFrameWaterproofGeometry,
  computeWallTotalLengthFormula,
  computeWallTotalLengthM,
  formatNumber,
  safeNonNegative,
  safePositive,
  toPing,
} from '../geometry';
import { WATERPROOF_MATERIAL_NAMES } from '../presets';
import type {
  MaterialLine,
  Room,
  Unit,
  WindowWaterproofParams,
  WorkItem,
  WorkItemCalcResult,
} from '../types';
import { roundByStrategy } from './rounding';

export function calculateWindowWaterproof(
  room: Room,
  item: WorkItem & { params: WindowWaterproofParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const warnings: string[] = [];

  const frameGeom = computeOpeningFrameWaterproofGeometry(room.openings, unit);
  if (frameGeom.openingCount === 0) {
    warnings.push('尚未在上方「牆面洞口扣減」勾選任何需施作窗框防水的窗戶／開孔。');
  }

  const coats = Math.max(1, Math.round(safePositive(p.coats) || 2));
  const wasteRate = safeNonNegative(p.wasteRate);
  const coverage = safePositive(p.coverageSqmPerBucketPerCoat);
  const matName = WATERPROOF_MATERIAL_NAMES[p.waterproofMaterial];
  const rawBuckets = coverage > 0 ? (frameGeom.netAreaSqm * coats * (1 + wasteRate)) / coverage : 0;

  const materials: MaterialLine[] = [
    {
      aggregationKey: '窗框防水|窗框崁縫長度|4邊總長|m',
      category: '窗框防水',
      name: '窗框崁縫長度（4邊總長）',
      spec: '4邊總長',
      rawQty: frameGeom.totalPerimeterM,
      displayQty: roundByStrategy(frameGeom.totalPerimeterM, 'ceil_0_1'),
      unit: 'm',
      rounding: 'ceil_0_1',
      formulaNote: frameGeom.perimeterFormulaText
        ? `共 ${frameGeom.openingCount} 樘：${frameGeom.perimeterFormulaText}`
        : `共 ${frameGeom.openingCount} 樘窗／開孔，4邊總長合計 ${formatNumber(frameGeom.totalPerimeterM, 2)} m`,
    },
    {
      aggregationKey: `防水材|${matName}|桶`,
      category: '防水材',
      name: matName,
      spec: `單道參考 ${formatNumber(coverage, 1)} m²/桶`,
      rawQty: rawBuckets,
      displayQty: roundByStrategy(rawBuckets, 'ceil_int'),
      unit: '桶',
      rounding: 'ceil_int',
      areaSqm: frameGeom.netAreaSqm,
      formulaNote: `崁縫防水 ${formatNumber(frameGeom.netAreaSqm, 2)} m²（4邊總長×塗寬）× ${coats} 道 × (1 + ${formatNumber(wasteRate * 100, 1)}%) ÷ ${formatNumber(coverage, 1)} m²/桶`,
    },
  ];

  if (p.includeCornerTape) {
    const wallBaseTotalM = computeWallTotalLengthM(room.walls, p.selectedWallIds, room.columns);
    const wallBaseFormula = computeWallTotalLengthFormula(
      room.walls,
      p.selectedWallIds,
      unit,
      room.columns,
    );
    const tapeRollM = safePositive(p.tapeRollM) || 50;
    const tapeWaste = safeNonNegative(p.tapeWasteRate);
    const tapeNeedM = wallBaseTotalM * (1 + tapeWaste);
    const rawRolls = tapeNeedM / tapeRollM;
    materials.push({
      aggregationKey: `防水補強|牆地角加強帶|${formatNumber(tapeRollM, 0)}m/捲|捲`,
      category: '防水補強',
      name: '牆地角加強帶',
      spec: `${formatNumber(tapeRollM, 0)} m/捲`,
      rawQty: rawRolls,
      displayQty: roundByStrategy(rawRolls, 'ceil_int'),
      unit: '捲',
      rounding: 'ceil_int',
      formulaNote: `牆底總長 ${wallBaseFormula} × (1 + ${formatNumber(tapeWaste * 100, 1)}%) = ${formatNumber(tapeNeedM, 2)} m（不扣門）÷ ${formatNumber(tapeRollM, 0)} m/捲`,
    });
  }

  const wpShort = p.waterproofMaterial === 'pu' ? 'PU防水' : '彈性水泥';
  const tapeTag = p.includeCornerTape ? '＋加強帶' : '';
  const autoTitle = `窗框防水（崁縫 ${formatNumber(frameGeom.totalPerimeterM, 2)}m・${wpShort}×${coats}道${tapeTag}）`;
  const formulaText =
    frameGeom.openingCount > 0
      ? `崁縫總長：${frameGeom.perimeterFormulaText}；${frameGeom.formulaText} × ${coats} 道 = ${formatNumber(frameGeom.netAreaSqm * coats, 2)} m²`
      : '尚未勾選需防水窗戶（請於上方牆面洞口扣減勾選）';

  return {
    workItemId: item.id,
    type: 'window_waterproof',
    title: item.label?.trim() || autoTitle,
    grossAreaSqm: frameGeom.netAreaSqm,
    deductionAreaSqm: 0,
    netAreaSqm: frameGeom.netAreaSqm,
    netPing: toPing(frameGeom.netAreaSqm),
    formulaText,
    materials,
    deductionExceedsGross: false,
    unassignedOpeningsWarningCount: 0,
    warnings,
  };
}
