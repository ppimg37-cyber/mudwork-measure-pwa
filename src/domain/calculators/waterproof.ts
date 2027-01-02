import {
  computeFloorGeometry,
  computeOpeningFrameWaterproofGeometry,
  computeWaterproofWallRiseGeometry,
  formatLength,
  formatNumber,
  safeNonNegative,
  safePositive,
  toPing,
} from '../geometry';
import type {
  MaterialLine,
  Room,
  Unit,
  WaterproofParams,
  WorkItem,
  WorkItemCalcResult,
} from '../types';
import { roundByStrategy } from './rounding';

export function calculateWaterproof(
  room: Room,
  item: WorkItem & { params: WaterproofParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const warnings: string[] = [];

  const includeOpeningFrames = p.includeOpeningFrames ?? true;

  const floorGeom = p.includeFloor
    ? computeFloorGeometry(room.floors, p.selectedFloorIds, unit, room.columns)
    : null;
  const wallGeom = p.includeWall
    ? computeWaterproofWallRiseGeometry(
        room.walls,
        room.openings,
        p.selectedWallIds,
        p.riseHeightM,
        unit,
        room.columns,
      )
    : null;
  const frameGeom = includeOpeningFrames
    ? computeOpeningFrameWaterproofGeometry(room.openings, unit)
    : null;
  const hasFrameArea = (frameGeom?.netAreaSqm ?? 0) > 0;

  if (!p.includeFloor && !p.includeWall && !includeOpeningFrames) {
    warnings.push('地坪、牆面與窗框四周防水皆未勾選，面積為 0。');
  } else if (!p.includeFloor && !p.includeWall && includeOpeningFrames && !hasFrameArea) {
    warnings.push('尚未在上方「牆面洞口扣減」勾選任何需施作窗框四周防水的開孔，面積為 0。');
  }
  if (wallGeom?.deductionExceedsGross) {
    warnings.push('牆面防水翻起範圍內洞口扣減大於牆面積，牆面淨面積已歸零。');
  }
  if ((wallGeom?.unassignedOpeningsWarningCount ?? 0) > 0) {
    warnings.push(
      `有 ${wallGeom?.unassignedOpeningsWarningCount} 筆洞口未指定所屬牆面，未計入局部牆面扣減。`,
    );
  }

  const frameAreaSqm = frameGeom?.netAreaSqm ?? 0;
  const grossAreaSqm =
    (floorGeom?.grossAreaSqm ?? 0) + (wallGeom?.grossAreaSqm ?? 0) + frameAreaSqm;
  const deductionAreaSqm = wallGeom?.deductionAreaSqm ?? 0;
  const singleCoatNetSqm =
    (floorGeom?.netAreaSqm ?? 0) + (wallGeom?.netAreaSqm ?? 0) + frameAreaSqm;
  const netPing = toPing(singleCoatNetSqm);

  const coats = Math.max(1, Math.round(safePositive(p.coats) || 1));
  const totalCoatSqm = singleCoatNetSqm * coats;
  const wasteRate = safeNonNegative(p.wasteRate);
  const coverage = safePositive(p.coverageSqmPerBucketPerCoat);
  if (coverage <= 0) {
    warnings.push('防水材每桶單道塗佈面積必須大於 0 m²。');
  }

  const matName = p.materialName.trim() || '彈性水泥／防水材 (20kg)';
  const rawBuckets = coverage > 0 ? (totalCoatSqm * (1 + wasteRate)) / coverage : 0;

  const materials: MaterialLine[] = [
    {
      aggregationKey: `防水材|${matName}|桶`,
      category: '防水材',
      name: matName,
      spec: `單道參考 ${formatNumber(coverage, 1)} m²/桶`,
      rawQty: rawBuckets,
      displayQty: roundByStrategy(rawBuckets, 'ceil_int'),
      unit: '桶',
      rounding: 'ceil_int',
      areaSqm: singleCoatNetSqm,
      formulaNote: `單道 ${formatNumber(singleCoatNetSqm, 2)} m² × ${coats} 道 × (1 + ${formatNumber(wasteRate * 100, 1)}%) ÷ ${formatNumber(coverage, 1)} m²/桶`,
    },
  ];

  if (p.includeMesh) {
    const meshRollSqm = safePositive(p.meshRollSqm);
    const meshWaste = safeNonNegative(p.meshWasteRate);
    if (meshRollSqm <= 0) {
      warnings.push('抗裂不織布每捲面積必須大於 0 m²。');
    }
    const meshNeedSqm = singleCoatNetSqm * (1 + meshWaste);
    const rawMeshRolls = meshRollSqm > 0 ? meshNeedSqm / meshRollSqm : 0;
    materials.push({
      aggregationKey: `防水補強|抗裂不織布|${formatNumber(meshRollSqm, 0)}m²/捲|捲`,
      category: '防水補強',
      name: '抗裂不織布（全區）',
      spec: `${formatNumber(meshRollSqm, 0)} m²/捲`,
      rawQty: rawMeshRolls,
      displayQty: roundByStrategy(rawMeshRolls, 'ceil_int'),
      unit: '捲',
      rounding: 'ceil_int',
      formulaNote: `需求 ${formatNumber(meshNeedSqm, 2)} m²（含 ${formatNumber(meshWaste * 100, 1)}% 損耗）÷ ${formatNumber(meshRollSqm, 0)} m²/捲`,
    });
  }

  if (p.includeCornerTape && p.includeWall && wallGeom) {
    const tapeRollM = safePositive(p.tapeRollM);
    const tapeWaste = safeNonNegative(p.tapeWasteRate);
    if (tapeRollM <= 0) {
      warnings.push('牆地角加強帶每捲長度必須大於 0 m。');
    }
    const tapeNeedM = wallGeom.selectedWallTotalLengthM * (1 + tapeWaste);
    const rawTapeRolls = tapeRollM > 0 ? tapeNeedM / tapeRollM : 0;
    materials.push({
      aggregationKey: `防水補強|牆地角加強帶|${formatNumber(tapeRollM, 0)}m/捲|捲`,
      category: '防水補強',
      name: '牆地角加強帶',
      spec: `${formatNumber(tapeRollM, 0)} m/捲`,
      rawQty: rawTapeRolls,
      displayQty: roundByStrategy(rawTapeRolls, 'ceil_int'),
      unit: '捲',
      rounding: 'ceil_int',
      formulaNote: `牆底總長 ${formatNumber(wallGeom.selectedWallTotalLengthM, 2)} m × (1 + ${formatNumber(tapeWaste * 100, 1)}%) = ${formatNumber(tapeNeedM, 2)} m（不扣門留收邊）÷ ${formatNumber(tapeRollM, 0)} m/捲`,
    });
  }

  const exprParts: string[] = [];
  if (floorGeom) exprParts.push(floorGeom.formulaText);
  if (wallGeom) exprParts.push(wallGeom.formulaText);
  if (frameGeom && frameGeom.netAreaSqm > 0) exprParts.push(frameGeom.formulaText);

  const scopeParts: string[] = [];
  if (p.includeWall) {
    scopeParts.push(
      p.riseHeightM === 'full'
        ? '全高'
        : `翻高${formatLength(p.riseHeightM, unit)}${unit === 'cm' ? 'cm' : 'm'}`,
    );
  } else if (p.includeFloor) {
    scopeParts.push('僅地坪');
  }
  if (hasFrameArea) {
    scopeParts.push('窗框四周');
  }
  const riseLabel = scopeParts.length > 0 ? scopeParts.join('＋') : '僅地坪';

  return {
    workItemId: item.id,
    type: 'waterproof',
    title: item.label?.trim() || `防水塗佈（${riseLabel} × ${coats}道）`,
    grossAreaSqm,
    deductionAreaSqm,
    netAreaSqm: singleCoatNetSqm,
    netPing,
    formulaText: `${exprParts.join(' ＋ ') || '未選取面積'} → 單道 ${formatNumber(singleCoatNetSqm, 2)} m² (${formatNumber(netPing, 2)} 坪) × ${coats} 道 = ${formatNumber(totalCoatSqm, 2)} m²`,
    materials,
    deductionExceedsGross: Boolean(wallGeom?.deductionExceedsGross),
    unassignedOpeningsWarningCount: wallGeom?.unassignedOpeningsWarningCount ?? 0,
    warnings,
  };
}
