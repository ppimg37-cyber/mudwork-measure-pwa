import {
  computeFloorGeometry,
  computeWallTotalLengthFormula,
  computeWallTotalLengthM,
  computeWaterproofWallRiseGeometry,
  formatLength,
  formatNumber,
  safeNonNegative,
  safePositive,
  toPing,
} from '../geometry';
import { DEFAULT_GLOBAL_PRESETS, WATERPROOF_MATERIAL_NAMES } from '../presets';
import type {
  FloorTileSystemParams,
  MaterialLine,
  Room,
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

export function calculateFloorTileSystem(
  room: Room,
  item: WorkItem & { params: FloorTileSystemParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const warnings: string[] = [];
  const unitLabel = unit === 'cm' ? 'cm' : 'm';

  const floorGeom = computeFloorGeometry(room.floors, p.selectedFloorIds, unit, room.columns);
  const floorAreaSqm = floorGeom.netAreaSqm;

  const materials: MaterialLine[] = [];
  const stepTags: string[] = [];
  const formulaParts: string[] = [floorGeom.formulaText];
  let bedVolumeM3: number | undefined;

  // 1. 選配防水（地坪 + 翻邊高度，預設 +30cm，選配牆地角加強帶）
  if (p.includeWaterproof) {
    const riseM = safeNonNegative(p.waterproofRiseHeightM);
    const wallRiseGeom =
      riseM > 0
        ? computeWaterproofWallRiseGeometry(
            room.walls,
            room.openings,
            p.selectedWallIds,
            riseM,
            unit,
            room.columns,
          )
        : null;
    const wpSingleCoatSqm = floorAreaSqm + (wallRiseGeom?.netAreaSqm ?? 0);
    const coats = Math.max(1, Math.round(safePositive(p.waterproofCoats) || 2));
    const wpCov = safePositive(p.waterproofCoverageSqmPerBucket);
    const wpWaste = safeNonNegative(p.waterproofWasteRate);
    const matName = WATERPROOF_MATERIAL_NAMES[p.waterproofMaterial];
    const wpShort = p.waterproofMaterial === 'pu' ? 'PU防水' : '彈性水泥';
    const rawBuckets = wpCov > 0 ? (wpSingleCoatSqm * coats * (1 + wpWaste)) / wpCov : 0;

    stepTags.push(
      riseM > 0
        ? `${wpShort}(翻邊+${formatLength(riseM, unit)}${unitLabel})`
        : wpShort,
    );
    formulaParts.push(
      `防水(${wpShort}) 單道 ${formatNumber(wpSingleCoatSqm, 2)} m²（地坪 ${formatNumber(floorAreaSqm, 2)} + 翻邊 ${formatNumber(wallRiseGeom?.netAreaSqm ?? 0, 2)}）× ${coats} 道`,
    );

    materials.push({
      aggregationKey: `防水材|${matName}|桶`,
      category: '防水材',
      name: matName,
      spec: `單道參考 ${formatNumber(wpCov, 1)} m²/桶`,
      rawQty: rawBuckets,
      displayQty: roundByStrategy(rawBuckets, 'ceil_int'),
      unit: '桶',
      rounding: 'ceil_int',
      areaSqm: wpSingleCoatSqm,
      formulaNote: `地坪＋翻邊 ${formatNumber(wpSingleCoatSqm, 2)} m² × ${coats} 道 × (1 + ${formatNumber(wpWaste * 100, 1)}%) ÷ ${formatNumber(wpCov, 1)} m²/桶`,
    });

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
  }

  // 2. 粉刷打硬底 (預設3cm) / 粉刷打軟底 (預設5cm)
  const bedLabel = p.bedMethod === 'soft' ? '粉刷打軟底' : '粉刷打硬底';
  if (p.includeBed) {
    const thickCm = safePositive(p.bedThicknessCm);
    const waste = safeNonNegative(p.bedWasteRate);
    if (thickCm <= 0) warnings.push(`${bedLabel}厚度必須大於 0 cm。`);

    const areaCm = floorAreaSqm * thickCm;
    bedVolumeM3 = (areaCm / 100) * (1 + waste);
    stepTags.push(`${bedLabel}(${formatNumber(thickCm, 1)}cm)`);
    formulaParts.push(
      `${bedLabel} ${formatNumber(thickCm, 1)}cm → 砂漿體積 ${formatNumber(bedVolumeM3, 3)} m³`,
    );

    if (p.bedMortarMode === 'bagged') {
      const kgPerSqmPerCm = DEFAULT_GLOBAL_PRESETS.plaster.bagKgPerSqmPerCm;
      const bagWeightKg = DEFAULT_GLOBAL_PRESETS.plaster.bagWeightKg;
      const rawBags = (areaCm * kgPerSqmPerCm * (1 + waste)) / bagWeightKg;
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
        formulaNote: `${bedLabel} ${formatNumber(floorAreaSqm, 2)} m² × ${formatNumber(thickCm, 1)}cm × ${kgPerSqmPerCm}kg ÷ ${bagWeightKg}kg × (1 + ${formatNumber(waste * 100, 1)}%)`,
      });
    } else {
      const ratio = DEFAULT_GLOBAL_PRESETS.plaster.mixRatios[p.bedMixRatio];
      const rawCement = bedVolumeM3 * ratio.cementBags;
      const rawSand = bedVolumeM3 * ratio.sandM3;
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
          formulaNote: `${bedLabel} ${formatNumber(floorAreaSqm, 2)} m² × ${formatNumber(thickCm, 1)}cm × (1+${formatNumber(waste * 100, 1)}%) = ${formatNumber(bedVolumeM3, 3)} m³ (${p.bedMixRatio}) × ${ratio.cementBags} 包/m³`,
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
          formulaNote: `${bedLabel} ${formatNumber(floorAreaSqm, 2)} m² × ${formatNumber(thickCm, 1)}cm × (1+${formatNumber(waste * 100, 1)}%) = ${formatNumber(bedVolumeM3, 3)} m³ × ${ratio.sandM3}（約 ${approxSandBags} 袋）`,
        },
      );
    }
  }

  // 3. 地坪貼磚
  if (p.includeTile) {
    const spec = p.tileSpec;
    const tileW = safePositive(spec.tileWidthCm);
    const tileH = safePositive(spec.tileHeightCm);
    const tileWaste = safeNonNegative(spec.wasteRate);
    if (tileW <= 0 || tileH <= 0) {
      warnings.push('地磚長寬尺寸必須大於 0 cm，片數已暫時歸零。');
    }
    const singleTileSqm = (tileW / 100) * (tileH / 100);
    const rawPieces = singleTileSqm > 0 ? (floorAreaSqm / singleTileSqm) * (1 + tileWaste) : 0;
    const displayPieces = roundByStrategy(rawPieces, 'ceil_int');
    const sizeLabel = `${formatNumber(tileW, 1)}×${formatNumber(tileH, 1)}`;
    const brandModel = formatBrandModel(spec.brandName, spec.modelName);
    const displayName = brandModel ? `${sizeLabel} 地磚（${brandModel}）` : `${sizeLabel} 地磚`;
    const validPiecesPerBox =
      spec.piecesPerBox !== undefined &&
      Number.isFinite(spec.piecesPerBox) &&
      spec.piecesPerBox > 0
        ? Math.floor(spec.piecesPerBox)
        : undefined;
    const boxHint =
      validPiecesPerBox && displayPieces > 0
        ? `（約 ${roundByStrategy(displayPieces / validPiecesPerBox, 'ceil_int')} 箱，${validPiecesPerBox}片/箱）`
        : '';

    stepTags.push(`貼磚(${sizeLabel})`);
    materials.push({
      aggregationKey: `tile|floor|${sizeLabel}|${brandModel}`,
      category: '磁磚',
      name: displayName,
      spec: `${sizeLabel} cm`,
      rawQty: rawPieces,
      displayQty: displayPieces,
      unit: '片',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(floorAreaSqm, 2)} m² ÷ ${formatNumber(singleTileSqm, 4)} m²/片 × (1 + ${formatNumber(tileWaste * 100, 1)}%)${boxHint}`,
      tileMeta: {
        placement: 'floor',
        widthCm: tileW,
        heightCm: tileH,
        modelName: brandModel,
        piecesPerBox: validPiecesPerBox,
        wasteRate: tileWaste,
      },
    });

    if (p.includeAdhesive) {
      const cov = safePositive(spec.adhesiveCoverageSqmPerBag);
      const adhWaste = safeNonNegative(p.adhesiveWasteRate);
      const rawAdh = cov > 0 ? (floorAreaSqm * (1 + adhWaste)) / cov : 0;
      materials.push({
        aggregationKey: '黏著材|益膠泥 (25kg)|25kg/包|包',
        category: '黏著材',
        name: '益膠泥 (25kg)',
        spec: '25kg/包',
        rawQty: rawAdh,
        displayQty: roundByStrategy(rawAdh, 'ceil_int'),
        unit: '包',
        rounding: 'ceil_int',
        formulaNote: `地坪貼磚 ${formatNumber(floorAreaSqm, 2)} m² × (1 + ${formatNumber(adhWaste * 100, 1)}%) ÷ ${formatNumber(cov, 1)} m²/包`,
      });
    }

    if (p.includeGrout) {
      const groutCov = safePositive(p.groutCoverageSqmPerBag);
      const rawGrout = groutCov > 0 ? floorAreaSqm / groutCov : 0;
      materials.push({
        aggregationKey: '填縫材|填縫劑 (2kg)|2kg/包|包',
        category: '填縫材',
        name: '填縫劑 (2kg)',
        spec: '2kg/包',
        rawQty: rawGrout,
        displayQty: roundByStrategy(rawGrout, 'ceil_int'),
        unit: '包',
        rounding: 'ceil_int',
        formulaNote: `地坪貼磚 ${formatNumber(floorAreaSqm, 2)} m² ÷ ${formatNumber(groutCov, 1)} m²/包`,
      });
    }
  }

  const methodTitle = p.bedMethod === 'soft' ? '軟底貼磚' : '硬底貼磚';
  const autoTitle = `地坪${methodTitle}（${stepTags.join('＋') || '未勾選工序'}）`;

  return {
    workItemId: item.id,
    type: 'floor_tile_system',
    title: item.label?.trim() || autoTitle,
    grossAreaSqm: floorAreaSqm,
    deductionAreaSqm: 0,
    netAreaSqm: floorAreaSqm,
    netPing: toPing(floorAreaSqm),
    volumeM3: bedVolumeM3,
    formulaText: formulaParts.join('；'),
    materials,
    deductionExceedsGross: false,
    unassignedOpeningsWarningCount: 0,
    warnings,
  };
}
