import { DEFAULT_GLOBAL_PRESETS } from '../presets';
import {
  computeFloorGeometry,
  computeWallBandGeometry,
  computeWallTileMetalTrimGeometry,
  formatLength,
  formatNumber,
  safeNonNegative,
  safePositive,
  toPing,
} from '../geometry';
import type {
  MaterialLine,
  Room,
  TileParams,
  TilePlacement,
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

function buildTileMaterialLine(
  spec: TileSpec,
  placement: TilePlacement,
  areaSqm: number,
  warnings: string[],
  surfaceLabelOverride?: string,
): { line: MaterialLine; displayName: string; sizeLabel: string; wasteRate: number } {
  const tileW = safePositive(spec.tileWidthCm);
  const tileH = safePositive(spec.tileHeightCm);
  const wasteRate = safeNonNegative(spec.wasteRate);

  const placementLabel =
    surfaceLabelOverride ??
    (placement === 'both' ? '牆面地坪磚' : placement === 'wall' ? '壁磚' : '地磚');

  if (tileW <= 0 || tileH <= 0) {
    warnings.push(`${placementLabel}長寬尺寸必須大於 0 cm，片數已暫時歸零。`);
  }

  const singleTileSqm = (tileW / 100) * (tileH / 100);
  const rawPieces = singleTileSqm > 0 ? (areaSqm / singleTileSqm) * (1 + wasteRate) : 0;
  const displayPieces = roundByStrategy(rawPieces, 'ceil_int');

  const sizeLabel = `${formatNumber(tileW, 1)}×${formatNumber(tileH, 1)}`;
  const brandModel = formatBrandModel(spec.brandName, spec.modelName);
  const displayName = brandModel
    ? `${sizeLabel} ${placementLabel}（${brandModel}）`
    : `${sizeLabel} ${placementLabel}`;

  const validPiecesPerBox =
    spec.piecesPerBox !== undefined && Number.isFinite(spec.piecesPerBox) && spec.piecesPerBox > 0
      ? Math.floor(spec.piecesPerBox)
      : undefined;

  const boxHint =
    validPiecesPerBox && displayPieces > 0
      ? `（約 ${roundByStrategy(displayPieces / validPiecesPerBox, 'ceil_int')} 箱，${validPiecesPerBox}片/箱）`
      : '';

  const line: MaterialLine = {
    aggregationKey: `tile|${placement}|${sizeLabel}|${brandModel}`,
    category: '磁磚',
    name: displayName,
    spec: `${sizeLabel} cm`,
    rawQty: rawPieces,
    displayQty: displayPieces,
    unit: '片',
    rounding: 'ceil_int',
    formulaNote: `${formatNumber(areaSqm, 2)} m² ÷ ${formatNumber(singleTileSqm, 4)} m²/片 × (1 + ${formatNumber(wasteRate * 100, 1)}%)${boxHint}`,
    tileMeta: {
      placement,
      widthCm: tileW,
      heightCm: tileH,
      modelName: brandModel,
      piecesPerBox: validPiecesPerBox,
      wasteRate,
    },
  };

  return { line, displayName, sizeLabel, wasteRate };
}

export function calculateTile(
  room: Room,
  item: WorkItem & { params: TileParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const includeWall = p.placement === 'wall' || p.placement === 'both';
  const includeFloor = p.placement === 'floor' || p.placement === 'both';
  const isBoth = p.placement === 'both';
  const useSeparateFloorSpec = isBoth && p.sameTileForFloor === false && Boolean(p.floorTile);

  const wallLimit = p.wallHeightLimitM ?? 'full';
  const wallGeom = includeWall
    ? computeWallBandGeometry(
        room.walls,
        room.openings,
        p.selectedWallIds,
        0,
        wallLimit,
        unit,
        room.columns,
      )
    : null;
  const floorGeom = includeFloor
    ? computeFloorGeometry(room.floors, p.selectedFloorIds, unit, room.columns)
    : null;
  const heightTag =
    includeWall && wallLimit !== 'full'
      ? `（貼高${formatLength(wallLimit, unit)}${unit === 'cm' ? 'cm' : 'm'}）`
      : '';

  const wallNetSqm = wallGeom?.netAreaSqm ?? 0;
  const floorNetSqm = floorGeom?.netAreaSqm ?? 0;
  const grossAreaSqm = (wallGeom?.grossAreaSqm ?? 0) + (floorGeom?.grossAreaSqm ?? 0);
  const deductionAreaSqm = wallGeom?.deductionAreaSqm ?? 0;
  const netAreaSqm = wallNetSqm + floorNetSqm;
  const netPing = toPing(netAreaSqm);

  const warnings: string[] = [];

  if (wallGeom?.deductionExceedsGross) {
    warnings.push('洞口扣減面積大於牆面總面積，淨面積已歸零，請確認尺寸。');
  }
  if ((wallGeom?.unassignedOpeningsWarningCount ?? 0) > 0) {
    warnings.push(
      `有 ${wallGeom?.unassignedOpeningsWarningCount} 筆洞口未指定所屬牆面，未計入局部牆面扣減。`,
    );
  }

  const materials: MaterialLine[] = [];
  let title: string;
  let formulaText: string;

  if (useSeparateFloorSpec && p.floorTile) {
    const wallBuilt = buildTileMaterialLine(p, 'wall', wallNetSqm, warnings, '壁磚');
    const floorBuilt = buildTileMaterialLine(p.floorTile, 'floor', floorNetSqm, warnings, '地磚');
    materials.push(wallBuilt.line, floorBuilt.line);

    if (p.includeAdhesive) {
      const wallCov = safePositive(p.adhesiveCoverageSqmPerBag);
      const floorCov = safePositive(p.floorTile.adhesiveCoverageSqmPerBag);
      const adhWaste = safeNonNegative(p.adhesiveWasteRate);
      if (wallCov <= 0 || floorCov <= 0) {
        warnings.push('益膠泥每包覆蓋面積必須大於 0 m²。');
      }
      const wallAdh = wallCov > 0 ? (wallNetSqm * (1 + adhWaste)) / wallCov : 0;
      const floorAdh = floorCov > 0 ? (floorNetSqm * (1 + adhWaste)) / floorCov : 0;
      const totalAdh = wallAdh + floorAdh;
      materials.push({
        aggregationKey: '黏著材|益膠泥 (25kg)|25kg/包|包',
        category: '黏著材',
        name: '益膠泥 (25kg)',
        spec: '25kg/包',
        rawQty: totalAdh,
        displayQty: roundByStrategy(totalAdh, 'ceil_int'),
        unit: '包',
        rounding: 'ceil_int',
        formulaNote: `牆面 ${formatNumber(wallNetSqm, 2)}÷${formatNumber(wallCov, 1)} + 地坪 ${formatNumber(floorNetSqm, 2)}÷${formatNumber(floorCov, 1)}（含 ${formatNumber(adhWaste * 100, 1)}% 損耗）`,
      });
    }

    title =
      item.label?.trim() ||
      `牆面貼磚(${wallBuilt.sizeLabel})${heightTag}＋地坪貼磚(${floorBuilt.sizeLabel})`;
    formulaText = `${wallGeom?.formulaText ?? ''}（壁磚 ${wallBuilt.sizeLabel}cm、損耗 ${formatNumber(wallBuilt.wasteRate * 100, 1)}%） ＋ ${floorGeom?.formulaText ?? ''}（地磚 ${floorBuilt.sizeLabel}cm、損耗 ${formatNumber(floorBuilt.wasteRate * 100, 1)}%）`;
  } else {
    const built = buildTileMaterialLine(p, p.placement, netAreaSqm, warnings);
    materials.push(built.line);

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

    const exprParts: string[] = [];
    if (wallGeom) exprParts.push(wallGeom.formulaText);
    if (floorGeom) exprParts.push(floorGeom.formulaText);

    const placementTitlePrefix =
      p.placement === 'wall'
        ? '牆面貼磚'
        : p.placement === 'floor'
          ? '地坪貼磚'
          : '牆面＋地坪貼磚';
    title = item.label?.trim() || `${placementTitlePrefix}（${built.displayName}）${heightTag}`;
    formulaText = `${exprParts.join(' ＋ ')}；規格 ${built.sizeLabel}cm、損耗 ${formatNumber(built.wasteRate * 100, 1)}%`;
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

  let floorBedVolumeM3: number | undefined;
  if (includeFloor && p.includeFloorBed) {
    const bedThickCm = safePositive(
      p.floorBedThicknessCm ?? DEFAULT_GLOBAL_PRESETS.plaster.floorThicknessCm,
    );
    const bedWaste = safeNonNegative(
      p.floorBedWasteRate ?? DEFAULT_GLOBAL_PRESETS.plaster.wasteRate,
    );
    if (bedThickCm <= 0) {
      warnings.push('地坪打底厚度必須大於 0 cm。');
    }
    const areaCm = floorNetSqm * bedThickCm;
    floorBedVolumeM3 = (areaCm / 100) * (1 + bedWaste);
    const bedMode = p.floorBedMortarMode ?? 'self_mix';

    if (bedMode === 'bagged') {
      const kgPerSqmPerCm = DEFAULT_GLOBAL_PRESETS.plaster.bagKgPerSqmPerCm;
      const bagWeightKg = DEFAULT_GLOBAL_PRESETS.plaster.bagWeightKg;
      const rawBags = (areaCm * kgPerSqmPerCm * (1 + bedWaste)) / bagWeightKg;
      const specLabel = `${formatNumber(bagWeightKg, 0)}kg/包`;
      materials.push({
        aggregationKey: `水泥砂漿|袋裝打底砂漿 (${formatNumber(bagWeightKg, 0)}kg)|${specLabel}|包`,
        category: '水泥砂漿',
        name: `袋裝打底砂漿 (${formatNumber(bagWeightKg, 0)}kg)`,
        spec: specLabel,
        rawQty: rawBags,
        displayQty: roundByStrategy(rawBags, 'ceil_int'),
        unit: '包',
        rounding: 'ceil_int',
        formulaNote: `地坪打底 ${formatNumber(floorNetSqm, 2)} m² × ${formatNumber(bedThickCm, 1)}cm × ${formatNumber(kgPerSqmPerCm, 1)}kg ÷ ${formatNumber(bagWeightKg, 0)}kg × (1 + ${formatNumber(bedWaste * 100, 1)}%)`,
      });
    } else {
      const mixKey = p.floorBedMixRatio ?? '1:3';
      const ratio = DEFAULT_GLOBAL_PRESETS.plaster.mixRatios[mixKey];
      const rawCement = floorBedVolumeM3 * ratio.cementBags;
      const rawSand = floorBedVolumeM3 * ratio.sandM3;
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
          formulaNote: `地坪打底體積 ${formatNumber(floorBedVolumeM3, 3)} m³ (${mixKey}) × ${ratio.cementBags} 包/m³`,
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
          formulaNote: `地坪打底體積 ${formatNumber(floorBedVolumeM3, 3)} m³ × ${ratio.sandM3}（約 ${approxSandBags} 袋）`,
        },
      );
    }

    if (!item.label?.trim()) {
      title = `${title}＋地坪打底(${formatNumber(bedThickCm, 1)}cm)`;
    }
    formulaText = `${formulaText}；含地坪打底 ${formatNumber(floorNetSqm, 2)} m² × ${formatNumber(bedThickCm, 1)}cm（損耗 ${formatNumber(bedWaste * 100, 1)}%）→ ${formatNumber(floorBedVolumeM3, 3)} m³`;
  }

  if (includeWall && p.includeMetalTrim) {
    const trimGeom = computeWallTileMetalTrimGeometry(
      room.walls,
      room.openings,
      room.columns,
      p.selectedWallIds,
      wallLimit,
      {
        includeDoors: p.metalTrimIncludeDoors ?? true,
        includeWindows: p.metalTrimIncludeWindows ?? true,
        includeColumns: p.metalTrimIncludeColumns ?? true,
        extraLengthM: p.metalTrimExtraLengthM ?? 0,
      },
      unit,
    );
    const trimWaste = safeNonNegative(p.metalTrimWasteRate ?? 0.05);
    const rawTrimM = trimGeom.totalLengthM * (1 + trimWaste);
    if (trimGeom.totalLengthM <= 0) {
      warnings.push('已勾選金屬收邊條，但目前沒有門框、窗框、柱子或自訂長度可計入。');
    }
    materials.push({
      aggregationKey: '磁磚輔材|金屬收邊條|門框／窗框／柱子陽角|m',
      category: '磁磚輔材',
      name: '金屬收邊條',
      spec: '門框／窗框／柱子陽角',
      rawQty: rawTrimM,
      displayQty: roundByStrategy(rawTrimM, 'ceil_0_1'),
      unit: 'm',
      rounding: 'ceil_0_1',
      formulaNote: `${trimGeom.formulaText} × (1 + ${formatNumber(trimWaste * 100, 1)}%)`,
    });
    if (!item.label?.trim()) {
      title = `${title}＋金屬收邊條`;
    }
    formulaText = `${formulaText}；${trimGeom.formulaText}`;
  }

  return {
    workItemId: item.id,
    type: 'tile',
    title,
    grossAreaSqm,
    deductionAreaSqm,
    netAreaSqm,
    netPing,
    volumeM3: floorBedVolumeM3,
    formulaText,
    materials,
    deductionExceedsGross: Boolean(wallGeom?.deductionExceedsGross),
    unassignedOpeningsWarningCount: wallGeom?.unassignedOpeningsWarningCount ?? 0,
    warnings,
  };
}
