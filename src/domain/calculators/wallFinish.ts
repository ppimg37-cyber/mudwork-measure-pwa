import {
  computeBeamGeometry,
  computeWallBandGeometry,
  computeWallTileMetalTrimGeometry,
  computeWaterproofWallRiseGeometry,
  formatLength,
  formatNumber,
  getEffectiveFinishHeightM,
  safeNonNegative,
  safePositive,
  toPing,
} from '../geometry';
import { DEFAULT_GLOBAL_PRESETS, WATERPROOF_MATERIAL_NAMES } from '../presets';
import type {
  MaterialLine,
  Room,
  Unit,
  WallFinishParams,
  WorkItem,
  WorkItemCalcResult,
} from '../types';
import { PAINT_CATEGORY_LABELS } from './paint';
import { roundByStrategy } from './rounding';

function formatBrandModel(brandName: string | undefined, modelName: string): string {
  const b = (brandName ?? '').trim();
  const m = modelName.trim();
  if (b && m) return `${b} ${m}`;
  return b || m;
}

export function calculateWallFinish(
  room: Room,
  item: WorkItem & { params: WallFinishParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const warnings: string[] = [];
  const unitLabel = unit === 'cm' ? 'cm' : 'm';

  const finishTop = getEffectiveFinishHeightM(room.ceilingHeightM);
  const hasCeilingCap = finishTop !== 'full';
  const beamGeom = computeBeamGeometry(room.beams, room.ceilingHeightM, unit);
  const beamAreaSqm = beamGeom.netAreaSqm;

  const selectedWalls =
    p.selectedWallIds === 'all'
      ? room.walls
      : room.walls.filter((w) => p.selectedWallIds.includes(w.id));

  const rcWalls =
    p.wallStructure === 'drywall'
      ? []
      : p.wallStructure === 'rc'
        ? selectedWalls
        : selectedWalls.filter((w) => w.structure !== 'drywall');
  const drywallWalls =
    p.wallStructure === 'rc'
      ? []
      : p.wallStructure === 'drywall'
        ? selectedWalls
        : selectedWalls.filter((w) => w.structure === 'drywall');

  const hasRc = rcWalls.length > 0;
  const hasDrywall = drywallWalls.length > 0;
  const isMixed = hasRc && hasDrywall;
  const rcWallIds: string[] | 'all' = !hasDrywall ? p.selectedWallIds : rcWalls.map((w) => w.id);
  const drywallWallIds: string[] | 'all' = !hasRc
    ? p.selectedWallIds
    : drywallWalls.map((w) => w.id);
  const rcColumns = p.wallStructure === 'drywall' ? undefined : room.columns;

  let tileGeom = null;
  let paintGeom = null;
  let tileTopHeightM: number | 'full' = finishTop;

  if (p.finishMode === 'paint_full') {
    paintGeom = computeWallBandGeometry(
      room.walls,
      room.openings,
      p.selectedWallIds,
      0,
      finishTop,
      unit,
      rcColumns,
    );
  } else if (p.finishMode === 'tile_full') {
    tileTopHeightM = finishTop;
    tileGeom = computeWallBandGeometry(
      room.walls,
      room.openings,
      p.selectedWallIds,
      0,
      finishTop,
      unit,
      rcColumns,
    );
  } else {
    const rawSplit = safePositive(p.tileHeightM);
    const splitH = hasCeilingCap ? Math.min(rawSplit, finishTop) : rawSplit;
    tileTopHeightM = splitH;
    tileGeom = computeWallBandGeometry(
      room.walls,
      room.openings,
      p.selectedWallIds,
      0,
      splitH,
      unit,
      rcColumns,
    );
    paintGeom = computeWallBandGeometry(
      room.walls,
      room.openings,
      p.selectedWallIds,
      splitH,
      finishTop,
      unit,
      rcColumns,
    );
  }

  const tileAreaSqm = tileGeom?.netAreaSqm ?? 0;
  const wallPaintAreaSqm = paintGeom?.netAreaSqm ?? 0;
  const paintAreaSqm = wallPaintAreaSqm + (paintGeom ? beamAreaSqm : 0);
  const totalFinishNetSqm =
    tileAreaSqm +
    paintAreaSqm +
    (!paintGeom && hasRc && p.includePlaster ? beamAreaSqm : 0);
  const totalFinishGrossSqm =
    (tileGeom?.grossAreaSqm ?? 0) +
    (paintGeom?.grossAreaSqm ?? 0) +
    (paintGeom || (hasRc && p.includePlaster) ? beamAreaSqm : 0);
  const totalFinishDedSqm = (tileGeom?.deductionAreaSqm ?? 0) + (paintGeom?.deductionAreaSqm ?? 0);

  if (tileGeom?.deductionExceedsGross || paintGeom?.deductionExceedsGross) {
    warnings.push('洞口扣減面積大於牆面總面積，淨面積已歸零，請確認尺寸。');
  }
  const unassignedCount = Math.max(
    tileGeom?.unassignedOpeningsWarningCount ?? 0,
    paintGeom?.unassignedOpeningsWarningCount ?? 0,
  );
  if (unassignedCount > 0) {
    warnings.push(`有 ${unassignedCount} 筆洞口未指定所屬牆面，未計入局部牆面扣減。`);
  }

  const materials: MaterialLine[] = [];
  const stepTags: string[] = [];
  const formulaParts: string[] = [];
  let totalMortarVolumeM3 = 0;

  if (hasCeilingCap && room.ceilingHeightM) {
    formulaParts.push(
      `天花板 ${formatLength(room.ceilingHeightM, unit)}${unitLabel} → 裝修算至 ${formatLength(finishTop, unit)}${unitLabel}（+10cm）`,
    );
  }
  if (tileGeom) formulaParts.push(`貼磚區：${tileGeom.formulaText}`);
  if (paintGeom) formulaParts.push(`油漆區：${paintGeom.formulaText}`);
  if (beamAreaSqm > 0 && beamGeom.formulaText) {
    formulaParts.push(`無天花板含樑：${beamGeom.formulaText}`);
  }

  // 1. RC 粉刷打底（僅針對 RC 牆面＋無天花板樑面）
  if (hasRc && p.includePlaster) {
    const plasterTop = p.plasterToFullHeight ? 'full' : finishTop;
    const plasterGeom = computeWallBandGeometry(
      room.walls,
      room.openings,
      rcWallIds,
      0,
      plasterTop,
      unit,
      rcColumns,
    );
    const plasterAreaSqm = plasterGeom.netAreaSqm + beamAreaSqm;
    const thickCm = safePositive(p.plasterThicknessCm);
    const waste = safeNonNegative(p.plasterWasteRate);
    if (thickCm <= 0) warnings.push('粉刷打底厚度必須大於 0 cm。');

    const areaCm = plasterAreaSqm * thickCm;
    const volumeM3 = (areaCm / 100) * (1 + waste);
    totalMortarVolumeM3 += volumeM3;
    const heightHint = p.plasterToFullHeight ? '樓板全高' : hasCeilingCap ? '天花板+10cm' : '全高';
    const beamHint = beamAreaSqm > 0 ? '＋含樑' : '';
    stepTags.push(`粉刷打底(${formatNumber(thickCm, 1)}cm${beamHint})`);
    formulaParts.push(
      `打底(${heightHint}${beamHint})：${plasterGeom.formulaText}${beamAreaSqm > 0 ? ` ＋ 樑 ${formatNumber(beamAreaSqm, 2)} m²` : ''} → ${formatNumber(plasterAreaSqm, 2)} m² × ${formatNumber(thickCm, 1)}cm × (1+${formatNumber(waste * 100, 1)}%) = ${formatNumber(volumeM3, 3)} m³`,
    );

    if (p.plasterMortarMode === 'bagged') {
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
        formulaNote: `牆面打底(${heightHint}${beamHint}) ${formatNumber(plasterAreaSqm, 2)} m² × ${formatNumber(thickCm, 1)}cm × ${kgPerSqmPerCm}kg ÷ ${bagWeightKg}kg × (1 + ${formatNumber(waste * 100, 1)}%)`,
      });
    } else {
      const ratio = DEFAULT_GLOBAL_PRESETS.plaster.mixRatios[p.plasterMixRatio];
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
          formulaNote: `牆面打底(${heightHint}${beamHint}) ${formatNumber(plasterAreaSqm, 2)} m² × ${formatNumber(thickCm, 1)}cm × (1+${formatNumber(waste * 100, 1)}%) = ${formatNumber(volumeM3, 3)} m³ (${p.plasterMixRatio}) × ${ratio.cementBags} 包/m³`,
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
          formulaNote: `牆面打底(${heightHint}${beamHint}) ${formatNumber(plasterAreaSqm, 2)} m² × ${formatNumber(thickCm, 1)}cm × (1+${formatNumber(waste * 100, 1)}%) = ${formatNumber(volumeM3, 3)} m³ × ${ratio.sandM3}（約 ${approxSandBags} 袋）`,
        },
      );
    }
  }

  // 2. RC 粉光（油漆段，僅針對 RC 牆面＋無天花板樑面）
  const paintBandBottom =
    p.finishMode === 'tile_and_paint'
      ? hasCeilingCap
        ? Math.min(safePositive(p.tileHeightM), finishTop)
        : safePositive(p.tileHeightM)
      : 0;

  const rcPaintGeom =
    hasRc && paintGeom && hasDrywall
      ? computeWallBandGeometry(
          room.walls,
          room.openings,
          rcWallIds,
          paintBandBottom,
          finishTop,
          unit,
          rcColumns,
        )
      : null;

  const dryPaintGeom =
    hasDrywall && paintGeom && hasRc
      ? computeWallBandGeometry(
          room.walls,
          room.openings,
          drywallWallIds,
          paintBandBottom,
          finishTop,
          unit,
        )
      : null;

  const rcPaintAreaSqm = !hasRc || !paintGeom
    ? 0
    : rcPaintGeom
      ? rcPaintGeom.netAreaSqm + beamAreaSqm
      : paintAreaSqm;

  const drywallPaintAreaSqm = !hasDrywall || !paintGeom
    ? 0
    : dryPaintGeom
      ? dryPaintGeom.netAreaSqm
      : wallPaintAreaSqm;

  if (rcPaintGeom) {
    formulaParts.push(`RC油漆區：${rcPaintGeom.formulaText}`);
  }
  if (dryPaintGeom) {
    formulaParts.push(`輕隔間油漆區：${dryPaintGeom.formulaText}`);
  }

  if (hasRc && p.includeSkimCoat && paintGeom && rcPaintAreaSqm > 0) {
    const skimThickCm = safePositive(p.skimCoatThicknessCm);
    const waste = safeNonNegative(p.plasterWasteRate);
    if (skimThickCm <= 0) warnings.push('粉光厚度必須大於 0 cm。');

    const areaCm = rcPaintAreaSqm * skimThickCm;
    const skimVol = (areaCm / 100) * (1 + waste);
    totalMortarVolumeM3 += skimVol;
    stepTags.push('粉光');

    if (p.skimCoatMode === 'bagged') {
      const kgPerSqmPerCm = DEFAULT_GLOBAL_PRESETS.plaster.bagKgPerSqmPerCm;
      const bagWeightKg = DEFAULT_GLOBAL_PRESETS.plaster.bagWeightKg;
      const rawBags = (areaCm * kgPerSqmPerCm * (1 + waste)) / bagWeightKg;
      const specLabel = `${formatNumber(bagWeightKg, 0)}kg/包`;
      materials.push({
        aggregationKey: `水泥砂漿|袋裝粉光砂漿 (${formatNumber(bagWeightKg, 0)}kg)|${specLabel}|包`,
        category: '水泥砂漿',
        name: `袋裝粉光砂漿 (${formatNumber(bagWeightKg, 0)}kg)`,
        spec: specLabel,
        rawQty: rawBags,
        displayQty: roundByStrategy(rawBags, 'ceil_int'),
        unit: '包',
        rounding: 'ceil_int',
        formulaNote: `RC牆面粉光 ${formatNumber(rcPaintAreaSqm, 2)} m² × ${formatNumber(skimThickCm, 2)}cm`,
      });
    } else {
      const ratio = DEFAULT_GLOBAL_PRESETS.plaster.mixRatios['1:2'];
      const rawCement = skimVol * ratio.cementBags;
      const rawSand = skimVol * ratio.sandM3;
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
          formulaNote: `RC牆面粉光 ${formatNumber(rcPaintAreaSqm, 2)} m² × ${formatNumber(skimThickCm, 2)}cm × (1+${formatNumber(waste * 100, 1)}%) = ${formatNumber(skimVol, 3)} m³ (1:2) × ${ratio.cementBags} 包/m³`,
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
          formulaNote: `RC牆面粉光 ${formatNumber(rcPaintAreaSqm, 2)} m² × ${formatNumber(skimThickCm, 2)}cm × (1+${formatNumber(waste * 100, 1)}%) = ${formatNumber(skimVol, 3)} m³ × ${ratio.sandM3}（約 ${approxSandBags} 袋）`,
        },
      );
    }
  }

  // 3. 選配牆面防水（針對 RC 牆面）
  if (hasRc && p.includeWaterproof) {
    let wpRise: number | 'full' = 1.8;
    if (p.waterproofHeightMode === '180cm') {
      wpRise = 1.8;
    } else if (p.waterproofHeightMode === 'ceiling') {
      wpRise = room.ceilingHeightM && room.ceilingHeightM > 0 ? room.ceilingHeightM : 'full';
    } else if (p.waterproofHeightMode === 'full') {
      wpRise = 'full';
    } else {
      wpRise = safePositive(p.waterproofCustomHeightM) || 1.8;
    }

    const wpGeom = computeWaterproofWallRiseGeometry(
      room.walls,
      room.openings,
      rcWallIds,
      wpRise,
      unit,
      rcColumns,
    );
    const coats = Math.max(1, Math.round(safePositive(p.waterproofCoats) || 2));
    const wpCov = safePositive(p.waterproofCoverageSqmPerBucket);
    const wpWaste = safeNonNegative(p.waterproofWasteRate);
    const matName = WATERPROOF_MATERIAL_NAMES[p.waterproofMaterial];
    const rawBuckets = wpCov > 0 ? (wpGeom.netAreaSqm * coats * (1 + wpWaste)) / wpCov : 0;

    const wpHeightLabel =
      wpRise === 'full' ? '全高' : `${formatLength(wpRise, unit)}${unitLabel}`;
    stepTags.push(`防水(${wpHeightLabel})`);
    formulaParts.push(
      `牆面防水(${wpHeightLabel}) ${formatNumber(wpGeom.netAreaSqm, 2)} m² × ${coats} 道`,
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
      areaSqm: wpGeom.netAreaSqm,
      formulaNote: `牆面防水(${wpHeightLabel}) ${formatNumber(wpGeom.netAreaSqm, 2)} m² × ${coats} 道 × (1 + ${formatNumber(wpWaste * 100, 1)}%) ÷ ${formatNumber(wpCov, 1)} m²/桶`,
    });
  }

  // 4. 批土（RC 批土與輕隔間 AB膠批土分開計算）+ 底漆 + 油漆（油漆段）
  if (paintGeom && paintAreaSqm > 0) {
    const puttyCov = safePositive(p.puttyCoverageSqmPerBucket);

    if (hasRc && p.includePutty && rcPaintAreaSqm > 0) {
      const rawPutty = puttyCov > 0 ? rcPaintAreaSqm / puttyCov : 0;
      stepTags.push(isMixed ? 'RC批土' : '批土');
      materials.push({
        aggregationKey: '油漆輔材|批土 (20kg)|20kg/桶|桶',
        category: '油漆輔材',
        name: '批土 (20kg)',
        spec: '20kg/桶',
        rawQty: rawPutty,
        displayQty: roundByStrategy(rawPutty, 'ceil_int'),
        unit: '桶',
        rounding: 'ceil_int',
        formulaNote: `RC牆面批土 ${formatNumber(rcPaintAreaSqm, 2)} m² ÷ ${formatNumber(puttyCov, 1)} m²/桶`,
      });
    }

    if (hasDrywall && p.includeAbGlue && drywallPaintAreaSqm > 0) {
      const rawAbPutty = puttyCov > 0 ? drywallPaintAreaSqm / puttyCov : 0;
      stepTags.push('AB膠批土');
      formulaParts.push(
        `輕隔間AB膠批土 ${formatNumber(drywallPaintAreaSqm, 2)} m² ÷ ${formatNumber(puttyCov, 1)} m²/桶`,
      );
      materials.push({
        aggregationKey: '油漆輔材|AB膠批土 (20kg)|20kg/桶|桶',
        category: '油漆輔材',
        name: 'AB膠批土 (20kg)',
        spec: '20kg/桶',
        rawQty: rawAbPutty,
        displayQty: roundByStrategy(rawAbPutty, 'ceil_int'),
        unit: '桶',
        rounding: 'ceil_int',
        formulaNote: `輕隔間AB膠批土 ${formatNumber(drywallPaintAreaSqm, 2)} m² ÷ ${formatNumber(puttyCov, 1)} m²/桶`,
      });
    }

    if (p.includePrimer) {
      const primerCov = safePositive(p.primerCoverageSqmPerBucket);
      const bucketLabel = p.paintBucketSize === '5gal' ? '5加侖大桶' : '1加侖桶';
      const rawPrimer =
        primerCov > 0 ? (paintAreaSqm * (1 + safeNonNegative(p.paintWasteRate))) / primerCov : 0;
      materials.push({
        aggregationKey: `油漆輔材|封閉底漆|${bucketLabel}|桶`,
        category: '油漆輔材',
        name: `封閉底漆（${bucketLabel}）`,
        spec: `${bucketLabel}（1道）`,
        rawQty: rawPrimer,
        displayQty: roundByStrategy(rawPrimer, 'ceil_int'),
        unit: '桶',
        rounding: 'ceil_int',
        formulaNote: `牆面底漆 ${formatNumber(paintAreaSqm, 2)} m² × 1 道 ÷ ${formatNumber(primerCov, 1)} m²/桶`,
      });
    }

    if (p.includePaint) {
      const coats = Math.max(1, Math.round(safePositive(p.paintCoats) || 2));
      const waste = safeNonNegative(p.paintWasteRate);
      const cov = safePositive(p.paintCoverageSqmPerBucket);
      const catLabel = PAINT_CATEGORY_LABELS[p.paintType];
      const colorTrimmed = p.paintColorName.trim();
      const bucketLabel = p.paintBucketSize === '5gal' ? '5加侖大桶' : '1加侖桶';
      const paintDisplayName = colorTrimmed
        ? `${catLabel}（${colorTrimmed}・${bucketLabel}）`
        : `${catLabel}（${bucketLabel}）`;
      const rawBuckets = cov > 0 ? (paintAreaSqm * coats * (1 + waste)) / cov : 0;
      stepTags.push(catLabel);
      materials.push({
        aggregationKey: `油漆|${catLabel}|${colorTrimmed}|${bucketLabel}|桶`,
        category: '油漆',
        name: paintDisplayName,
        spec: `${bucketLabel}（單道 ${formatNumber(cov, 1)} m²）`,
        rawQty: rawBuckets,
        displayQty: roundByStrategy(rawBuckets, 'ceil_int'),
        unit: '桶',
        rounding: 'ceil_int',
        formulaNote: `牆面油漆 ${formatNumber(paintAreaSqm, 2)} m² × ${coats} 道 × (1 + ${formatNumber(waste * 100, 1)}%) ÷ ${formatNumber(cov, 1)} m²/桶`,
      });
    }
  }

  // 6. 牆面貼磚（貼磚段）
  if (tileGeom && tileAreaSqm > 0 && p.includeTile) {
    const spec = p.tileSpec;
    const tileW = safePositive(spec.tileWidthCm);
    const tileH = safePositive(spec.tileHeightCm);
    const tileWaste = safeNonNegative(spec.wasteRate);
    if (tileW <= 0 || tileH <= 0) {
      warnings.push('壁磚長寬尺寸必須大於 0 cm，片數已暫時歸零。');
    }
    const singleTileSqm = (tileW / 100) * (tileH / 100);
    const rawPieces = singleTileSqm > 0 ? (tileAreaSqm / singleTileSqm) * (1 + tileWaste) : 0;
    const displayPieces = roundByStrategy(rawPieces, 'ceil_int');
    const sizeLabel = `${formatNumber(tileW, 1)}×${formatNumber(tileH, 1)}`;
    const brandModel = formatBrandModel(spec.brandName, spec.modelName);
    const displayName = brandModel ? `${sizeLabel} 壁磚（${brandModel}）` : `${sizeLabel} 壁磚`;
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
      aggregationKey: `tile|wall|${sizeLabel}|${brandModel}`,
      category: '磁磚',
      name: displayName,
      spec: `${sizeLabel} cm`,
      rawQty: rawPieces,
      displayQty: displayPieces,
      unit: '片',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(tileAreaSqm, 2)} m² ÷ ${formatNumber(singleTileSqm, 4)} m²/片 × (1 + ${formatNumber(tileWaste * 100, 1)}%)${boxHint}`,
      tileMeta: {
        placement: 'wall',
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
      const rawAdh = cov > 0 ? (tileAreaSqm * (1 + adhWaste)) / cov : 0;
      materials.push({
        aggregationKey: '黏著材|益膠泥 (25kg)|25kg/包|包',
        category: '黏著材',
        name: '益膠泥 (25kg)',
        spec: '25kg/包',
        rawQty: rawAdh,
        displayQty: roundByStrategy(rawAdh, 'ceil_int'),
        unit: '包',
        rounding: 'ceil_int',
        formulaNote: `牆面貼磚 ${formatNumber(tileAreaSqm, 2)} m² × (1 + ${formatNumber(adhWaste * 100, 1)}%) ÷ ${formatNumber(cov, 1)} m²/包`,
      });
    }

    if (p.includeGrout) {
      const groutCov = safePositive(p.groutCoverageSqmPerBag);
      const rawGrout = groutCov > 0 ? tileAreaSqm / groutCov : 0;
      materials.push({
        aggregationKey: '填縫材|填縫劑 (2kg)|2kg/包|包',
        category: '填縫材',
        name: '填縫劑 (2kg)',
        spec: '2kg/包',
        rawQty: rawGrout,
        displayQty: roundByStrategy(rawGrout, 'ceil_int'),
        unit: '包',
        rounding: 'ceil_int',
        formulaNote: `牆面貼磚 ${formatNumber(tileAreaSqm, 2)} m² ÷ ${formatNumber(groutCov, 1)} m²/包`,
      });
    }

    if (p.includeMetalTrim) {
      const trimGeom = computeWallTileMetalTrimGeometry(
        room.walls,
        room.openings,
        room.columns,
        p.selectedWallIds,
        tileTopHeightM,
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
      stepTags.push('金屬收邊條');
      formulaParts.push(trimGeom.formulaText);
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
    }
  }

  const structLabel = isMixed ? 'RC＋輕隔間' : hasDrywall && !hasRc ? '輕隔間' : 'RC';
  const modeLabel =
    p.finishMode === 'paint_full'
      ? '整面油漆'
      : p.finishMode === 'tile_full'
        ? '整面貼磚'
        : `貼磚${formatLength(p.tileHeightM, unit)}${unitLabel}＋上半油漆`;

  const autoTitle = `牆面工程・${structLabel}${modeLabel}（${stepTags.join('＋') || '未勾選工序'}）`;

  return {
    workItemId: item.id,
    type: 'wall_finish',
    title: item.label?.trim() || autoTitle,
    grossAreaSqm: totalFinishGrossSqm,
    deductionAreaSqm: totalFinishDedSqm,
    netAreaSqm: totalFinishNetSqm,
    netPing: toPing(totalFinishNetSqm),
    volumeM3: totalMortarVolumeM3 > 0 ? totalMortarVolumeM3 : undefined,
    formulaText: formulaParts.join('；'),
    materials,
    deductionExceedsGross: Boolean(
      tileGeom?.deductionExceedsGross || paintGeom?.deductionExceedsGross,
    ),
    unassignedOpeningsWarningCount: unassignedCount,
    warnings,
  };
}
