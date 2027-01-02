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

  return { ...workItem, params: fresh };
}
