import {
  computeWallBandGeometry,
  formatLength,
  formatNumber,
  safeNonNegative,
  safePositive,
  toPing,
} from '../geometry';
import { computeStairGeometry } from '../stairGeometry';
import type {
  MaterialLine,
  Room,
  StairConfig,
  StairTileParams,
  TileSpec,
  Unit,
  WorkItem,
  WorkItemCalcResult,
} from '../types';
import { roundByStrategy } from './rounding';

function formatBrandModel(brandName: string | undefined, modelName: string): string {
  const b = (brandName ?? '').trim();
  const m = modelName.trim();
  if (b && m) return `${b} ${m}`;
  return b || m;
}

function computePerStepPieces(stair: StairConfig | undefined, tileLongSideCm: number): number {
  if (!stair || tileLongSideCm <= 0) return 0;
  const tileLenM = tileLongSideCm / 100;
  let total = 0;
  for (const fl of stair.flights) {
    const n = Math.floor(safePositive(fl.steps));
    const w = safePositive(fl.widthM);
    if (n <= 0 || w <= 0) continue;
    const perStep = Math.ceil(w / tileLenM - 1e-9);
    total += perStep * n;
  }
  return total;
}

function buildStairTileLine(
  spec: TileSpec,
  roleLabel: string,
  placementKey: 'wall' | 'floor',
  areaSqm: number,
  perStepBasePieces: number | null,
  extraAreaSqm: number,
  warnings: string[],
): { line: MaterialLine; sizeLabel: string; wasteRate: number } {
  const tileW = safePositive(spec.tileWidthCm);
  const tileH = safePositive(spec.tileHeightCm);
  const wasteRate = safeNonNegative(spec.wasteRate);

  if (tileW <= 0 || tileH <= 0) {
    warnings.push(`${roleLabel}長寬尺寸必須大於 0 cm，片數已暫時歸零。`);
  }

  const singleTileSqm = (tileW / 100) * (tileH / 100);
  let rawPieces = 0;
  let formulaNote = '';

  if (perStepBasePieces !== null) {
    const extraPcs = singleTileSqm > 0 ? extraAreaSqm / singleTileSqm : 0;
    rawPieces = (perStepBasePieces + extraPcs) * (1 + wasteRate);
    formulaNote =
      extraAreaSqm > 0
        ? `按階整片 ${perStepBasePieces} 片 + 平台/其餘 ${formatNumber(extraPcs, 1)} 片 × (1 + ${formatNumber(wasteRate * 100, 1)}%)`
        : `按階整片 ${perStepBasePieces} 片 × (1 + ${formatNumber(wasteRate * 100, 1)}%)`;
  } else {
    rawPieces = singleTileSqm > 0 ? (areaSqm / singleTileSqm) * (1 + wasteRate) : 0;
    formulaNote = `${formatNumber(areaSqm, 2)} m² ÷ ${formatNumber(singleTileSqm, 4)} m²/片 × (1 + ${formatNumber(wasteRate * 100, 1)}%)`;
  }

  const displayPieces = roundByStrategy(rawPieces, 'ceil_int');
  const sizeLabel = `${formatNumber(tileW, 1)}×${formatNumber(tileH, 1)}`;
  const brandModel = formatBrandModel(spec.brandName, spec.modelName);
  const displayName = brandModel
    ? `${sizeLabel} ${roleLabel}（${brandModel}）`
    : `${sizeLabel} ${roleLabel}`;

  const validPiecesPerBox =
    spec.piecesPerBox !== undefined && Number.isFinite(spec.piecesPerBox) && spec.piecesPerBox > 0
      ? Math.floor(spec.piecesPerBox)
      : undefined;

  if (validPiecesPerBox && displayPieces > 0) {
    formulaNote += `（約 ${roundByStrategy(displayPieces / validPiecesPerBox, 'ceil_int')} 箱，${validPiecesPerBox}片/箱）`;
  }

  return {
    line: {
      aggregationKey: `tile|${placementKey}|${sizeLabel}|${brandModel}`,
      category: '磁磚',
      name: displayName,
      spec: `${sizeLabel} cm`,
      rawQty: rawPieces,
      displayQty: displayPieces,
      unit: '片',
      rounding: 'ceil_int',
      formulaNote,
      tileMeta: {
        placement: placementKey,
        widthCm: tileW,
        heightCm: tileH,
        modelName: brandModel,
        piecesPerBox: validPiecesPerBox,
        wasteRate,
      },
    },
    sizeLabel,
    wasteRate,
  };
}

export function calculateStairTile(
  room: Room,
  item: WorkItem & { params: StairTileParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const stairGeom = computeStairGeometry(room.stair, unit);
  const wallLimit = p.wallHeightLimitM ?? 'full';
  const wallGeom = p.includeStairwellWalls
    ? computeWallBandGeometry(room.walls, room.openings, p.selectedWallIds, 0, wallLimit, unit)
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

  const treadArea = p.includeTreadRiser ? stairGeom.treadAreaSqm : 0;
  const riserArea = p.includeTreadRiser ? stairGeom.riserAreaSqm : 0;
  const landingArea = p.includeLandingTop ? stairGeom.landingTopAreaSqm : 0;
  const sideArea = p.sideFaces > 0 ? stairGeom.sideSingleAreaSqm * p.sideFaces : 0;
  const wallArea = wallGeom?.netAreaSqm ?? 0;
  const totalArea = treadArea + riserArea + landingArea + sideArea + wallArea;
  const netPing = toPing(totalArea);

  const materials: MaterialLine[] = [];
  const isPerStep = p.calcMode === 'per_step';
  const useSeparateRiser = !p.sameTileForRiser && Boolean(p.riserTile);

  if (useSeparateRiser && p.riserTile) {
    const treadTileLongCm = Math.max(safePositive(p.tileWidthCm), safePositive(p.tileHeightCm));
    const riserTileLongCm = Math.max(
      safePositive(p.riserTile.tileWidthCm),
      safePositive(p.riserTile.tileHeightCm),
    );
    const treadExtraArea = landingArea + sideArea;
    const treadBasePcs =
      isPerStep && p.includeTreadRiser ? computePerStepPieces(room.stair, treadTileLongCm) : null;
    const riserBasePcs =
      isPerStep && p.includeTreadRiser ? computePerStepPieces(room.stair, riserTileLongCm) : null;

    const treadBuilt = buildStairTileLine(
      p,
      '踏面地磚',
      'floor',
      treadArea + treadExtraArea,
      treadBasePcs,
      treadExtraArea,
      warnings,
    );
    const riserBuilt = buildStairTileLine(
      p.riserTile,
      '踢面壁磚',
      'wall',
      riserArea + wallArea,
      riserBasePcs,
      wallArea,
      warnings,
    );
    materials.push(treadBuilt.line, riserBuilt.line);

    if (p.includeAdhesive) {
      const adhWaste = safeNonNegative(p.adhesiveWasteRate);
      const treadCov = safePositive(p.adhesiveCoverageSqmPerBag);
      const riserCov = safePositive(p.riserTile.adhesiveCoverageSqmPerBag);
      const rawAdh =
        (treadCov > 0 ? ((treadArea + treadExtraArea) * (1 + adhWaste)) / treadCov : 0) +
        (riserCov > 0 ? ((riserArea + wallArea) * (1 + adhWaste)) / riserCov : 0);
      materials.push({
        aggregationKey: '黏著材|益膠泥 (25kg)|25kg/包|包',
        category: '黏著材',
        name: '益膠泥 (25kg)',
        spec: '25kg/包',
        rawQty: rawAdh,
        displayQty: roundByStrategy(rawAdh, 'ceil_int'),
        unit: '包',
        rounding: 'ceil_int',
        formulaNote: `踏面與轉台 + 踢面依各自覆蓋率合計（含 ${formatNumber(adhWaste * 100, 1)}% 損耗）`,
      });
    }
  } else {
    const tileLongCm = Math.max(safePositive(p.tileWidthCm), safePositive(p.tileHeightCm));
    const singleSidePcs =
      isPerStep && p.includeTreadRiser ? computePerStepPieces(room.stair, tileLongCm) : null;
    // Same tile for both tread and riser -> 2 surfaces per step
    const combinedStepPcs = singleSidePcs !== null ? singleSidePcs * 2 : null;
    const extraArea = landingArea + sideArea + wallArea;

    const built = buildStairTileLine(
      p,
      '樓梯磁磚',
      'floor',
      totalArea,
      combinedStepPcs,
      extraArea,
      warnings,
    );
    materials.push(built.line);

    if (p.includeAdhesive) {
      const adhWaste = safeNonNegative(p.adhesiveWasteRate);
      const cov = safePositive(p.adhesiveCoverageSqmPerBag);
      const rawAdh = cov > 0 ? (totalArea * (1 + adhWaste)) / cov : 0;
      materials.push({
        aggregationKey: '黏著材|益膠泥 (25kg)|25kg/包|包',
        category: '黏著材',
        name: '益膠泥 (25kg)',
        spec: '25kg/包',
        rawQty: rawAdh,
        displayQty: roundByStrategy(rawAdh, 'ceil_int'),
        unit: '包',
        rounding: 'ceil_int',
        formulaNote: `${formatNumber(totalArea, 2)} m² × (1 + ${formatNumber(adhWaste * 100, 1)}%) ÷ ${formatNumber(cov, 1)} m²/包`,
      });
    }
  }

  if (p.includeGrout) {
    const groutCov = safePositive(p.groutCoverageSqmPerBag);
    const rawGrout = groutCov > 0 ? totalArea / groutCov : 0;
    materials.push({
      aggregationKey: '填縫材|填縫劑 (2kg)|2kg/包|包',
      category: '填縫材',
      name: '填縫劑 (2kg)',
      spec: '2kg/包',
      rawQty: rawGrout,
      displayQty: roundByStrategy(rawGrout, 'ceil_int'),
      unit: '包',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(totalArea, 2)} m² ÷ ${formatNumber(groutCov, 1)} m²/包`,
    });
  }

  if (p.includeNosing && stairGeom.nosingTotalLengthM > 0) {
    const lenPerPiece = safePositive(p.nosingLengthPerPieceM) || 2.4;
    const nosingWaste = safeNonNegative(p.nosingWasteRate);
    const needLengthM = stairGeom.nosingTotalLengthM * (1 + nosingWaste);
    const rawPieces = needLengthM / lenPerPiece;
    const specLabel = `${formatNumber(lenPerPiece, 1)}m/支`;
    materials.push({
      aggregationKey: `收邊材|樓梯止滑條／收邊條|${specLabel}|支`,
      category: '收邊材',
      name: '樓梯止滑條／收邊條',
      spec: specLabel,
      rawQty: rawPieces,
      displayQty: roundByStrategy(rawPieces, 'ceil_int'),
      unit: '支',
      rounding: 'ceil_int',
      formulaNote: `總長 ${formatNumber(stairGeom.nosingTotalLengthM, 2)} m × (1 + ${formatNumber(nosingWaste * 100, 1)}%) = ${formatNumber(needLengthM, 2)} m ÷ ${specLabel}`,
    });
  }

  const wallTag =
    wallGeom && wallLimit !== 'full'
      ? `（梯牆貼高${formatLength(wallLimit, unit)}${unit === 'cm' ? 'cm' : 'm'}）`
      : '';
  const modeTag = isPerStep ? '按階整片法' : '面積法';
  const formulaText = `${stairGeom.formulaSummary}${wallGeom ? ` ＋ ${wallGeom.formulaText}` : ''} → 合計 ${formatNumber(totalArea, 2)} m² (${formatNumber(netPing, 2)} 坪)；${modeTag}`;

  return {
    workItemId: item.id,
    type: 'stair_tile',
    title: item.label?.trim() || `樓梯貼磁磚（${modeTag}）${wallTag}`,
    grossAreaSqm: totalArea + (wallGeom?.deductionAreaSqm ?? 0),
    deductionAreaSqm: wallGeom?.deductionAreaSqm ?? 0,
    netAreaSqm: totalArea,
    netPing,
    formulaText,
    materials,
    deductionExceedsGross: Boolean(wallGeom?.deductionExceedsGross),
    unassignedOpeningsWarningCount: wallGeom?.unassignedOpeningsWarningCount ?? 0,
    warnings,
  };
}
