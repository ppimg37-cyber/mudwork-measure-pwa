import { describe, it, expect } from 'vitest';
import { calculateWorkItem } from '../../src/domain/calculators';
import { createDefaultWorkItemParams, DEFAULT_GLOBAL_PRESETS } from '../../src/domain/presets';
import type { Room, WorkItem } from '../../src/domain/types';

function makeMainBathRoom(): Room {
  return {
    id: 'r1',
    name: '主浴',
    note: '',
    walls: [
      { id: 'w1', name: 'A牆', lengthM: 2.4, heightM: 2.6 },
      { id: 'w2', name: 'B牆', lengthM: 1.8, heightM: 2.6 },
      { id: 'w3', name: 'C牆', lengthM: 2.4, heightM: 2.6 },
      { id: 'w4', name: 'D牆', lengthM: 1.8, heightM: 2.6 },
    ],
    floors: [{ id: 'f1', name: '主浴地坪', lengthM: 2.4, widthM: 1.8 }],
    openings: [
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
        name: '氣窗',
        widthM: 0.6,
        heightM: 0.9,
        count: 1,
        sillHeightM: 0.9,
        wallId: 'w2',
      },
    ],
    workItems: [],
  };
}

function makeSimpleRoom(wallSqm = 10, floorSqm = 10): Room {
  return {
    id: 'r-simple',
    name: '測試空間',
    note: '',
    walls: [{ id: 'w1', name: '主牆', lengthM: wallSqm / 2.5, heightM: 2.5 }],
    floors: [{ id: 'f1', name: '地坪', lengthM: floorSqm / 2, widthM: 2 }],
    openings: [],
    workItems: [],
  };
}

describe('five masonry calculators', () => {
  it('calculates bricklaying (1/2B self-mix, bagged mortar, and light brick)', () => {
    const room = makeSimpleRoom(10, 10);
    const params = createDefaultWorkItemParams('brick', DEFAULT_GLOBAL_PRESETS);
    if (params.type !== 'brick') throw new Error('expected brick');
    const item: WorkItem = { id: 'wi-brick', type: 'brick', enabled: true, params };

    const res = calculateWorkItem(room, item, 'cm');
    expect(res.netAreaSqm).toBeCloseTo(10, 4);
    const bricks = res.materials.find((m) => m.name.includes('紅磚'));
    const cement = res.materials.find((m) => m.name.includes('水泥'));
    const sand = res.materials.find((m) => m.name.includes('河砂'));
    expect(bricks?.rawQty).toBeCloseTo(714, 4);
    expect(bricks?.displayQty).toBe(714);
    expect(cement?.rawQty).toBeCloseTo(2.625, 4);
    expect(cement?.displayQty).toBe(3);
    expect(sand?.rawQty).toBeCloseTo(0.275625, 5);
    expect(sand?.displayQty).toBeCloseTo(0.3, 4);

    // Bagged mortar mode
    const baggedItem: WorkItem = {
      ...item,
      params: { ...params, mortarMode: 'bagged' },
    };
    const baggedRes = calculateWorkItem(room, baggedItem, 'cm');
    const bagged = baggedRes.materials.find((m) => m.name.includes('袋裝砌磚砂漿'));
    expect(bagged?.rawQty).toBeCloseTo(16.8, 4);
    expect(bagged?.displayQty).toBe(17);

    // Light brick mode
    const lightItem: WorkItem = {
      ...item,
      params: {
        ...params,
        brickType: 'light_brick',
        bricksPerSqm: 8.33,
        baggedMortarBagsPerSqm: 0.25,
      },
    };
    const lightRes = calculateWorkItem(room, lightItem, 'cm');
    const lightBrick = lightRes.materials.find((m) => m.name.includes('白磚'));
    const lightAdh = lightRes.materials.find((m) => m.name.includes('白磚專用黏著劑'));
    expect(lightBrick?.rawQty).toBeCloseTo(10 * 8.33 * 1.05, 4);
    expect(lightAdh?.rawQty).toBeCloseTo(10 * 0.25 * 1.05, 4);
  });

  it('calculates plastering (double-sided self-mix 1:3 and bagged plaster mortar)', () => {
    const room = makeSimpleRoom(10, 10);
    const params = createDefaultWorkItemParams('plaster', DEFAULT_GLOBAL_PRESETS);
    if (params.type !== 'plaster') throw new Error('expected plaster');

    const doubleParams = { ...params, doubleSided: true, thicknessCm: 1.5, wasteRate: 0.05 };
    const doubleSidedItem: WorkItem = {
      id: 'wi-plaster',
      type: 'plaster',
      enabled: true,
      params: doubleParams,
    };
    const res = calculateWorkItem(room, doubleSidedItem, 'cm');
    expect(res.netAreaSqm).toBeCloseTo(20, 4);
    expect(res.volumeM3).toBeCloseTo(0.315, 5);
    const cement = res.materials.find((m) => m.name.includes('水泥'));
    const sand = res.materials.find((m) => m.name.includes('河砂'));
    expect(cement?.rawQty).toBeCloseTo(3.15, 4);
    expect(sand?.rawQty).toBeCloseTo(0.33075, 5);
    expect(sand?.formulaNote).toContain('袋');

    const baggedItem: WorkItem = {
      ...doubleSidedItem,
      params: { ...doubleParams, mortarMode: 'bagged' },
    };
    const baggedRes = calculateWorkItem(room, baggedItem, 'cm');
    const mortarBag = baggedRes.materials.find((m) => m.name.includes('袋裝打底砂漿'));
    expect(mortarBag?.rawQty).toBeCloseTo(22.68, 4);
    expect(mortarBag?.displayQty).toBe(23);
  });

  it('calculates wall 30x60 and floor 30x30 tiles matching spec 7.1 worked example', () => {
    const room = makeMainBathRoom();
    const wallTileParams = createDefaultWorkItemParams('tile', DEFAULT_GLOBAL_PRESETS);
    if (wallTileParams.type !== 'tile') throw new Error('expected tile');

    const wallTileItem: WorkItem = {
      id: 'wi-wtile',
      type: 'tile',
      enabled: true,
      params: {
        ...wallTileParams,
        placement: 'wall',
        modelName: '冠軍霧灰',
        tileWidthCm: 30,
        tileHeightCm: 60,
        piecesPerBox: 8,
        wasteRate: 0.05,
        adhesiveCoverageSqmPerBag: 3.0,
      },
    };
    const wallRes = calculateWorkItem(room, wallTileItem, 'cm');
    expect(wallRes.netAreaSqm).toBeCloseTo(19.515, 4);
    const wallTileMat = wallRes.materials.find((m) => m.category === '磁磚');
    const wallAdhMat = wallRes.materials.find((m) => m.name.includes('益膠泥'));
    const wallGroutMat = wallRes.materials.find((m) => m.name.includes('填縫劑'));
    expect(wallTileMat?.rawQty).toBeCloseTo((19.515 / 0.18) * 1.05, 4);
    expect(wallTileMat?.displayQty).toBe(114);
    expect(wallTileMat?.tileMeta?.piecesPerBox).toBe(8);
    expect(wallAdhMat?.rawQty).toBeCloseTo((19.515 * 1.05) / 3.0, 4);
    expect(wallGroutMat?.rawQty).toBeCloseTo(1.9515, 4);

    // Floor tile 30x30 (4.0 m2/bag)
    const floorTileItem: WorkItem = {
      id: 'wi-ftile',
      type: 'tile',
      enabled: true,
      params: {
        ...wallTileParams,
        placement: 'floor',
        modelName: '霧面止滑',
        tileWidthCm: 30,
        tileHeightCm: 30,
        piecesPerBox: undefined,
        wasteRate: 0.05,
        adhesiveCoverageSqmPerBag: 4.0,
      },
    };
    const floorRes = calculateWorkItem(room, floorTileItem, 'cm');
    expect(floorRes.netAreaSqm).toBeCloseTo(4.32, 4);
    const floorTileMat = floorRes.materials.find((m) => m.category === '磁磚');
    const floorAdhMat = floorRes.materials.find((m) => m.name.includes('益膠泥'));
    expect(floorTileMat?.rawQty).toBeCloseTo(50.4, 4);
    expect(floorTileMat?.displayQty).toBe(51);
    expect(floorAdhMat?.rawQty).toBeCloseTo(1.134, 4);
  });

  it('guards against zero or negative tile dimensions without producing Infinity or NaN', () => {
    const room = makeSimpleRoom(10, 10);
    const params = createDefaultWorkItemParams('tile', DEFAULT_GLOBAL_PRESETS);
    if (params.type !== 'tile') throw new Error('expected tile');
    const brokenTile: WorkItem = {
      id: 'wi-bad-tile',
      type: 'tile',
      enabled: true,
      params: {
        ...params,
        tileWidthCm: 0,
        tileHeightCm: -30,
        adhesiveCoverageSqmPerBag: 0,
        groutCoverageSqmPerBag: 0,
      },
    };
    const res = calculateWorkItem(room, brokenTile, 'cm');
    for (const m of res.materials) {
      expect(Number.isFinite(m.rawQty)).toBe(true);
      expect(Number.isFinite(m.displayQty)).toBe(true);
      expect(m.rawQty).toBe(0);
    }
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('calculates concrete floor leveling with slope average thickness, ready-mix step, and 1:2:4 self-mix', () => {
    const room = makeSimpleRoom(10, 10);
    const params = createDefaultWorkItemParams('concrete', DEFAULT_GLOBAL_PRESETS);
    if (params.type !== 'concrete') throw new Error('expected concrete');

    const slopeParams = {
      ...params,
      thicknessMode: 'slope' as const,
      minThicknessCm: 3,
      maxThicknessCm: 7,
      wasteRate: 0.05,
      materialMode: 'ready_mix' as const,
      readyMixStepM3: 0.5 as const,
    };
    const slopeItem: WorkItem = {
      id: 'wi-conc',
      type: 'concrete',
      enabled: true,
      params: slopeParams,
    };
    const res = calculateWorkItem(room, slopeItem, 'cm');
    expect(res.volumeM3).toBeCloseTo(0.525, 5);
    const readyMix = res.materials.find((m) => m.name.includes('預拌混凝土'));
    expect(readyMix?.rawQty).toBeCloseTo(0.525, 5);
    expect(readyMix?.displayQty).toBeCloseTo(1.0, 4);

    const step01Res = calculateWorkItem(
      room,
      { ...slopeItem, params: { ...slopeParams, readyMixStepM3: 0.1 } },
      'cm',
    );
    expect(step01Res.materials[0].displayQty).toBeCloseTo(0.6, 4);

    const self124Res = calculateWorkItem(
      room,
      { ...slopeItem, params: { ...slopeParams, materialMode: 'self_mix_1_2_4' } },
      'cm',
    );
    const cement = self124Res.materials.find((m) => m.name.includes('水泥'));
    const sand = self124Res.materials.find((m) => m.name.includes('河砂'));
    const gravel = self124Res.materials.find((m) => m.name.includes('碎石'));
    expect(cement?.rawQty).toBeCloseTo(0.525 * 6.5, 4);
    expect(sand?.rawQty).toBeCloseTo(0.525 * 0.45, 4);
    expect(gravel?.rawQty).toBeCloseTo(0.525 * 0.9, 4);
  });

  it('calculates waterproofing with floor + 180cm wall rise, 2 coats, full mesh, and corner tape (no door deduction)', () => {
    const room = makeMainBathRoom();
    const params = createDefaultWorkItemParams('waterproof', DEFAULT_GLOBAL_PRESETS);
    if (params.type !== 'waterproof') throw new Error('expected waterproof');

    const wpItem: WorkItem = {
      id: 'wi-wp',
      type: 'waterproof',
      enabled: true,
      params: {
        ...params,
        includeFloor: true,
        includeWall: true,
        riseHeightM: 1.8,
        coats: 2,
        coverageSqmPerBucketPerCoat: 15,
        wasteRate: 0.05,
        includeMesh: true,
        meshRollSqm: 50,
        meshWasteRate: 0.05,
        includeCornerTape: true,
        tapeRollM: 50,
        tapeWasteRate: 0.05,
      },
    };
    const res = calculateWorkItem(room, wpItem, 'cm');
    // Floor 4.32 + wall rise 13.05 = 17.37 single coat; 2 coats = 34.74
    expect(res.netAreaSqm).toBeCloseTo(17.37, 4);
    const bucket = res.materials.find((m) => m.category === '防水材');
    const mesh = res.materials.find((m) => m.name.includes('抗裂不織布'));
    const tape = res.materials.find((m) => m.name.includes('牆地角加強帶'));

    expect(bucket?.rawQty).toBeCloseTo((34.74 * 1.05) / 15, 5);
    expect(bucket?.displayQty).toBe(3);

    expect(mesh?.rawQty).toBeCloseTo((17.37 * 1.05) / 50, 5);
    expect(mesh?.displayQty).toBe(1);

    // Wall bottom perimeter = 2.4 + 1.8 + 2.4 + 1.8 = 8.4m (no door deduction), * 1.05 = 8.82m -> 8.82/50 rolls -> 1 roll
    expect(tape?.rawQty).toBeCloseTo((8.4 * 1.05) / 50, 5);
    expect(tape?.displayQty).toBe(1);
    expect(tape?.formulaNote).toContain('8.82');
  });
});
