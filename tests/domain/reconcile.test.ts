import { describe, it, expect } from 'vitest';
import {
  applyGlobalPresetsPreservingIdentity,
  cloneRoomWithFreshIds,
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

  it('deep-clones a room to another floor with fresh IDs, remapped wall/floor references, and optional height override', () => {
    const wfBase = createDefaultWorkItemParams('wall_finish', DEFAULT_GLOBAL_PRESETS);
    if (wfBase.type !== 'wall_finish') throw new Error('expected wall_finish');
    const flBase = createDefaultWorkItemParams('floor_tile_system', DEFAULT_GLOBAL_PRESETS);
    if (flBase.type !== 'floor_tile_system') throw new Error('expected floor_tile_system');

    const srcRoom: Room = {
      id: 'room-1f',
      name: '1F主浴',
      note: '備註',
      floorLevel: '1F',
      floorClearHeightM: 3.2,
      ceilingHeightM: 2.5,
      walls: [
        { id: 'w-a', name: 'A牆', lengthM: 2.4, heightM: 3.2 },
        { id: 'w-b', name: 'B牆', lengthM: 1.8, heightM: 3.2 },
      ],
      floors: [{ id: 'f-1', name: '浴室地坪', lengthM: 2.4, widthM: 1.8 }],
      openings: [
        {
          id: 'o-win',
          type: 'window',
          name: '衛浴窗',
          widthM: 0.6,
          heightM: 0.9,
          count: 1,
          sillHeightM: 1.2,
          wallId: 'w-b',
          waterproofFrame: true,
          waterproofBandWidthM: 0.3,
        },
      ],
      workItems: [
        {
          id: 'wi-wf',
          type: 'wall_finish',
          enabled: true,
          params: { ...wfBase, selectedWallIds: ['w-a'] },
        },
        {
          id: 'wi-fl',
          type: 'floor_tile_system',
          enabled: true,
          params: { ...flBase, selectedFloorIds: ['f-1'], selectedWallIds: ['w-a', 'w-b'] },
        },
      ],
    };

    const cloned = cloneRoomWithFreshIds(srcRoom, {
      targetFloorLevel: '2F',
      overrideWallHeightM: 2.9,
    });

    expect(cloned.id).not.toBe(srcRoom.id);
    expect(cloned.floorLevel).toBe('2F');
    expect(cloned.name).toBe('2F主浴');
    expect(cloned.floorClearHeightM).toBe(2.9);
    expect(cloned.ceilingHeightM).toBe(2.5);
    expect(cloned.walls[0].id).not.toBe('w-a');
    expect(cloned.walls[0].heightM).toBe(2.9);
    expect(cloned.walls[1].heightM).toBe(2.9);
    expect(cloned.openings[0].id).not.toBe('o-win');
    expect(cloned.openings[0].wallId).toBe(cloned.walls[1].id);
    expect(cloned.openings[0].waterproofFrame).toBe(true);
    expect(
      cloned.workItems[0].params.type === 'wall_finish' &&
        cloned.workItems[0].params.selectedWallIds,
    ).toEqual([cloned.walls[0].id]);
    expect(
      cloned.workItems[1].params.type === 'floor_tile_system' &&
        cloned.workItems[1].params.selectedFloorIds,
    ).toEqual([cloned.floors[0].id]);
  });
});
