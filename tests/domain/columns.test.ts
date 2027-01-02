import { describe, expect, it } from 'vitest';
import {
  calculateFloorTileSystem,
  calculateTile,
  calculateWallFinish,
} from '../../src/domain/calculators';
import {
  computeFloorGeometry,
  computeWallBandGeometry,
  computeWallGeometry,
  computeWallTileMetalTrimGeometry,
  computeWallTotalLengthM,
  computeWaterproofWallRiseGeometry,
} from '../../src/domain/geometry';
import { createDefaultWorkItemParams, DEFAULT_GLOBAL_PRESETS } from '../../src/domain/presets';
import { cloneRoomWithFreshIds } from '../../src/domain/roomHelpers';
import type {
  ColumnSurface,
  FloorTileSystemParams,
  Room,
  TileParams,
  WallFinishParams,
  WorkItem,
} from '../../src/domain/types';

function makeRoomWithColumns(columns: ColumnSurface[], ceilingHeightM?: number): Room {
  return {
    id: 'room-col',
    name: '主臥',
    note: '',
    floorLevel: '1F',
    floorClearHeightM: 2.8,
    ceilingHeightM,
    walls: [
      { id: 'w1', name: '牆1', lengthM: 4, heightM: 2.8, structure: 'rc' },
      { id: 'w2', name: '牆2', lengthM: 3, heightM: 2.8, structure: 'rc' },
      { id: 'w3', name: '牆3', lengthM: 4, heightM: 2.8, structure: 'rc' },
      { id: 'w4', name: '牆4', lengthM: 3, heightM: 2.8, structure: 'drywall' },
    ],
    floors: [{ id: 'f1', name: '主臥地坪', lengthM: 4, widthM: 3 }],
    openings: [],
    columns,
    workItems: [],
  };
}

describe('Corner and edge column geometry & calculators', () => {
  it('corner columns deduct floor area only and add 0 to wall area or perimeter', () => {
    const cornerCols: ColumnSurface[] = [
      { id: 'c1', type: 'corner', name: '角柱', widthM: 0.4, depthM: 0.4, heightM: 2.8, count: 2 },
    ];
    const room = makeRoomWithColumns(cornerCols);

    const floorGeom = computeFloorGeometry(room.floors, 'all', 'cm', room.columns);
    // 4*3 - 0.4*0.4*2 = 12 - 0.32 = 11.68 m²
    expect(floorGeom.grossAreaSqm).toBeCloseTo(12, 4);
    expect(floorGeom.deductionAreaSqm).toBeCloseTo(0.32, 4);
    expect(floorGeom.netAreaSqm).toBeCloseTo(11.68, 4);
    expect(floorGeom.formulaText).toContain('扣角柱');

    const wallGeom = computeWallGeometry(room.walls, room.openings, 'all', 'cm', room.columns);
    // Perimeter = 14m, height = 2.8m -> 39.2 m² (unchanged by corner columns)
    expect(wallGeom.netAreaSqm).toBeCloseTo(39.2, 4);

    const totalLen = computeWallTotalLengthM(room.walls, 'all', room.columns);
    expect(totalLen).toBeCloseTo(14, 4);
  });

  it('edge columns add 2*depth*height to wall area, 2*depth to perimeter/upturn, and deduct width*depth from floor', () => {
    const cols: ColumnSurface[] = [
      { id: 'c1', type: 'corner', name: '角柱', widthM: 0.4, depthM: 0.4, heightM: 2.8, count: 2 },
      { id: 'c2', type: 'edge', name: '邊柱', widthM: 0.5, depthM: 0.3, heightM: 2.8, count: 1 },
    ];
    const room = makeRoomWithColumns(cols);

    // Floor: 12 - 0.32 - 0.15 = 11.53 m²
    const floorGeom = computeFloorGeometry(room.floors, 'all', 'cm', room.columns);
    expect(floorGeom.netAreaSqm).toBeCloseTo(11.53, 4);

    // Wall: 14*2.8 + 2*0.3*2.8 = 39.2 + 1.68 = 40.88 m²
    const wallGeom = computeWallGeometry(room.walls, room.openings, 'all', 'cm', room.columns);
    expect(wallGeom.netAreaSqm).toBeCloseTo(40.88, 4);
    expect(wallGeom.formulaText).toContain('邊柱側面');

    // Wall band with ceiling+10cm cap (2.5m): 14*2.5 + 2*0.3*2.5 = 35 + 1.5 = 36.5 m²
    const bandGeom = computeWallBandGeometry(room.walls, room.openings, 'all', 0, 2.5, 'cm', room.columns);
    expect(bandGeom.netAreaSqm).toBeCloseTo(36.5, 4);

    // Waterproof wall rise 0.3m: (14 + 0.6) * 0.3 = 4.38 m²; total length = 14.6 m
    const riseGeom = computeWaterproofWallRiseGeometry(room.walls, room.openings, 'all', 0.3, 'cm', room.columns);
    expect(riseGeom.selectedWallTotalLengthM).toBeCloseTo(14.6, 4);
    expect(riseGeom.netAreaSqm).toBeCloseTo(4.38, 4);

    // Total wall base length for corner tape: 14 + 0.6 = 14.6 m
    expect(computeWallTotalLengthM(room.walls, 'all', room.columns)).toBeCloseTo(14.6, 4);
  });

  it('integrates corner & edge columns into floorTileSystem and wallFinish calculators', () => {
    const cols: ColumnSurface[] = [
      { id: 'c1', type: 'corner', name: '角柱', widthM: 0.4, depthM: 0.4, heightM: 2.8, count: 1 },
      { id: 'c2', type: 'edge', name: '邊柱', widthM: 0.5, depthM: 0.3, heightM: 2.8, count: 1 },
    ];
    const room = makeRoomWithColumns(cols, 2.4); // ceiling 2.4m -> finishTop 2.5m

    // Floor tile system with waterproof + 30cm rise + corner tape
    const floorParams = createDefaultWorkItemParams('floor_tile_system', DEFAULT_GLOBAL_PRESETS) as FloorTileSystemParams;
    floorParams.includeWaterproof = true;
    floorParams.waterproofRiseHeightM = 0.3;
    floorParams.includeCornerTape = true;
    const floorItem: WorkItem & { params: FloorTileSystemParams } = {
      id: 'wi-floor',
      type: 'floor_tile_system',
      enabled: true,
      params: floorParams,
    };
    const floorRes = calculateFloorTileSystem(room, floorItem, 'cm');
    // Floor net: 12 - 0.16 - 0.15 = 11.69 m²
    expect(floorRes.netAreaSqm).toBeCloseTo(11.69, 4);
    const wpLine = floorRes.materials.find((m) => m.category === '防水材');
    // Waterproof single coat = 11.69 + (14 + 0.6)*0.3 = 11.69 + 4.38 = 16.07 m²
    expect(wpLine?.areaSqm).toBeCloseTo(16.07, 4);
    const tapeLine = floorRes.materials.find((m) => m.name === '牆地角加強帶');
    // Tape length = 14.6 * 1.05 = 15.33m -> 15.33 / 50 = 0.3066 rolls
    expect(tapeLine?.rawQty).toBeCloseTo((14.6 * 1.05) / 50, 4);

    // Wall finish (auto mixed RC + drywall): edge column counted in RC putty, not drywall AB glue putty
    const wallParams = createDefaultWorkItemParams('wall_finish', DEFAULT_GLOBAL_PRESETS) as WallFinishParams;
    wallParams.finishMode = 'paint_full';
    wallParams.wallStructure = 'auto';
    wallParams.includePutty = true;
    wallParams.includeAbGlue = true;
    const wallItem: WorkItem & { params: WallFinishParams } = {
      id: 'wi-wall',
      type: 'wall_finish',
      enabled: true,
      params: wallParams,
    };
    const wallRes = calculateWallFinish(room, wallItem, 'cm');
    // RC walls (4+3+4=11m) + edge column sides (0.6m) = 11.6m * 2.5m = 29 m²
    // Drywall wall (3m) * 2.5m = 7.5 m²
    // Total paint = 36.5 m²
    expect(wallRes.netAreaSqm).toBeCloseTo(36.5, 4);
    const rcPutty = wallRes.materials.find((m) => m.name === '批土 (20kg)');
    const abPutty = wallRes.materials.find((m) => m.name === 'AB膠批土 (20kg)');
    expect(rcPutty?.rawQty).toBeCloseTo(29 / wallParams.puttyCoverageSqmPerBucket, 4);
    expect(abPutty?.rawQty).toBeCloseTo(7.5 / wallParams.puttyCoverageSqmPerBucket, 4);
  });

  it('clones columns with fresh IDs and updates column height when floor height is overridden', () => {
    const room = makeRoomWithColumns([
      { id: 'c1', type: 'edge', name: '邊柱', widthM: 0.5, depthM: 0.3, heightM: 2.8, count: 1 },
    ]);
    const cloned = cloneRoomWithFreshIds(room, {
      targetFloorLevel: '2F',
      overrideWallHeightM: 3.0,
    });
    expect(cloned.columns).toHaveLength(1);
    expect(cloned.columns?.[0].id).not.toBe('c1');
    expect(cloned.columns?.[0].heightM).toBe(3.0);
  });

  it('computes wall tile metal edge trim for door frames (3 edges), window frames (4 edges), and column corners', () => {
    const room = makeRoomWithColumns(
      [
        { id: 'c1', type: 'corner', name: '角柱', widthM: 0.4, depthM: 0.4, heightM: 2.8, count: 1 },
        { id: 'c2', type: 'edge', name: '邊柱', widthM: 0.5, depthM: 0.3, heightM: 2.8, count: 1 },
      ],
      2.4, // ceiling 2.4m -> finishTop 2.5m
    );
    room.openings = [
      {
        id: 'o1',
        type: 'door',
        name: '浴室門',
        widthM: 0.85,
        heightM: 2.1,
        count: 1,
        sillHeightM: 0,
        wallId: 'all_walls',
      },
      {
        id: 'o2',
        type: 'window',
        name: '衛浴窗',
        widthM: 0.6,
        heightM: 0.9,
        count: 1,
        sillHeightM: 0.9,
        wallId: 'all_walls',
      },
    ];

    // Full ceiling+10cm (2.5m):
    // Door (3 edges): 0.85 + 2*2.1 = 5.05 m
    // Window (4 edges): 2*(0.6 + 0.9) = 3.0 m
    // Corner col (1 corner): 2.5 m; Edge col (2 corners): 2*2.5 = 5.0 m -> columns = 7.5 m
    // Total = 5.05 + 3.0 + 7.5 = 15.55 m
    const trimGeom = computeWallTileMetalTrimGeometry(
      room.walls,
      room.openings,
      room.columns,
      'all',
      2.5,
      { includeDoors: true, includeWindows: true, includeColumns: true, extraLengthM: 0 },
      'cm',
    );
    expect(trimGeom.doorLengthM).toBeCloseTo(5.05, 4);
    expect(trimGeom.windowLengthM).toBeCloseTo(3.0, 4);
    expect(trimGeom.columnLengthM).toBeCloseTo(7.5, 4);
    expect(trimGeom.totalLengthM).toBeCloseTo(15.55, 4);

    // Wall finish tile_full with metal trim (5% waste): 15.55 * 1.05 = 16.3275 -> display 16.4 m
    const wfParams = createDefaultWorkItemParams('wall_finish', DEFAULT_GLOBAL_PRESETS) as WallFinishParams;
    wfParams.finishMode = 'tile_full';
    wfParams.includeTile = true;
    wfParams.includeMetalTrim = true;
    wfParams.metalTrimWasteRate = 0.05;
    const wfRes = calculateWallFinish(
      room,
      { id: 'wi-wf', type: 'wall_finish', enabled: true, params: wfParams },
      'cm',
    );
    const wfTrim = wfRes.materials.find((m) => m.name === '金屬收邊條');
    expect(wfTrim?.rawQty).toBeCloseTo(15.55 * 1.05, 4);
    expect(wfTrim?.displayQty).toBeCloseTo(16.4, 4);
    expect(wfTrim?.unit).toBe('m');

    // Half-height tile (1.8m):
    // Door (top 2.1m > 1.8m -> 2 jambs only): 2*1.8 = 3.6 m
    // Window (0.9..1.8m -> full 4 edges): 3.0 m
    // Columns (1 + 2 = 3 corners * 1.8m): 5.4 m
    // Total = 12.0 m; with 0% waste = 12.0 m
    const tileParams = createDefaultWorkItemParams('tile', DEFAULT_GLOBAL_PRESETS) as TileParams;
    tileParams.placement = 'wall';
    tileParams.wallHeightLimitM = 1.8;
    tileParams.includeMetalTrim = true;
    tileParams.metalTrimWasteRate = 0;
    const tileRes = calculateTile(
      room,
      { id: 'wi-tile', type: 'tile', enabled: true, params: tileParams },
      'cm',
    );
    const tileTrim = tileRes.materials.find((m) => m.name === '金屬收邊條');
    expect(tileTrim?.rawQty).toBeCloseTo(12.0, 4);
    expect(tileTrim?.displayQty).toBeCloseTo(12.0, 4);
  });
});
