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
    const sand = res.materials.find((m) => m.name.includes('沙子'));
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
    const sand = res.materials.find((m) => m.name.includes('沙子'));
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

    // Wall + Floor combined plastering with independent thicknesses (wall 1.5cm, floor 3.0cm)
    const bothItem: WorkItem = {
      id: 'wi-plaster-both',
      type: 'plaster',
      enabled: true,
      params: {
        ...params,
        surfaceTarget: 'both',
        doubleSided: false,
        thicknessCm: 1.5,
        floorThicknessCm: 3.0,
        wasteRate: 0.05,
        mortarMode: 'self_mix',
      },
    };
    const bothRes = calculateWorkItem(room, bothItem, 'cm');
    // Wall 10m2 * 0.015 + Floor 10m2 * 0.03 = 0.15 + 0.30 = 0.45 * 1.05 = 0.4725 m3
    expect(bothRes.netAreaSqm).toBeCloseTo(20, 4);
    expect(bothRes.volumeM3).toBeCloseTo(0.4725, 5);
    const bothCement = bothRes.materials.find((m) => m.name.includes('水泥'));
    expect(bothCement?.rawQty).toBeCloseTo(4.725, 4);
    expect(bothRes.formulaText).toContain('牆面');
    expect(bothRes.formulaText).toContain('地坪');

    // Bagged mode for wall + floor combined
    const bothBaggedRes = calculateWorkItem(
      room,
      {
        ...bothItem,
        params: {
          ...params,
          surfaceTarget: 'both',
          thicknessCm: 1.5,
          floorThicknessCm: 3.0,
          wasteRate: 0.05,
          mortarMode: 'bagged',
        },
      },
      'cm',
    );
    // (10*1.5 + 10*3.0) * 18 * 1.05 / 25 = 45 * 18 * 1.05 / 25 = 34.02 bags
    const bothBag = bothBaggedRes.materials.find((m) => m.name.includes('袋裝打底砂漿'));
    expect(bothBag?.rawQty).toBeCloseTo(34.02, 4);
  });

  it('calculates wall + floor combined tiling for both same-tile and separate brand/size specs', () => {
    const room = makeSimpleRoom(10, 5); // wall 10m2 + floor 5m2 = 15m2
    const base = createDefaultWorkItemParams('tile', DEFAULT_GLOBAL_PRESETS);
    if (base.type !== 'tile') throw new Error('expected tile');

    // Case A: same tile on wall & floor (legacy compatible when sameTileForFloor is true/omitted)
    const sameTile: WorkItem = {
      id: 'wi-tile-same',
      type: 'tile',
      enabled: true,
      params: {
        ...base,
        placement: 'both',
        sameTileForFloor: true,
        brandName: '冠軍',
        modelName: '通鋪灰',
        tileWidthCm: 60,
        tileHeightCm: 60,
        wasteRate: 0.08,
        adhesiveCoverageSqmPerBag: 3.0,
        includeGrout: true,
      },
    };
    const sameRes = calculateWorkItem(room, sameTile, 'cm');
    expect(sameRes.netAreaSqm).toBeCloseTo(15, 4);
    const sameTileMat = sameRes.materials.find((m) => m.category === '磁磚');
    expect(sameTileMat?.name).toContain('冠軍');
    expect(sameTileMat?.rawQty).toBeCloseTo(45, 4);

    // Case B: separate brand & size for wall (冠軍 30x60) vs floor (三洋 30x30) in one card
    const splitTile: WorkItem = {
      id: 'wi-tile-split',
      type: 'tile',
      enabled: true,
      params: {
        ...base,
        placement: 'both',
        sameTileForFloor: false,
        brandName: '冠軍',
        modelName: '霧灰',
        tileWidthCm: 30,
        tileHeightCm: 60,
        piecesPerBox: 8,
        wasteRate: 0.05,
        adhesiveCoverageSqmPerBag: 3.0,
        floorTile: {
          brandName: '三洋',
          modelName: '止滑',
          tileWidthCm: 30,
          tileHeightCm: 30,
          piecesPerBox: 11,
          pattern: 'straight',
          wasteRate: 0.05,
          adhesiveCoverageSqmPerBag: 4.0,
        },
        includeAdhesive: true,
        includeGrout: true,
      },
    };
    const splitRes = calculateWorkItem(room, splitTile, 'cm');
    expect(splitRes.netAreaSqm).toBeCloseTo(15, 4);
    const tileMats = splitRes.materials.filter((m) => m.category === '磁磚');
    expect(tileMats).toHaveLength(2);
    const wallMat = tileMats.find((m) => m.name.includes('壁磚'));
    const floorMat = tileMats.find((m) => m.name.includes('地磚'));
    expect(wallMat?.name).toContain('冠軍');
    expect(wallMat?.name).toContain('30×60');
    expect(wallMat?.rawQty).toBeCloseTo((10 / 0.18) * 1.05, 4);
    expect(floorMat?.name).toContain('三洋');
    expect(floorMat?.name).toContain('30×30');
    expect(floorMat?.rawQty).toBeCloseTo((5 / 0.09) * 1.05, 4);

    // Adhesive combines wall (10 * 1.05 / 3.0 = 3.5) + floor (5 * 1.05 / 4.0 = 1.3125) = 4.8125 bags
    const adhMat = splitRes.materials.find((m) => m.name.includes('益膠泥'));
    expect(adhMat?.rawQty).toBeCloseTo(4.8125, 4);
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
    const sand = self124Res.materials.find((m) => m.name.includes('沙子'));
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

  it('calculates exterior opening/window frame perimeter waterproofing (30cm default band) without affecting interior-only openings', () => {
    const room: Room = {
      id: 'r-win',
      name: '客廳外牆',
      note: '',
      walls: [{ id: 'w1', name: 'A牆', lengthM: 4.0, heightM: 2.8 }],
      floors: [{ id: 'f1', name: '地坪', lengthM: 4.0, widthM: 3.0 }],
      openings: [
        {
          id: 'o-win',
          type: 'window',
          name: '外牆鋁窗',
          widthM: 1.2,
          heightM: 1.2,
          count: 2,
          sillHeightM: 0.9,
          wallId: 'w1',
          waterproofFrame: true,
          waterproofBandWidthM: 0.3,
        },
        {
          id: 'o-door',
          type: 'door',
          name: '室內門',
          widthM: 0.9,
          heightM: 2.1,
          count: 1,
          sillHeightM: 0,
          wallId: 'w1',
          waterproofFrame: false,
        },
      ],
      workItems: [],
    };

    const base = createDefaultWorkItemParams('waterproof', DEFAULT_GLOBAL_PRESETS);
    if (base.type !== 'waterproof') throw new Error('expected waterproof');

    // Frame-only waterproofing (interior wall/floor do not need waterproofing, only exterior window frame)
    // Per window: 4-edge perimeter = 2*(1.2+1.2) = 4.8m; area = 4.8 * 0.3 = 1.44 m2; x2 = 2.88 m2
    const frameOnlyItem: WorkItem = {
      id: 'wi-wp-frame-only',
      type: 'waterproof',
      enabled: true,
      params: {
        ...base,
        includeFloor: false,
        includeWall: false,
        includeOpeningFrames: true,
        coats: 2,
        coverageSqmPerBucketPerCoat: 15,
        wasteRate: 0.05,
        includeMesh: true,
        meshRollSqm: 50,
        meshWasteRate: 0.05,
      },
    };
    const frameOnlyRes = calculateWorkItem(room, frameOnlyItem, 'cm');
    expect(frameOnlyRes.netAreaSqm).toBeCloseTo(2.88, 5);
    expect(frameOnlyRes.warnings).toHaveLength(0);
    expect(frameOnlyRes.title).toContain('窗框四周');
    expect(frameOnlyRes.formulaText).toContain('窗框四周防水');
    const frameBucket = frameOnlyRes.materials.find((m) => m.category === '防水材');
    expect(frameBucket?.rawQty).toBeCloseTo((2.88 * 2 * 1.05) / 15, 5);
    expect(frameBucket?.displayQty).toBe(1);

    // Excluding opening frames on an interior-only waterproof item ignores marked windows
    const interiorOnlyItem: WorkItem = {
      id: 'wi-wp-interior',
      type: 'waterproof',
      enabled: true,
      params: {
        ...base,
        includeFloor: true,
        includeWall: false,
        includeOpeningFrames: false,
      },
    };
    const interiorRes = calculateWorkItem(room, interiorOnlyItem, 'cm');
    expect(interiorRes.netAreaSqm).toBeCloseTo(12.0, 5);
    expect(interiorRes.formulaText).not.toContain('窗框四周防水');

    // Combined floor + window frame perimeter waterproofing
    const combinedItem: WorkItem = {
      id: 'wi-wp-combined',
      type: 'waterproof',
      enabled: true,
      params: {
        ...base,
        includeFloor: true,
        includeWall: false,
        includeOpeningFrames: true,
      },
    };
    const combinedRes = calculateWorkItem(room, combinedItem, 'cm');
    expect(combinedRes.netAreaSqm).toBeCloseTo(14.88, 5);
    expect(combinedRes.title).toContain('窗框四周');
  });

  it('calculates floor mortar bed together with floor tiling and skim coat together with paint', () => {
    const room = makeSimpleRoom(10, 10);

    // 1. Floor tile + 3cm floor mortar bed (self-mix 1:3)
    const tileBase = createDefaultWorkItemParams('tile', DEFAULT_GLOBAL_PRESETS);
    if (tileBase.type !== 'tile') throw new Error('expected tile');
    const floorTileWithBed: WorkItem = {
      id: 'wi-ft-bed',
      type: 'tile',
      enabled: true,
      params: {
        ...tileBase,
        placement: 'floor',
        tileWidthCm: 30,
        tileHeightCm: 30,
        wasteRate: 0.05,
        includeFloorBed: true,
        floorBedThicknessCm: 3.0,
        floorBedMortarMode: 'self_mix',
        floorBedMixRatio: '1:3',
        floorBedWasteRate: 0.05,
      },
    };
    const tileRes = calculateWorkItem(room, floorTileWithBed, 'cm');
    // Bed volume = 10 * 0.03 * 1.05 = 0.315 m3 -> cement 3.15 bags, sand 0.33075 m3
    expect(tileRes.title).toContain('地坪貼磚');
    expect(tileRes.title).toContain('地坪打底(3cm)');
    expect(tileRes.volumeM3).toBeCloseTo(0.315, 5);
    expect(tileRes.materials.find((m) => m.name.includes('水泥'))?.rawQty).toBeCloseTo(3.15, 4);
    expect(tileRes.materials.find((m) => m.name.includes('沙子'))?.rawQty).toBeCloseTo(0.33075, 5);

    // 2. Paint + 0.4cm cement skim coat (self-mix 1:2)
    const paintBase = createDefaultWorkItemParams('paint', DEFAULT_GLOBAL_PRESETS);
    if (paintBase.type !== 'paint') throw new Error('expected paint');
    const paintWithSkim: WorkItem = {
      id: 'wi-paint-skim',
      type: 'paint',
      enabled: true,
      params: {
        ...paintBase,
        includeWalls: true, // 10 m2
        includeCeiling: true, // 10 m2 -> total 20 m2
        wasteRate: 0.05,
        includeSkimCoat: true,
        skimCoatThicknessCm: 0.4,
        skimCoatMode: 'self_mix',
      },
    };
    const paintRes = calculateWorkItem(room, paintWithSkim, 'cm');
    // Skim volume = 20 * 0.004 * 1.05 = 0.084 m3 -> 1:2 cement 12.5*0.084=1.05 bags, sand 0.95*0.084=0.0798 m3
    expect(paintRes.title).toContain('牆面＋天花板');
    expect(paintRes.title).toContain('粉光＋');
    expect(paintRes.volumeM3).toBeCloseTo(0.084, 5);
    expect(paintRes.materials.find((m) => m.name === '水泥 (50kg)')?.rawQty).toBeCloseTo(1.05, 4);
    expect(paintRes.materials.find((m) => m.name === '沙子')?.rawQty).toBeCloseTo(0.0798, 5);

    // 3. Plaster naming unified to 牆面 / 地坪
    const plasterBase = createDefaultWorkItemParams('plaster', DEFAULT_GLOBAL_PRESETS);
    if (plasterBase.type !== 'plaster') throw new Error('expected plaster');
    const plasterBothRes = calculateWorkItem(
      room,
      {
        id: 'wi-plaster-name',
        type: 'plaster',
        enabled: true,
        params: { ...plasterBase, surfaceTarget: 'both', thicknessCm: 1.5, floorThicknessCm: 3.0 },
      },
      'cm',
    );
    expect(plasterBothRes.title).toBe('牆面＋地坪打底（牆面1.5/地坪3cm）');
  });

  it('calculates unified wall_finish with ceiling+10cm rule, plaster full-height toggle, tile+paint split, and drywall AB glue (120cm)', () => {
    const room: Room = {
      id: 'r-wf',
      name: '主臥',
      note: '',
      ceilingHeightM: 2.5, // effective finish cap = 2.6m (ceiling + 10cm) instead of 3.0m slab
      walls: [{ id: 'w1', name: 'A牆', lengthM: 4.8, heightM: 3.0 }],
      floors: [{ id: 'f1', name: '地坪', lengthM: 4.8, widthM: 3.0 }],
      openings: [],
      workItems: [],
    };

    const wfBase = createDefaultWorkItemParams('wall_finish', DEFAULT_GLOBAL_PRESETS);
    if (wfBase.type !== 'wall_finish') throw new Error('expected wall_finish');

    // 1. RC tile_and_paint: tile 0~1.8m (4.8*1.8=8.64m2), paint 1.8~2.6m (4.8*0.8=3.84m2), total finish = 12.48m2
    // Plaster default uses ceiling+10cm (12.48m2 * 0.015 * 1.05 = 0.19656 m3)
    const rcSplitParams = {
      ...wfBase,
      finishMode: 'tile_and_paint' as const,
      wallStructure: 'rc' as const,
      tileHeightM: 1.8,
      plasterToFullHeight: false,
      includePlaster: true,
      includeSkimCoat: false,
      includeWaterproof: true,
      waterproofHeightMode: '180cm' as const,
      includePutty: true,
      includePaint: true,
      includeTile: true,
    };
    const rcSplitItem: WorkItem = {
      id: 'wi-wf-rc',
      type: 'wall_finish',
      enabled: true,
      params: rcSplitParams,
    };
    const rcRes = calculateWorkItem(room, rcSplitItem, 'cm');
    expect(rcRes.netAreaSqm).toBeCloseTo(12.48, 4);
    expect(rcRes.volumeM3).toBeCloseTo(12.48 * 0.015 * 1.05, 5);
    expect(rcRes.materials.some((m) => m.category === '磁磚')).toBe(true);
    expect(rcRes.materials.some((m) => m.category === '油漆')).toBe(true);
    expect(rcRes.materials.some((m) => m.category === '防水材')).toBe(true);

    // Toggle plasterToFullHeight = true -> plaster uses 4.8 * 3.0 = 14.4 m2
    const rcFullPlasterRes = calculateWorkItem(
      room,
      { ...rcSplitItem, params: { ...rcSplitParams, plasterToFullHeight: true } },
      'cm',
    );
    expect(rcFullPlasterRes.volumeM3).toBeCloseTo(14.4 * 0.015 * 1.05, 5);

    // 2. Drywall paint_full: AB膠批土 calculated by putty area formula (4.8 * 2.6 = 12.48 m2 / 25)
    const drywallItem: WorkItem = {
      id: 'wi-wf-drywall',
      type: 'wall_finish',
      enabled: true,
      params: {
        ...wfBase,
        finishMode: 'paint_full',
        wallStructure: 'drywall',
        includePlaster: false,
        includeSkimCoat: false,
        includeAbGlue: true,
        includePutty: true,
        includePaint: true,
        includeTile: false,
      },
    };
    const dryRes = calculateWorkItem(room, drywallItem, 'cm');
    const abPuttyMat = dryRes.materials.find((m) => m.name === 'AB膠批土 (20kg)');
    expect(abPuttyMat?.rawQty).toBeCloseTo(12.48 / 25, 4);
    expect(abPuttyMat?.displayQty).toBe(1);
    expect(dryRes.materials.some((m) => m.name === '批土 (20kg)')).toBe(false);
    expect(dryRes.materials.some((m) => m.name === '水泥 (50kg)')).toBe(false);
  });

  it('calculates floor_tile_system (hard 3cm vs soft 5cm) with optional PU/elastic waterproof (+30cm upturn) and window_waterproof', () => {
    const room: Room = {
      id: 'r-fl',
      name: '浴室',
      note: '',
      walls: [
        { id: 'w1', name: 'A牆', lengthM: 2.5, heightM: 2.6 },
        { id: 'w2', name: 'B牆', lengthM: 2.0, heightM: 2.6 },
        { id: 'w3', name: 'C牆', lengthM: 2.5, heightM: 2.6 },
        { id: 'w4', name: 'D牆', lengthM: 2.0, heightM: 2.6 },
      ],
      floors: [{ id: 'f1', name: '地坪', lengthM: 2.5, widthM: 2.0 }], // 5.0 m2
      openings: [
        {
          id: 'o-w1',
          type: 'window',
          name: '衛浴窗',
          widthM: 0.6,
          heightM: 0.9,
          count: 1,
          sillHeightM: 1.2,
          wallId: 'w2',
          waterproofFrame: true,
          waterproofBandWidthM: 0.3,
        },
      ],
      workItems: [],
    };

    const flBase = createDefaultWorkItemParams('floor_tile_system', DEFAULT_GLOBAL_PRESETS);
    if (flBase.type !== 'floor_tile_system') throw new Error('expected floor_tile_system');

    // Hard bed (3cm) + elastic waterproof (+30cm upturn: 5.0 + 9.0*0.3 = 7.7 m2) + corner tape (9.0m * 1.05 = 9.45m)
    const hardRes = calculateWorkItem(
      room,
      {
        id: 'wi-fl-hard',
        type: 'floor_tile_system',
        enabled: true,
        params: {
          ...flBase,
          bedMethod: 'hard',
          bedThicknessCm: 3.0,
          includeWaterproof: true,
          waterproofMaterial: 'elastic_cement',
          waterproofRiseHeightM: 0.3,
          includeCornerTape: true,
          includeAdhesive: true,
        },
      },
      'cm',
    );
    expect(hardRes.volumeM3).toBeCloseTo(5.0 * 0.03 * 1.05, 5);
    expect(hardRes.materials.find((m) => m.category === '防水材')?.rawQty).toBeCloseTo(
      (7.7 * 2 * 1.05) / 15,
      5,
    );
    expect(hardRes.materials.find((m) => m.name.includes('牆地角加強帶'))?.rawQty).toBeCloseTo(
      (9.0 * 1.05) / 50,
      5,
    );
    expect(hardRes.materials.some((m) => m.name.includes('益膠泥'))).toBe(true);

    // Soft bed (5cm) + PU waterproof, no adhesive
    const softRes = calculateWorkItem(
      room,
      {
        id: 'wi-fl-soft',
        type: 'floor_tile_system',
        enabled: true,
        params: {
          ...flBase,
          bedMethod: 'soft',
          bedThicknessCm: 5.0,
          includeWaterproof: true,
          waterproofMaterial: 'pu',
          waterproofRiseHeightM: 0.3,
          includeAdhesive: false,
        },
      },
      'cm',
    );
    expect(softRes.volumeM3).toBeCloseTo(5.0 * 0.05 * 1.05, 5);
    expect(softRes.materials.some((m) => m.name.includes('PU 防水材'))).toBe(true);
    expect(softRes.materials.some((m) => m.name.includes('益膠泥'))).toBe(false);

    // Window waterproof: perimeter = 2*(0.6+0.9) = 3.0m, area = 3.0 * 0.3 = 0.9 m2 + corner tape
    const wwBase = createDefaultWorkItemParams('window_waterproof', DEFAULT_GLOBAL_PRESETS);
    if (wwBase.type !== 'window_waterproof') throw new Error('expected window_waterproof');
    const wwRes = calculateWorkItem(
      room,
      {
        id: 'wi-ww',
        type: 'window_waterproof',
        enabled: true,
        params: { ...wwBase, includeCornerTape: true },
      },
      'cm',
    );
    expect(wwRes.netAreaSqm).toBeCloseTo(0.9, 5);
    const caulkLine = wwRes.materials.find((m) => m.name.includes('崁縫長度'));
    expect(caulkLine?.rawQty).toBeCloseTo(3.0, 5);
    expect(caulkLine?.unit).toBe('m');
    expect(wwRes.materials.find((m) => m.name.includes('牆地角加強帶'))?.rawQty).toBeCloseTo(
      (9.0 * 1.05) / 50,
      5,
    );
  });

  it('includes 4 beam types (long/short edge & middle) in wall plaster & paint only when no wood ceiling is set', () => {
    const baseRoom: Room = {
      id: 'r-beam',
      name: '客廳',
      note: '',
      walls: [{ id: 'w1', name: 'A牆', lengthM: 4.0, heightM: 3.0 }], // 12.0 m2
      floors: [{ id: 'f1', name: '地坪', lengthM: 4.0, widthM: 3.0 }],
      openings: [],
      beams: [
        { id: 'b1', type: 'long_edge', name: '長邊樑', lengthM: 4.0, widthM: 0.3, dropHeightM: 0.4, count: 1 }, // 4*(0.3+0.4)=2.8
        { id: 'b2', type: 'long_middle', name: '長中間樑', lengthM: 4.0, widthM: 0.3, dropHeightM: 0.4, count: 1 }, // 4*(0.3+0.8)=4.4
        { id: 'b3', type: 'short_edge', name: '短邊樑', lengthM: 3.0, widthM: 0.3, dropHeightM: 0.4, count: 1 }, // 3*(0.3+0.4)=2.1
        { id: 'b4', type: 'short_middle', name: '短中間樑', lengthM: 3.0, widthM: 0.3, dropHeightM: 0.4, count: 1 }, // 3*(0.3+0.8)=3.3
      ], // total beams = 12.6 m2
      workItems: [],
    };

    const plasterBase = createDefaultWorkItemParams('plaster', DEFAULT_GLOBAL_PRESETS);
    if (plasterBase.type !== 'plaster') throw new Error('expected plaster');
    const plasterItem: WorkItem = {
      id: 'wi-p-beam',
      type: 'plaster',
      enabled: true,
      params: { ...plasterBase, surfaceTarget: 'wall', thicknessCm: 1.5, wasteRate: 0.05 },
    };

    // Without wood ceiling -> wall 12.0 + beams 12.6 = 24.6 m2
    const noCeilingPlaster = calculateWorkItem(baseRoom, plasterItem, 'cm');
    expect(noCeilingPlaster.netAreaSqm).toBeCloseTo(24.6, 4);
    expect(noCeilingPlaster.formulaText).toContain('樑面粉刷');

    // Also included in unified wall_finish (RC paint_full)
    const wfBase = createDefaultWorkItemParams('wall_finish', DEFAULT_GLOBAL_PRESETS);
    if (wfBase.type !== 'wall_finish') throw new Error('expected wall_finish');
    const wfItem: WorkItem = {
      id: 'wi-wf-beam',
      type: 'wall_finish',
      enabled: true,
      params: {
        ...wfBase,
        finishMode: 'paint_full',
        wallStructure: 'rc',
        includePlaster: true,
        includeSkimCoat: false,
        includePutty: true,
        includePaint: true,
      },
    };
    const noCeilingWf = calculateWorkItem(baseRoom, wfItem, 'cm');
    expect(noCeilingWf.netAreaSqm).toBeCloseTo(24.6, 4);
    expect(noCeilingWf.volumeM3).toBeCloseTo(24.6 * 0.015 * 1.05, 5);

    // With wood ceiling (2.5m -> cap 2.6m) -> beams excluded!
    const withCeilingRoom: Room = { ...baseRoom, ceilingHeightM: 2.5 };
    const withCeilingPlaster = calculateWorkItem(withCeilingRoom, plasterItem, 'cm');
    expect(withCeilingPlaster.netAreaSqm).toBeCloseTo(12.0, 4);
    expect(withCeilingPlaster.formulaText).not.toContain('樑面粉刷');

    const withCeilingWf = calculateWorkItem(withCeilingRoom, wfItem, 'cm');
    // Wall 4.0 * 2.6 = 10.4 m2 (no beams)
    expect(withCeilingWf.netAreaSqm).toBeCloseTo(10.4, 4);
  });

  it('auto-splits mixed RC walls (3) and drywall wall (1) within one wall_finish work item', () => {
    const mixedRoom: Room = {
      id: 'r-mixed',
      name: '次臥',
      note: '',
      walls: [
        { id: 'w1', name: 'A牆', lengthM: 4.0, heightM: 2.5, structure: 'rc' }, // 10 m2
        { id: 'w2', name: 'B牆', lengthM: 3.0, heightM: 2.5, structure: 'rc' }, // 7.5 m2
        { id: 'w3', name: 'C牆', lengthM: 4.0, heightM: 2.5, structure: 'rc' }, // 10 m2 -> RC total = 27.5 m2
        { id: 'w4', name: 'D牆', lengthM: 3.6, heightM: 2.5, structure: 'drywall' }, // 9 m2 -> drywall total = 9 m2; 3.6/1.2 = 3 joints * 2.5m = 7.5m
      ],
      floors: [{ id: 'f1', name: '地坪', lengthM: 4.0, widthM: 3.6 }],
      openings: [],
      workItems: [],
    };

    const wfBase = createDefaultWorkItemParams('wall_finish', DEFAULT_GLOBAL_PRESETS);
    if (wfBase.type !== 'wall_finish') throw new Error('expected wall_finish');

    const res = calculateWorkItem(
      mixedRoom,
      {
        id: 'wi-mixed',
        type: 'wall_finish',
        enabled: true,
        params: {
          ...wfBase,
          finishMode: 'paint_full',
          wallStructure: 'auto',
          includePlaster: true,
          plasterThicknessCm: 1.5,
          plasterWasteRate: 0.05,
          includeSkimCoat: false,
          includeAbGlue: true,
          abGlueJointSpacingCm: 120,
          abGlueCoverageMPerSet: 30,
          abGlueWasteRate: 0.05,
          includePutty: true,
          includePaint: true,
        },
      },
      'cm',
    );

    // Total paint area = 27.5 + 9 = 36.5 m2
    expect(res.netAreaSqm).toBeCloseTo(36.5, 4);
    expect(res.title).toContain('RC＋輕隔間');
    // RC plaster only on 27.5 m2 (NOT 36.5 m2!)
    expect(res.volumeM3).toBeCloseTo(27.5 * 0.015 * 1.05, 5);
    // Drywall AB膠批土 only on w4 (9 m2 / 25)
    const abPuttyMat = res.materials.find((m) => m.name === 'AB膠批土 (20kg)');
    expect(abPuttyMat?.rawQty).toBeCloseTo(9 / 25, 4);
    // RC 批土 only on RC walls (27.5 m2 / 25), separated from drywall AB膠批土
    const rcPuttyMat = res.materials.find((m) => m.name === '批土 (20kg)');
    expect(rcPuttyMat?.rawQty).toBeCloseTo(27.5 / 25, 4);
  });
});
