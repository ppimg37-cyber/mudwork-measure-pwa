import type {
  GlobalPresets,
  TilePattern,
  TileSpec,
  WorkItemParams,
  WorkItemType,
} from './types';

export const PING_PER_SQM = 0.3025;
export const DEFAULT_OPENING_WATERPROOF_BAND_M = 0.3;

export const WORK_ITEM_LABELS: Record<WorkItemType, string> = {
  brick: '砌磚',
  plaster: '粉刷打底',
  tile: '貼磁磚',
  concrete: '地坪墊高／澆置',
  waterproof: '防水塗佈',
  stair_plaster: '樓梯粉刷打底',
  stair_tile: '樓梯貼磁磚',
  paint: '粉光／油漆塗刷',
  wall_finish: '牆面工程',
  floor_tile_system: '地坪貼磚工程',
  window_waterproof: '窗框防水',
};

export const WATERPROOF_MATERIAL_NAMES = {
  elastic_cement: '彈性水泥／防水材 (20kg)',
  pu: 'PU 防水材 (20kg)',
} as const;

export const DEFAULT_GLOBAL_PRESETS: GlobalPresets = {
  defaultUnit: 'cm',
  brick: {
    halfBrickPerSqm: 68,
    halfBrickMortarPerSqm: 0.025,
    halfBrickBagPerSqm: 1.6,
    fullBrickPerSqm: 136,
    fullBrickMortarPerSqm: 0.055,
    fullBrickBagPerSqm: 3.2,
    lightBrickPerSqm: 8.33,
    lightBrickAdhesivePerSqm: 0.25,
    wasteRate: 0.05,
  },
  plaster: {
    wallThicknessCm: 1.5,
    floorThicknessCm: 3.0,
    wasteRate: 0.05,
    mixRatios: {
      '1:2': { cementBags: 12.5, sandM3: 0.95 },
      '1:3': { cementBags: 10.0, sandM3: 1.05 },
      '1:4': { cementBags: 8.0, sandM3: 1.1 },
    },
    bagKgPerSqmPerCm: 18,
    bagWeightKg: 25,
    sandBagsPerM3: 35,
  },
  tile: {
    standardWasteRate: 0.05,
    largeWasteRate: 0.08,
    staggerWasteRate: 0.1,
    diagonalWasteRate: 0.15,
    adhesiveStandardCoverage: 4.0,
    adhesiveLargeCoverage: 3.0,
    adhesiveWasteRate: 0.05,
    groutCoverage: 10.0,
  },
  concrete: {
    defaultThicknessCm: 5,
    wasteRate: 0.05,
    readyMixStepM3: 0.5,
    mix124: {
      cementBags: 6.5,
      sandM3: 0.45,
      gravelM3: 0.9,
    },
  },
  waterproof: {
    defaultRiseHeightCm: 180,
    defaultCoats: 2,
    coveragePerBucketPerCoat: 15,
    wasteRate: 0.05,
    meshRollSqm: 50,
    meshWasteRate: 0.05,
    tapeRollM: 50,
    tapeWasteRate: 0.05,
  },
  stair: {
    defaultFloorHeightCm: 320,
    defaultWidthCm: 110,
    defaultTreadCm: 28,
    defaultRiserCm: 18,
    defaultWaistCm: 15,
    tileWasteRate: 0.12,
    nosingLengthM: 2.4,
    nosingWasteRate: 0.05,
  },
  paint: {
    defaultCoats: 2,
    cement1GalCoverage: 36,
    latex1GalCoverage: 34,
    exterior1GalCoverage: 20,
    wasteRate: 0.05,
    puttyCoverage: 25,
    primer1GalCoverage: 40,
  },
};

/**
 * Straight-lay waste uses large-tile rate (8%) only when BOTH sides >= 60 cm (e.g. 60x60, 60x120).
 * 30x60 and 15x90 remain at standard 5%.
 */
export function isLargeTileForWaste(widthCm: number, heightCm: number): boolean {
  return widthCm >= 60 && heightCm >= 60;
}

/**
 * Adhesive coverage drops to 3.0 m2/bag (double-buttering) when EITHER side >= 60 cm
 * (includes 30x60, 15x90, 60x60, 60x120).
 */
export function isLargeTileForAdhesive(widthCm: number, heightCm: number): boolean {
  return widthCm >= 60 || heightCm >= 60;
}

export function getRecommendedTileWasteRate(
  widthCm: number,
  heightCm: number,
  pattern: TilePattern,
  presets: GlobalPresets = DEFAULT_GLOBAL_PRESETS,
): number {
  if (pattern === 'stagger') return presets.tile.staggerWasteRate;
  if (pattern === 'diagonal') return presets.tile.diagonalWasteRate;
  return isLargeTileForWaste(widthCm, heightCm)
    ? presets.tile.largeWasteRate
    : presets.tile.standardWasteRate;
}

export function getRecommendedAdhesiveCoverage(
  widthCm: number,
  heightCm: number,
  presets: GlobalPresets = DEFAULT_GLOBAL_PRESETS,
): number {
  return isLargeTileForAdhesive(widthCm, heightCm)
    ? presets.tile.adhesiveLargeCoverage
    : presets.tile.adhesiveStandardCoverage;
}

export function createDefaultFloorTileSpec(
  presets: GlobalPresets = DEFAULT_GLOBAL_PRESETS,
): TileSpec {
  const defaultW = 30;
  const defaultH = 30;
  return {
    brandName: '',
    modelName: '',
    tileWidthCm: defaultW,
    tileHeightCm: defaultH,
    piecesPerBox: undefined,
    pattern: 'straight',
    wasteRate: getRecommendedTileWasteRate(defaultW, defaultH, 'straight', presets),
    adhesiveCoverageSqmPerBag: getRecommendedAdhesiveCoverage(defaultW, defaultH, presets),
  };
}

export function createDefaultWorkItemParams(
  type: WorkItemType,
  presets: GlobalPresets = DEFAULT_GLOBAL_PRESETS,
): WorkItemParams {
  const p = structuredClone(presets);
  switch (type) {
    case 'brick':
      return {
        type: 'brick',
        selectedWallIds: 'all',
        brickType: 'red_half',
        bricksPerSqm: p.brick.halfBrickPerSqm,
        mortarMode: 'self_mix',
        mortarM3PerSqm: p.brick.halfBrickMortarPerSqm,
        baggedMortarBagsPerSqm: p.brick.halfBrickBagPerSqm,
        mixRatio: '1:3',
        wasteRate: p.brick.wasteRate,
      };
    case 'plaster':
      return {
        type: 'plaster',
        surfaceTarget: 'wall',
        selectedWallIds: 'all',
        selectedFloorIds: 'all',
        doubleSided: false,
        thicknessCm: p.plaster.wallThicknessCm,
        floorThicknessCm: p.plaster.floorThicknessCm,
        mortarMode: 'self_mix',
        mixRatio: '1:3',
        bagKgPerSqmPerCm: p.plaster.bagKgPerSqmPerCm,
        bagWeightKg: p.plaster.bagWeightKg,
        wasteRate: p.plaster.wasteRate,
      };
    case 'tile': {
      const defaultW = 30;
      const defaultH = 60;
      return {
        type: 'tile',
        placement: 'wall',
        selectedWallIds: 'all',
        selectedFloorIds: 'all',
        wallHeightLimitM: 'full',
        brandName: '',
        modelName: '',
        tileWidthCm: defaultW,
        tileHeightCm: defaultH,
        piecesPerBox: undefined,
        pattern: 'straight',
        wasteRate: getRecommendedTileWasteRate(defaultW, defaultH, 'straight', p),
        sameTileForFloor: false,
        floorTile: createDefaultFloorTileSpec(p),
        includeAdhesive: true,
        adhesiveCoverageSqmPerBag: getRecommendedAdhesiveCoverage(defaultW, defaultH, p),
        adhesiveWasteRate: p.tile.adhesiveWasteRate,
        includeGrout: true,
        groutCoverageSqmPerBag: p.tile.groutCoverage,
        includeFloorBed: false,
        floorBedThicknessCm: p.plaster.floorThicknessCm,
        floorBedMortarMode: 'self_mix',
        floorBedMixRatio: '1:3',
        floorBedWasteRate: p.plaster.wasteRate,
        includeMetalTrim: false,
        metalTrimIncludeDoors: true,
        metalTrimIncludeWindows: true,
        metalTrimIncludeColumns: true,
        metalTrimExtraLengthM: 0,
        metalTrimWasteRate: 0.05,
      };
    }
    case 'concrete':
      return {
        type: 'concrete',
        selectedFloorIds: 'all',
        thicknessMode: 'fixed',
        thicknessCm: p.concrete.defaultThicknessCm,
        minThicknessCm: 3,
        maxThicknessCm: 7,
        wasteRate: p.concrete.wasteRate,
        materialMode: 'ready_mix',
        readyMixStepM3: p.concrete.readyMixStepM3,
      };
    case 'waterproof':
      return {
        type: 'waterproof',
        includeFloor: true,
        includeWall: true,
        includeOpeningFrames: true,
        selectedFloorIds: 'all',
        selectedWallIds: 'all',
        riseHeightM: p.waterproof.defaultRiseHeightCm / 100,
        coats: p.waterproof.defaultCoats,
        materialName: '彈性水泥／防水材 (20kg)',
        coverageSqmPerBucketPerCoat: p.waterproof.coveragePerBucketPerCoat,
        wasteRate: p.waterproof.wasteRate,
        includeMesh: false,
        meshRollSqm: p.waterproof.meshRollSqm,
        meshWasteRate: p.waterproof.meshWasteRate,
        includeCornerTape: false,
        tapeRollM: p.waterproof.tapeRollM,
        tapeWasteRate: p.waterproof.tapeWasteRate,
      };
    case 'stair_plaster':
      return {
        type: 'stair_plaster',
        includeTreadRiser: true,
        includeLandingTop: true,
        includeSoffit: true,
        includeLandingBottom: true,
        sideFaces: 1,
        includeUnderWall: false,
        includeStairwellWalls: false,
        selectedWallIds: 'all',
        thicknessCm: p.plaster.wallThicknessCm,
        mortarMode: 'self_mix',
        mixRatio: '1:3',
        bagKgPerSqmPerCm: p.plaster.bagKgPerSqmPerCm,
        bagWeightKg: p.plaster.bagWeightKg,
        wasteRate: p.plaster.wasteRate,
      };
    case 'stair_tile':
      return {
        type: 'stair_tile',
        calcMode: 'area',
        includeTreadRiser: true,
        includeLandingTop: true,
        sideFaces: 0,
        includeStairwellWalls: false,
        selectedWallIds: 'all',
        wallHeightLimitM: 'full',
        brandName: '',
        modelName: '',
        tileWidthCm: 30,
        tileHeightCm: 60,
        piecesPerBox: undefined,
        pattern: 'straight',
        wasteRate: p.stair.tileWasteRate,
        adhesiveCoverageSqmPerBag: getRecommendedAdhesiveCoverage(30, 60, p),
        sameTileForRiser: true,
        riserTile: {
          brandName: '',
          modelName: '',
          tileWidthCm: 20,
          tileHeightCm: 60,
          piecesPerBox: undefined,
          pattern: 'straight',
          wasteRate: p.stair.tileWasteRate,
          adhesiveCoverageSqmPerBag: getRecommendedAdhesiveCoverage(20, 60, p),
        },
        includeAdhesive: true,
        adhesiveWasteRate: p.tile.adhesiveWasteRate,
        includeGrout: true,
        groutCoverageSqmPerBag: p.tile.groutCoverage,
        includeNosing: true,
        nosingLengthPerPieceM: p.stair.nosingLengthM,
        nosingWasteRate: p.stair.nosingWasteRate,
      };
    case 'paint':
      return {
        type: 'paint',
        includeWalls: true,
        selectedWallIds: 'all',
        wallStartHeightM: 0,
        includeCeiling: false,
        selectedFloorIds: 'all',
        includeStairSoffit: false,
        stairSideFaces: 0,
        includeStairUnderWall: false,
        paintType: 'cement',
        colorName: '百合白',
        bucketSize: '1gal',
        coverageSqmPerBucketPerCoat: p.paint.cement1GalCoverage,
        coats: p.paint.defaultCoats,
        wasteRate: p.paint.wasteRate,
        includePutty: true,
        puttyCoverageSqmPerBucket: p.paint.puttyCoverage,
        includePrimer: false,
        primerCoverageSqmPerBucket: p.paint.primer1GalCoverage,
        includeSkimCoat: false,
        skimCoatThicknessCm: 0.4,
        skimCoatMode: 'self_mix',
      };
    case 'wall_finish': {
      const defaultW = 30;
      const defaultH = 60;
      return {
        type: 'wall_finish',
        selectedWallIds: 'all',
        finishMode: 'paint_full',
        wallStructure: 'rc',
        tileHeightM: 1.8,
        plasterToFullHeight: false,
        includePlaster: true,
        plasterThicknessCm: p.plaster.wallThicknessCm,
        plasterMortarMode: 'self_mix',
        plasterMixRatio: '1:3',
        plasterWasteRate: p.plaster.wasteRate,
        includeSkimCoat: true,
        skimCoatThicknessCm: 0.4,
        skimCoatMode: 'self_mix',
        includeAbGlue: false,
        abGlueJointSpacingCm: 120,
        abGlueCoverageMPerSet: 30,
        abGlueWasteRate: 0.05,
        includeWaterproof: false,
        waterproofHeightMode: '180cm',
        waterproofCustomHeightM: 1.8,
        waterproofMaterial: 'elastic_cement',
        waterproofCoats: p.waterproof.defaultCoats,
        waterproofCoverageSqmPerBucket: p.waterproof.coveragePerBucketPerCoat,
        waterproofWasteRate: p.waterproof.wasteRate,
        includePutty: true,
        puttyCoverageSqmPerBucket: p.paint.puttyCoverage,
        includePaint: true,
        paintType: 'cement',
        paintColorName: '百合白',
        paintBucketSize: '1gal',
        paintCoverageSqmPerBucket: p.paint.cement1GalCoverage,
        paintCoats: p.paint.defaultCoats,
        paintWasteRate: p.paint.wasteRate,
        includePrimer: false,
        primerCoverageSqmPerBucket: p.paint.primer1GalCoverage,
        includeTile: false,
        tileSpec: {
          brandName: '',
          modelName: '',
          tileWidthCm: defaultW,
          tileHeightCm: defaultH,
          piecesPerBox: undefined,
          pattern: 'straight',
          wasteRate: getRecommendedTileWasteRate(defaultW, defaultH, 'straight', p),
          adhesiveCoverageSqmPerBag: getRecommendedAdhesiveCoverage(defaultW, defaultH, p),
        },
        includeAdhesive: true,
        adhesiveWasteRate: p.tile.adhesiveWasteRate,
        includeGrout: true,
        groutCoverageSqmPerBag: p.tile.groutCoverage,
        includeMetalTrim: false,
        metalTrimIncludeDoors: true,
        metalTrimIncludeWindows: true,
        metalTrimIncludeColumns: true,
        metalTrimExtraLengthM: 0,
        metalTrimWasteRate: 0.05,
      };
    }
    case 'floor_tile_system': {
      const floorSpec = createDefaultFloorTileSpec(p);
      return {
        type: 'floor_tile_system',
        selectedFloorIds: 'all',
        selectedWallIds: 'all',
        bedMethod: 'hard',
        includeWaterproof: false,
        waterproofMaterial: 'elastic_cement',
        waterproofRiseHeightM: 0.3,
        waterproofCoats: p.waterproof.defaultCoats,
        waterproofCoverageSqmPerBucket: p.waterproof.coveragePerBucketPerCoat,
        waterproofWasteRate: p.waterproof.wasteRate,
        includeCornerTape: false,
        tapeRollM: p.waterproof.tapeRollM,
        tapeWasteRate: p.waterproof.tapeWasteRate,
        includeBed: true,
        bedThicknessCm: 3.0,
        bedMortarMode: 'self_mix',
        bedMixRatio: '1:3',
        bedWasteRate: p.plaster.wasteRate,
        includeTile: true,
        tileSpec: floorSpec,
        includeAdhesive: true,
        adhesiveWasteRate: p.tile.adhesiveWasteRate,
        includeGrout: true,
        groutCoverageSqmPerBag: p.tile.groutCoverage,
      };
    }
    case 'window_waterproof':
      return {
        type: 'window_waterproof',
        selectedWallIds: 'all',
        waterproofMaterial: 'elastic_cement',
        coats: p.waterproof.defaultCoats,
        coverageSqmPerBucketPerCoat: p.waterproof.coveragePerBucketPerCoat,
        wasteRate: p.waterproof.wasteRate,
        includeCornerTape: false,
        tapeRollM: p.waterproof.tapeRollM,
        tapeWasteRate: p.waterproof.tapeWasteRate,
      };
  }
}
