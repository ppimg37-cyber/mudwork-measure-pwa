import {
  createDefaultWorkItemParams,
  getRecommendedAdhesiveCoverage,
  getRecommendedTileWasteRate,
} from './presets';
import type { GlobalPresets, Room, WallSurface, WorkItem } from './types';

function cleanWallIds(
  selectedWallIds: string[] | 'all',
  validWallIds: Set<string>,
): string[] | 'all' {
  if (selectedWallIds === 'all') return 'all';
  const filtered = selectedWallIds.filter((id) => validWallIds.has(id));
  if (filtered.length === 0 || filtered.length === validWallIds.size) {
    return 'all';
  }
  return filtered;
}

/**
 * Reconciles opening.wallId and every work item's selectedWallIds whenever a room's walls
 * are replaced (e.g. rectangular quick-build) or removed, preventing silent calculation drift.
 */
export function reconcileRoomWallReferences(room: Room, nextWalls: WallSurface[]): Room {
  const validWallIds = new Set(nextWalls.map((w) => w.id));

  const nextOpenings = room.openings.map((o) => {
    if (o.wallId === 'all_walls' || validWallIds.has(o.wallId)) return o;
    return { ...o, wallId: 'all_walls' as const };
  });

  const nextWorkItems = room.workItems.map((wi): WorkItem => {
    const p = wi.params;
    switch (p.type) {
      case 'brick':
        return {
          ...wi,
          params: { ...p, selectedWallIds: cleanWallIds(p.selectedWallIds, validWallIds) },
        };
      case 'plaster':
        return {
          ...wi,
          params: { ...p, selectedWallIds: cleanWallIds(p.selectedWallIds, validWallIds) },
        };
      case 'tile':
        return {
          ...wi,
          params: { ...p, selectedWallIds: cleanWallIds(p.selectedWallIds, validWallIds) },
        };
      case 'waterproof':
        return {
          ...wi,
          params: { ...p, selectedWallIds: cleanWallIds(p.selectedWallIds, validWallIds) },
        };
      case 'stair_plaster':
        return {
          ...wi,
          params: { ...p, selectedWallIds: cleanWallIds(p.selectedWallIds, validWallIds) },
        };
      case 'stair_tile':
        return {
          ...wi,
          params: { ...p, selectedWallIds: cleanWallIds(p.selectedWallIds, validWallIds) },
        };
      case 'paint':
        return {
          ...wi,
          params: { ...p, selectedWallIds: cleanWallIds(p.selectedWallIds, validWallIds) },
        };
      case 'wall_finish':
        return {
          ...wi,
          params: { ...p, selectedWallIds: cleanWallIds(p.selectedWallIds, validWallIds) },
        };
      case 'floor_tile_system':
        return {
          ...wi,
          params: { ...p, selectedWallIds: cleanWallIds(p.selectedWallIds, validWallIds) },
        };
      case 'window_waterproof':
        return {
          ...wi,
          params: { ...p, selectedWallIds: cleanWallIds(p.selectedWallIds, validWallIds) },
        };
      case 'concrete':
        return wi;
    }
  });

  return {
    ...room,
    walls: nextWalls,
    openings: nextOpenings,
    workItems: nextWorkItems,
  };
}

/**
 * Re-applies current GlobalPresets rates/coverages to an existing work item while preserving
 * user-entered identity fields (modelName, tile dimensions, piecesPerBox, selected surfaces).
 */
export function applyGlobalPresetsPreservingIdentity(
  workItem: WorkItem,
  presets: GlobalPresets,
): WorkItem {
  const fresh = createDefaultWorkItemParams(workItem.type, presets);
  const prev = workItem.params;

  if (prev.type === 'brick' && fresh.type === 'brick') {
    const bp = presets.brick;
    const perSqm =
      prev.brickType === 'red_full'
        ? bp.fullBrickPerSqm
        : prev.brickType === 'light_brick'
          ? bp.lightBrickPerSqm
          : prev.brickType === 'custom'
            ? prev.bricksPerSqm
            : bp.halfBrickPerSqm;
    const mortarM3 =
      prev.brickType === 'red_full' ? bp.fullBrickMortarPerSqm : bp.halfBrickMortarPerSqm;
    const bagPerSqm =
      prev.brickType === 'red_full'
        ? bp.fullBrickBagPerSqm
        : prev.brickType === 'light_brick'
          ? bp.lightBrickAdhesivePerSqm
          : bp.halfBrickBagPerSqm;
    return {
      ...workItem,
      params: {
        ...prev,
        bricksPerSqm: perSqm,
        mortarM3PerSqm: mortarM3,
        baggedMortarBagsPerSqm: bagPerSqm,
        wasteRate: bp.wasteRate,
      },
    };
  }

  if (prev.type === 'plaster' && fresh.type === 'plaster') {
    return {
      ...workItem,
      params: {
        ...prev,
        thicknessCm:
          prev.surfaceTarget === 'floor'
            ? presets.plaster.floorThicknessCm
            : presets.plaster.wallThicknessCm,
        floorThicknessCm: presets.plaster.floorThicknessCm,
        bagKgPerSqmPerCm: presets.plaster.bagKgPerSqmPerCm,
        bagWeightKg: presets.plaster.bagWeightKg,
        wasteRate: presets.plaster.wasteRate,
      },
    };
  }

  if (prev.type === 'tile' && fresh.type === 'tile') {
    const updatedFloorTile = prev.floorTile
      ? {
          ...prev.floorTile,
          wasteRate: getRecommendedTileWasteRate(
            prev.floorTile.tileWidthCm,
            prev.floorTile.tileHeightCm,
            prev.floorTile.pattern,
            presets,
          ),
          adhesiveCoverageSqmPerBag: getRecommendedAdhesiveCoverage(
            prev.floorTile.tileWidthCm,
            prev.floorTile.tileHeightCm,
            presets,
          ),
        }
      : undefined;
    return {
      ...workItem,
      params: {
        ...prev,
        wasteRate: getRecommendedTileWasteRate(
          prev.tileWidthCm,
          prev.tileHeightCm,
          prev.pattern,
          presets,
        ),
        adhesiveCoverageSqmPerBag: getRecommendedAdhesiveCoverage(
          prev.tileWidthCm,
          prev.tileHeightCm,
          presets,
        ),
        floorTile: updatedFloorTile,
        adhesiveWasteRate: presets.tile.adhesiveWasteRate,
        groutCoverageSqmPerBag: presets.tile.groutCoverage,
      },
    };
  }

  if (prev.type === 'concrete' && fresh.type === 'concrete') {
    return {
      ...workItem,
      params: {
        ...prev,
        thicknessCm: presets.concrete.defaultThicknessCm,
        wasteRate: presets.concrete.wasteRate,
        readyMixStepM3: presets.concrete.readyMixStepM3,
      },
    };
  }

  if (prev.type === 'waterproof' && fresh.type === 'waterproof') {
    return {
      ...workItem,
      params: {
        ...prev,
        coats: presets.waterproof.defaultCoats,
        coverageSqmPerBucketPerCoat: presets.waterproof.coveragePerBucketPerCoat,
        wasteRate: presets.waterproof.wasteRate,
        meshRollSqm: presets.waterproof.meshRollSqm,
        meshWasteRate: presets.waterproof.meshWasteRate,
        tapeRollM: presets.waterproof.tapeRollM,
        tapeWasteRate: presets.waterproof.tapeWasteRate,
      },
    };
  }

  if (prev.type === 'stair_plaster' && fresh.type === 'stair_plaster') {
    return {
      ...workItem,
      params: {
        ...prev,
        thicknessCm: presets.plaster.wallThicknessCm,
        bagKgPerSqmPerCm: presets.plaster.bagKgPerSqmPerCm,
        bagWeightKg: presets.plaster.bagWeightKg,
        wasteRate: presets.plaster.wasteRate,
      },
    };
  }

  if (prev.type === 'stair_tile' && fresh.type === 'stair_tile') {
    return {
      ...workItem,
      params: {
        ...prev,
        wasteRate: presets.stair.tileWasteRate,
        adhesiveCoverageSqmPerBag: getRecommendedAdhesiveCoverage(
          prev.tileWidthCm,
          prev.tileHeightCm,
          presets,
        ),
        adhesiveWasteRate: presets.tile.adhesiveWasteRate,
        groutCoverageSqmPerBag: presets.tile.groutCoverage,
        nosingLengthPerPieceM: presets.stair.nosingLengthM,
        nosingWasteRate: presets.stair.nosingWasteRate,
      },
    };
  }

  if (prev.type === 'paint' && fresh.type === 'paint') {
    const base1Gal =
      prev.paintType === 'latex'
        ? presets.paint.latex1GalCoverage
        : prev.paintType === 'exterior_waterproof'
          ? presets.paint.exterior1GalCoverage
          : presets.paint.cement1GalCoverage;
    const mult = prev.bucketSize === '5gal' ? 5 : 1;
    return {
      ...workItem,
      params: {
        ...prev,
        coats: presets.paint.defaultCoats,
        coverageSqmPerBucketPerCoat: base1Gal * mult,
        wasteRate: presets.paint.wasteRate,
        puttyCoverageSqmPerBucket: presets.paint.puttyCoverage,
        primerCoverageSqmPerBucket: presets.paint.primer1GalCoverage * mult,
      },
    };
  }

  if (prev.type === 'wall_finish' && fresh.type === 'wall_finish') {
    const base1Gal =
      prev.paintType === 'latex'
        ? presets.paint.latex1GalCoverage
        : prev.paintType === 'exterior_waterproof'
          ? presets.paint.exterior1GalCoverage
          : presets.paint.cement1GalCoverage;
    const mult = prev.paintBucketSize === '5gal' ? 5 : 1;
    return {
      ...workItem,
      params: {
        ...prev,
        plasterThicknessCm: presets.plaster.wallThicknessCm,
        plasterWasteRate: presets.plaster.wasteRate,
        waterproofCoats: presets.waterproof.defaultCoats,
        waterproofCoverageSqmPerBucket: presets.waterproof.coveragePerBucketPerCoat,
        waterproofWasteRate: presets.waterproof.wasteRate,
        puttyCoverageSqmPerBucket: presets.paint.puttyCoverage,
        paintCoats: presets.paint.defaultCoats,
        paintCoverageSqmPerBucket: base1Gal * mult,
        paintWasteRate: presets.paint.wasteRate,
        primerCoverageSqmPerBucket: presets.paint.primer1GalCoverage * mult,
        tileSpec: {
          ...prev.tileSpec,
          wasteRate: getRecommendedTileWasteRate(
            prev.tileSpec.tileWidthCm,
            prev.tileSpec.tileHeightCm,
            prev.tileSpec.pattern,
            presets,
          ),
          adhesiveCoverageSqmPerBag: getRecommendedAdhesiveCoverage(
            prev.tileSpec.tileWidthCm,
            prev.tileSpec.tileHeightCm,
            presets,
          ),
        },
        adhesiveWasteRate: presets.tile.adhesiveWasteRate,
        groutCoverageSqmPerBag: presets.tile.groutCoverage,
      },
    };
  }

  if (prev.type === 'floor_tile_system' && fresh.type === 'floor_tile_system') {
    return {
      ...workItem,
      params: {
        ...prev,
        waterproofCoats: presets.waterproof.defaultCoats,
        waterproofCoverageSqmPerBucket: presets.waterproof.coveragePerBucketPerCoat,
        waterproofWasteRate: presets.waterproof.wasteRate,
        tapeRollM: presets.waterproof.tapeRollM,
        tapeWasteRate: presets.waterproof.tapeWasteRate,
        bedWasteRate: presets.plaster.wasteRate,
        tileSpec: {
          ...prev.tileSpec,
          wasteRate: getRecommendedTileWasteRate(
            prev.tileSpec.tileWidthCm,
            prev.tileSpec.tileHeightCm,
            prev.tileSpec.pattern,
            presets,
          ),
          adhesiveCoverageSqmPerBag: getRecommendedAdhesiveCoverage(
            prev.tileSpec.tileWidthCm,
            prev.tileSpec.tileHeightCm,
            presets,
          ),
        },
        adhesiveWasteRate: presets.tile.adhesiveWasteRate,
        groutCoverageSqmPerBag: presets.tile.groutCoverage,
      },
    };
  }

  if (prev.type === 'window_waterproof' && fresh.type === 'window_waterproof') {
    return {
      ...workItem,
      params: {
        ...prev,
        coats: presets.waterproof.defaultCoats,
        coverageSqmPerBucketPerCoat: presets.waterproof.coveragePerBucketPerCoat,
        wasteRate: presets.waterproof.wasteRate,
        tapeRollM: presets.waterproof.tapeRollM,
        tapeWasteRate: presets.waterproof.tapeWasteRate,
      },
    };
  }

  return { ...workItem, params: fresh };
}
