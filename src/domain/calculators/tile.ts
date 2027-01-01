import {
  computeFloorGeometry,
  computeWallGeometry,
  formatNumber,
  safeNonNegative,
  safePositive,
} from '../geometry';
import type {
  MaterialLine,
  Room,
  TileParams,
  Unit,
  WorkItem,
  WorkItemCalcResult,
} from '../types';
import { roundByStrategy } from './rounding';

export function calculateTile(
  room: Room,
  item: WorkItem & { params: TileParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const isWall = p.placement === 'wall';
  const geom = isWall
    ? computeWallGeometry(room.walls, room.openings, p.selectedWallIds, unit)
    : computeFloorGeometry(room.floors, p.selectedFloorIds, unit);

  const tileW = safePositive(p.tileWidthCm);
  const tileH = safePositive(p.tileHeightCm);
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
  if (tileW <= 0 || tileH <= 0) {
    warnings.push('磁磚長寬尺寸必須大於 0 cm，片數已暫時歸零。');
  }

  const singleTileSqm = (tileW / 100) * (tileH / 100);
  const rawPieces =
    singleTileSqm > 0 ? (geom.netAreaSqm / singleTileSqm) * (1 + wasteRate) : 0;
  const displayPieces = roundByStrategy(rawPieces, 'ceil_int');

  const placementLabel = isWall ? '壁磚' : '地磚';
  const sizeLabel = `${formatNumber(tileW, 1)}×${formatNumber(tileH, 1)}`;
  const modelTrimmed = p.modelName.trim();
  const displayName = modelTrimmed
    ? `${sizeLabel} ${placementLabel}（${modelTrimmed}）`
    : `${sizeLabel} ${placementLabel}`;

  const validPiecesPerBox =
    p.piecesPerBox !== undefined && Number.isFinite(p.piecesPerBox) && p.piecesPerBox > 0
      ? Math.floor(p.piecesPerBox)
      : undefined;

  const boxHint =
    validPiecesPerBox && displayPieces > 0
      ? `（約 ${roundByStrategy(displayPieces / validPiecesPerBox, 'ceil_int')} 箱，${validPiecesPerBox}片/箱）`
      : '';

  const materials: MaterialLine[] = [
    {
      aggregationKey: `tile|${p.placement}|${sizeLabel}|${modelTrimmed}`,
      category: '磁磚',
      name: displayName,
      spec: `${sizeLabel} cm`,
      rawQty: rawPieces,
      displayQty: displayPieces,
      unit: '片',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(geom.netAreaSqm, 2)} m² ÷ ${formatNumber(singleTileSqm, 4)} m²/片 × (1 + ${formatNumber(wasteRate * 100, 1)}%)${boxHint}`,
      tileMeta: {
        placement: p.placement,
        widthCm: tileW,
        heightCm: tileH,
        modelName: modelTrimmed,
        piecesPerBox: validPiecesPerBox,
        wasteRate,
      },
    },
  ];

  if (p.includeAdhesive) {
    const coverage = safePositive(p.adhesiveCoverageSqmPerBag);
    const adhWaste = safeNonNegative(p.adhesiveWasteRate);
    if (coverage <= 0) {
      warnings.push('益膠泥每包覆蓋面積必須大於 0 m²。');
    }
    const rawAdh = coverage > 0 ? (geom.netAreaSqm * (1 + adhWaste)) / coverage : 0;
    materials.push({
      aggregationKey: '黏著材|益膠泥 (25kg)|25kg/包|包',
      category: '黏著材',
      name: '益膠泥 (25kg)',
      spec: '25kg/包',
      rawQty: rawAdh,
      displayQty: roundByStrategy(rawAdh, 'ceil_int'),
      unit: '包',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(geom.netAreaSqm, 2)} m² × (1 + ${formatNumber(adhWaste * 100, 1)}%) ÷ ${formatNumber(coverage, 1)} m²/包`,
    });
  }

  if (p.includeGrout) {
    const groutCov = safePositive(p.groutCoverageSqmPerBag);
    if (groutCov <= 0) {
      warnings.push('填縫劑每包覆蓋面積必須大於 0 m²。');
    }
    const rawGrout = groutCov > 0 ? geom.netAreaSqm / groutCov : 0;
    materials.push({
      aggregationKey: '填縫材|填縫劑 (2kg)|2kg/包|包',
      category: '填縫材',
      name: '填縫劑 (2kg)',
      spec: '2kg/包',
      rawQty: rawGrout,
      displayQty: roundByStrategy(rawGrout, 'ceil_int'),
      unit: '包',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(geom.netAreaSqm, 2)} m² ÷ ${formatNumber(groutCov, 1)} m²/包`,
    });
  }

  return {
    workItemId: item.id,
    type: 'tile',
    title: item.label?.trim() || `貼${displayName}`,
    grossAreaSqm: geom.grossAreaSqm,
    deductionAreaSqm: geom.deductionAreaSqm,
    netAreaSqm: geom.netAreaSqm,
    netPing: geom.netPing,
    formulaText: `${geom.formulaText}；規格 ${sizeLabel}cm、損耗 ${formatNumber(wasteRate * 100, 1)}%`,
    materials,
    deductionExceedsGross: geom.deductionExceedsGross,
    unassignedOpeningsWarningCount: geom.unassignedOpeningsWarningCount,
    warnings,
  };
}
