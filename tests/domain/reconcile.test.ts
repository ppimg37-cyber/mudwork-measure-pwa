import { describe, it, expect } from 'vitest';
import {
  applyGlobalPresetsPreservingIdentity,
  reconcileRoomWallReferences,
} from '../../src/domain/roomHelpers';
import { createDefaultWorkItemParams, DEFAULT_GLOBAL_PRESETS } from '../../src/domain/presets';
import type { Room, WallSurface, WorkItem } from '../../src/domain/types';

describe('room wall reconciliation & preset reset preservation', () => {
  it('resets orphaned opening.wallId to all_walls and cleans dangling selectedWallIds on wall replacement', () => {
    const tileParams = createDefaultWorkItemParams('tile', DEFAULT_GLOBAL_PRESETS);
    if (tileParams.type !== 'tile') throw new Error('expected tile');
    const brickParams = createDefaultWorkItemParams('brick', DEFAULT_GLOBAL_PRESETS);
    if (brickParams.type !== 'brick') throw new Error('expected brick');

    const room: Room = {
      id: 'r1',
      name: '主浴',
      note: '',
      walls: [
        { id: 'old-w1', name: 'A牆', lengthM: 2, heightM: 2.6 },
        { id: 'old-w2', name: 'B牆', lengthM: 1.5, heightM: 2.6 },
      ],
      floors: [],
      openings: [
        {
          id: 'o1',
          type: 'window',
          name: '氣窗',
          widthM: 0.6,
          heightM: 0.9,
          count: 1,
          sillHeightM: 0.9,
          wallId: 'old-w2',
        },
      ],
      workItems: [
        {
          id: 'wi1',
          type: 'tile',
          enabled: true,
          params: { ...tileParams, selectedWallIds: ['old-w1'] },
        },
        {
          id: 'wi2',
          type: 'brick',
          enabled: true,
          params: { ...brickParams, selectedWallIds: ['old-w1', 'old-w2'] },
        },
      ],
    };

    const nextWalls: WallSurface[] = [
      { id: 'new-w1', name: 'A牆', lengthM: 2.4, heightM: 2.6 },
      { id: 'new-w2', name: 'B牆', lengthM: 1.8, heightM: 2.6 },
    ];

    const reconciled = reconcileRoomWallReferences(room, nextWalls);
    expect(reconciled.walls).toEqual(nextWalls);
    expect(reconciled.openings[0].wallId).toBe('all_walls');
    // Both items had only old wall IDs -> cleaned back to 'all' so net area does not silently drop to 0
    expect(reconciled.workItems[0].params.type === 'tile' && reconciled.workItems[0].params.selectedWallIds).toBe('all');
    expect(reconciled.workItems[1].params.type === 'brick' && reconciled.workItems[1].params.selectedWallIds).toBe('all');
  });

  it('preserves remaining valid selectedWallIds when removing a single wall', () => {
    const brickParams = createDefaultWorkItemParams('brick', DEFAULT_GLOBAL_PRESETS);
    if (brickParams.type !== 'brick') throw new Error('expected brick');
    const room: Room = {
      id: 'r1',
      name: '主浴',
      note: '',
      walls: [
        { id: 'w1', name: 'A', lengthM: 2, heightM: 2.6 },
        { id: 'w2', name: 'B', lengthM: 2, heightM: 2.6 },
      ],
      floors: [],
      openings: [],
      workItems: [
        {
          id: 'wi1',
          type: 'brick',
          enabled: true,
          params: { ...brickParams, selectedWallIds: ['w1', 'w2'] },
        },
      ],
    };

    const remaining: WallSurface[] = [{ id: 'w1', name: 'A', lengthM: 2, heightM: 2.6 }];
    const reconciled = reconcileRoomWallReferences(room, remaining);
    // Remaining selected ID covers all remaining walls -> normalized cleanly or keeps ['w1']
    const sel =
      reconciled.workItems[0].params.type === 'brick'
        ? reconciled.workItems[0].params.selectedWallIds
        : null;
    expect(sel === 'all' || (Array.isArray(sel) && sel.length === 1 && sel[0] === 'w1')).toBe(true);
  });

  it('preserves tile modelName, piecesPerBox, placement, and selectedWallIds when applying global presets', () => {
    const base = createDefaultWorkItemParams('tile', DEFAULT_GLOBAL_PRESETS);
    if (base.type !== 'tile') throw new Error('expected tile');
    const item: WorkItem = {
      id: 'wi-t',
      type: 'tile',
      enabled: true,
      params: {
        ...base,
        placement: 'floor',
        selectedWallIds: ['w1'],
        modelName: '冠軍霧灰',
        tileWidthCm: 60,
        tileHeightCm: 60,
        piecesPerBox: 4,
        wasteRate: 0.2,
      },
    };
    const customPresets = structuredClone(DEFAULT_GLOBAL_PRESETS);
    customPresets.tile.largeWasteRate = 0.09;
    customPresets.tile.adhesiveLargeCoverage = 2.8;

    const updated = applyGlobalPresetsPreservingIdentity(item, customPresets);
    if (updated.params.type !== 'tile') throw new Error('expected tile');
    expect(updated.params.placement).toBe('floor');
    expect(updated.params.modelName).toBe('冠軍霧灰');
    expect(updated.params.piecesPerBox).toBe(4);
    expect(updated.params.tileWidthCm).toBe(60);
    expect(updated.params.tileHeightCm).toBe(60);
    expect(updated.params.wasteRate).toBeCloseTo(0.09, 4);
    expect(updated.params.adhesiveCoverageSqmPerBag).toBeCloseTo(2.8, 4);
  });
});
