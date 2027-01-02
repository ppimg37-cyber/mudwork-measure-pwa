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
  const includeWall = p.placement === 'wall' || p.placement === 'both';
  const includeFloor = p.placement === 'floor' || p.placement === 'both';
  const isBoth = p.placement === 'both';

  const wallGeom = includeWall
    ? computeWallGeometry(room.walls, room.openings, p.selectedWallIds, unit)
    : null;
  const floorGeom = includeFloor
    ? computeFloorGeometry(room.floors, p.selectedFloorIds, unit)
    : null;

  const grossAreaSqm = (wallGeom?.grossAreaSqm ?? 0) + (floorGeom?.grossAreaSqm ?? 0);
  const deductionAreaSqm = wallGeom?.deductionAreaSqm ?? 0;
  const netAreaSqm = (wallGeom?.netAreaSqm ?? 0) + (floorGeom?.netAreaSqm ?? 0);
  const netPing = toPing(netAreaSqm);

  const tileW = safePositive(p.tileWidthCm);
  const tileH = safePositive(p.tileHeightCm);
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
  if (tileW <= 0 || tileH <= 0) {
    warnings.push('磁磚長寬尺寸必須大於 0 cm，片數已暫時歸零。');
  }

  const singleTileSqm = (tileW / 100) * (tileH / 100);
  const rawPieces =
    singleTileSqm > 0 ? (netAreaSqm / singleTileSqm) * (1 + wasteRate) : 0;
  const displayPieces = roundByStrategy(rawPieces, 'ceil_int');

  const placementLabel = isBoth ? '牆地磚' : p.placement === 'wall' ? '壁磚' : '地磚';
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
      formulaNote: `${formatNumber(netAreaSqm, 2)} m² ÷ ${formatNumber(singleTileSqm, 4)} m²/片 × (1 + ${formatNumber(wasteRate * 100, 1)}%)${boxHint}`,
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
    const rawAdh = coverage > 0 ? (netAreaSqm * (1 + adhWaste)) / coverage : 0;
    materials.push({
      aggregationKey: '黏著材|益膠泥 (25kg)|25kg/包|包',
      category: '黏著材',
      name: '益膠泥 (25kg)',
      spec: '25kg/包',
      rawQty: rawAdh,
      displayQty: roundByStrategy(rawAdh, 'ceil_int'),
      unit: '包',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(netAreaSqm, 2)} m² × (1 + ${formatNumber(adhWaste * 100, 1)}%) ÷ ${formatNumber(coverage, 1)} m²/包`,
    });
  }

  if (p.includeGrout) {
    const groutCov = safePositive(p.groutCoverageSqmPerBag);
    if (groutCov <= 0) {
      warnings.push('填縫劑每包覆蓋面積必須大於 0 m²。');
    }
    const rawGrout = groutCov > 0 ? netAreaSqm / groutCov : 0;
    materials.push({
      aggregationKey: '填縫材|填縫劑 (2kg)|2kg/包|包',
      category: '填縫材',
      name: '填縫劑 (2kg)',
      spec: '2kg/包',
      rawQty: rawGrout,
      displayQty: roundByStrategy(rawGrout, 'ceil_int'),
      unit: '包',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(netAreaSqm, 2)} m² ÷ ${formatNumber(groutCov, 1)} m²/包`,
    });
  }

  const exprParts: string[] = [];
  if (wallGeom) exprParts.push(wallGeom.formulaText);
  if (floorGeom) exprParts.push(floorGeom.formulaText);

  return {
    workItemId: item.id,
    type: 'tile',
    title: item.label?.trim() || `貼${displayName}`,
    grossAreaSqm,
    deductionAreaSqm,
    netAreaSqm,
    netPing,
    formulaText: `${exprParts.join(' ＋ ')}；規格 ${sizeLabel}cm、損耗 ${formatNumber(wasteRate * 100, 1)}%`,
    materials,
    deductionExceedsGross: Boolean(wallGeom?.deductionExceedsGross),
    unassignedOpeningsWarningCount: wallGeom?.unassignedOpeningsWarningCount ?? 0,
    warnings,
  };
}
