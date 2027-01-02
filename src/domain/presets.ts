import type {
  GlobalPresets,
  TilePattern,
  TileSpec,
  WorkItemParams,
  WorkItemType,
} from './types';

export const PING_PER_SQM = 0.3025;

export const WORK_ITEM_LABELS: Record<WorkItemType, string> = {
  brick: '砌磚',
  plaster: '粉刷打底／粉光',
  tile: '貼磁磚',
  concrete: '地坪墊高／澆置',
  waterproof: '防水塗佈',
};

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
  }
}
