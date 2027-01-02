import { describe, it, expect } from 'vitest';
import {
  computeRiserFromFloorHeight,
  computeStairGeometry,
  createDefaultStairConfig,
  generateStairwellWalls,
} from '../../src/domain/stairGeometry';
import { calculateWorkItem } from '../../src/domain/calculators';
import { createDefaultWorkItemParams, DEFAULT_GLOBAL_PRESETS } from '../../src/domain/presets';
import { summarizeProject } from '../../src/domain/aggregator';
import { parseBackupJson, serializeBackup } from '../../src/domain/exporters';
import { buildShareUrl, decodeShareHash } from '../../src/domain/handover';
import type { Project, Room, StairConfig, WorkItem } from '../../src/domain/types';

function makeStraightStair(): StairConfig {
  return {
    layout: 'straight',
    floorHeightM: 2.7,
    flights: [
      {
        id: 'fl-1',
        name: '第1段',
        widthM: 1.1,
        steps: 15,
        treadM: 0.28,
        riserM: 0.18,
        waistThicknessM: 0.15,
      },
    ],
    landings: [{ id: 'ld-1', name: '轉台1', lengthM: 2.2, widthM: 1.1 }],
    underWallMode: 'auto_triangle',
    customUnderWallWidthM: 4.2,
    customUnderWallHeightM: 2.7,
    underWallDoorDeductSqm: 0,
  };
}

describe('stair geometry and floor-height stairwell wall generation', () => {
  it('computes accurate riser height from floor height and total steps', () => {
    expect(computeRiserFromFloorHeight(3.2, 18)).toBeCloseTo(3.2 / 18, 4);
    expect(computeRiserFromFloorHeight(0, 18)).toBe(0);
    expect(computeRiserFromFloorHeight(3.2, 0)).toBe(0);
  });

  it('computes tread, riser, landing, sloped soffit, stepped side face, under-wall, and nosing length', () => {
    const stair = makeStraightStair();
    const g = computeStairGeometry(stair, 'cm');

    // Run = 15 * 0.28 = 4.2m, Rise = 15 * 0.18 = 2.7m, Slope = sqrt(4.2^2 + 2.7^2) = sqrt(24.93) ≈ 4.992995
    const expectedSlope = Math.hypot(4.2, 2.7);
    expect(g.totalSteps).toBe(15);
    expect(g.treadAreaSqm).toBeCloseTo(15 * 1.1 * 0.28, 4); // 4.62
    expect(g.riserAreaSqm).toBeCloseTo(15 * 1.1 * 0.18, 4); // 2.97
    expect(g.frontStepAreaSqm).toBeCloseTo(7.59, 4);
    expect(g.landingTopAreaSqm).toBeCloseTo(2.42, 4);
    expect(g.landingBottomAreaSqm).toBeCloseTo(2.42, 4);
    expect(g.soffitSlopeAreaSqm).toBeCloseTo(expectedSlope * 1.1, 4);
    // Single side = 15 * (0.28 * 0.18 / 2) + expectedSlope * 0.15 = 0.378 + 0.74895 = 1.12695
    expect(g.sideSingleAreaSqm).toBeCloseTo(0.378 + expectedSlope * 0.15, 4);
    // Under-wall auto triangle = 4.2 * 2.7 / 2 = 5.67
    expect(g.underWallAreaSqm).toBeCloseTo(5.67, 4);
    // Nosing length = 15 * 1.1 = 16.5m
    expect(g.nosingTotalLengthM).toBeCloseTo(16.5, 4);
  });

  it('generates stairwell walls automatically from floor height for straight and U-turn layouts', () => {
    const straightWalls = generateStairwellWalls(makeStraightStair());
    expect(straightWalls).toHaveLength(3);
    expect(straightWalls.every((w) => w.heightM === 2.7)).toBe(true);
    // Side walls = run(4.2) + landing width(1.1) = 5.3m
    expect(straightWalls[0].lengthM).toBeCloseTo(5.3, 4);

    const uStair = createDefaultStairConfig('u_turn');
    uStair.floorHeightM = 3.2;
    const uWalls = generateStairwellWalls(uStair);
    expect(uWalls).toHaveLength(4);
    expect(uWalls.every((w) => w.heightM === 3.2)).toBe(true);
  });
});

describe('stair plaster, stair tile (with nosing & per-step mode), and paint calculators', () => {
  function makeStairRoom(): Room {
    const stair = makeStraightStair();
    return {
      id: 'r-stair',
      name: '樓梯間',
      note: '',
      walls: [{ id: 'w1', name: '梯間左牆', lengthM: 5.0, heightM: 3.0 }], // 15 m2
      floors: [{ id: 'f1', name: '入口平地', lengthM: 2.0, widthM: 2.0 }], // 4 m2
      openings: [],
      stair,
      workItems: [],
    };
  }

  it('calculates stair plastering combining tread/riser, soffit, landing, side faces, under-wall, and stairwell walls', () => {
    const room = makeStairRoom();
    const base = createDefaultWorkItemParams('stair_plaster', DEFAULT_GLOBAL_PRESETS);
    if (base.type !== 'stair_plaster') throw new Error('expected stair_plaster');

    const item: WorkItem = {
      id: 'wi-sp',
      type: 'stair_plaster',
      enabled: true,
      params: {
        ...base,
        includeTreadRiser: true,
        includeLandingTop: true,
        includeSoffit: true,
        includeLandingBottom: true,
        sideFaces: 1,
        includeUnderWall: true,
        includeStairwellWalls: true,
        thicknessCm: 1.5,
        wasteRate: 0.05,
        mortarMode: 'self_mix',
      },
    };
    const res = calculateWorkItem(room, item, 'cm');
    const g = computeStairGeometry(room.stair, 'cm');
    const expectedArea =
      g.frontStepAreaSqm +
      g.landingTopAreaSqm +
      g.soffitSlopeAreaSqm +
      g.landingBottomAreaSqm +
      g.sideSingleAreaSqm +
      g.underWallAreaSqm +
      15; // stairwell wall

    expect(res.netAreaSqm).toBeCloseTo(expectedArea, 3);
    expect(res.volumeM3).toBeCloseTo(expectedArea * 0.015 * 1.05, 4);
    expect(res.materials.some((m) => m.name.includes('水泥'))).toBe(true);
    expect(res.materials.some((m) => m.name.includes('沙子'))).toBe(true);
  });

  it('calculates stair tiling with per-step whole-tile mode, separate riser tile, and anti-slip nosing strips', () => {
    const room = makeStairRoom();
    const base = createDefaultWorkItemParams('stair_tile', DEFAULT_GLOBAL_PRESETS);
    if (base.type !== 'stair_tile') throw new Error('expected stair_tile');

    const item: WorkItem = {
      id: 'wi-st',
      type: 'stair_tile',
      enabled: true,
      params: {
        ...base,
        calcMode: 'per_step',
        sameTileForRiser: false,
        brandName: '冠軍',
        modelName: '止滑梯磚',
        tileWidthCm: 30,
        tileHeightCm: 60,
        wasteRate: 0.05,
        riserTile: {
          brandName: '三洋',
          modelName: '踢面灰',
          tileWidthCm: 20,
          tileHeightCm: 60,
          pattern: 'straight',
          wasteRate: 0.05,
          adhesiveCoverageSqmPerBag: 3.0,
        },
        includeLandingTop: true,
        includeNosing: true,
        nosingLengthPerPieceM: 2.4,
        nosingWasteRate: 0.05,
      },
    };
    const res = calculateWorkItem(room, item, 'cm');
    const tileMats = res.materials.filter((m) => m.category === '磁磚');
    expect(tileMats).toHaveLength(2);
    // Per step width 1.1m / 0.6m = ceil(1.833) = 2 pcs/step * 15 steps = 30 pcs for treads
    // Plus landing 2.42 / 0.18 = 13.4444 -> total raw = (30 + 13.4444) * 1.05 = 45.6167
    const treadMat = tileMats.find((m) => m.name.includes('冠軍'));
    expect(treadMat?.rawQty).toBeCloseTo((30 + 2.42 / 0.18) * 1.05, 3);

    // Riser per step: ceil(1.1 / 0.6) = 2 * 15 = 30 * 1.05 = 31.5 pcs
    const riserMat = tileMats.find((m) => m.name.includes('三洋'));
    expect(riserMat?.rawQty).toBeCloseTo(31.5, 3);

    // Nosing: 16.5m * 1.05 = 17.325m -> 17.4 m
    const nosing = res.materials.find((m) => m.name.includes('止滑條'));
    expect(nosing?.rawQty).toBeCloseTo(16.5 * 1.05, 4);
    expect(nosing?.displayQty).toBeCloseTo(17.4, 4);
    expect(nosing?.unit).toBe('m');
  });

  it('calculates wall/ceiling/stair-soffit paint with coats, putty, primer, and aggregates with JSON/handover round-trip', async () => {
    const room = makeStairRoom();
    const paintBase = createDefaultWorkItemParams('paint', DEFAULT_GLOBAL_PRESETS);
    if (paintBase.type !== 'paint') throw new Error('expected paint');

    const paintItem: WorkItem = {
      id: 'wi-paint',
      type: 'paint',
      enabled: true,
      params: {
        ...paintBase,
        includeWalls: true, // 15 m2
        includeCeiling: true, // 4 m2
        includeStairSoffit: false,
        paintType: 'cement',
        colorName: '百合白',
        bucketSize: '1gal',
        coverageSqmPerBucketPerCoat: 36,
        coats: 2,
        wasteRate: 0.05,
        includePutty: true,
        puttyCoverageSqmPerBucket: 25,
        includePrimer: true,
        primerCoverageSqmPerBucket: 40,
      },
    };
    const res = calculateWorkItem(room, paintItem, 'cm');
    expect(res.netAreaSqm).toBeCloseTo(19, 4);
    // Paint: 19 * 2 * 1.05 / 36 = 1.1083 -> 2 buckets
    const paintMat = res.materials.find((m) => m.category === '油漆');
    const puttyMat = res.materials.find((m) => m.name.includes('批土'));
    const primerMat = res.materials.find((m) => m.name.includes('底漆'));
    expect(paintMat?.name).toContain('百合白');
    expect(paintMat?.rawQty).toBeCloseTo((19 * 2 * 1.05) / 36, 4);
    expect(paintMat?.displayQty).toBe(2);
    expect(puttyMat?.rawQty).toBeCloseTo(19 / 25, 4);
    expect(primerMat?.rawQty).toBeCloseTo((19 * 1.05) / 40, 4);

    // Ensure full project aggregation, JSON backup, and handover share link accept new types
    const project: Project = {
      id: 'p-sp',
      name: '樓梯與油漆案場',
      siteDate: '2027-01-02',
      note: '',
      defaultUnit: 'cm',
      updatedAt: '2027-01-02T00:00:00Z',
      rooms: [{ ...room, workItems: [paintItem] }],
    };
    const summary = summarizeProject(project);
    expect(summary.aggregatedMaterials.some((m) => m.category === '油漆')).toBe(true);

    const parsedBackup = parseBackupJson(serializeBackup([project], DEFAULT_GLOBAL_PRESETS));
    expect(parsedBackup.ok).toBe(true);

    const shared = await buildShareUrl('https://example.com/', {
      v: 1,
      scope: 'project',
      projectName: project.name,
      siteDate: project.siteDate,
      note: '',
      defaultUnit: 'cm',
      rooms: project.rooms,
    });
    expect(shared.ok).toBe(true);
    if (shared.ok) {
      const decoded = await decodeShareHash(shared.url);
      expect(decoded.ok).toBe(true);
    }
  });

  it('splits wall cleanly between lower wall tile (up to 180cm) and upper paint (above 180cm) with exact opening overlap', () => {
    const room: Room = {
      id: 'r-split',
      name: '浴室',
      note: '',
      walls: [{ id: 'w1', name: '主牆', lengthM: 4.0, heightM: 2.6 }], // 10.4 m2
      floors: [],
      openings: [
        {
          id: 'o-door',
          type: 'door',
          name: '門',
          widthM: 0.9,
          heightM: 2.1, // 0..2.1m -> 1.8m in lower band, 0.3m in upper band
          count: 1,
          sillHeightM: 0,
          wallId: 'w1',
        },
        {
          id: 'o-win',
          type: 'window',
          name: '窗',
          widthM: 0.6,
          heightM: 0.9, // 0.9..1.8m -> 0.9m in lower band, 0m in upper band
          count: 1,
          sillHeightM: 0.9,
          wallId: 'w1',
        },
      ],
      workItems: [],
    };

    const tileBase = createDefaultWorkItemParams('tile', DEFAULT_GLOBAL_PRESETS);
    const paintBase = createDefaultWorkItemParams('paint', DEFAULT_GLOBAL_PRESETS);
    if (tileBase.type !== 'tile' || paintBase.type !== 'paint') {
      throw new Error('expected tile and paint');
    }

    const lowerTileRes = calculateWorkItem(
      room,
      {
        id: 'wi-lt',
        type: 'tile',
        enabled: true,
        params: { ...tileBase, placement: 'wall', wallHeightLimitM: 1.8 },
      },
      'cm',
    );
    // Lower gross = 4*1.8 = 7.2; ded = 0.9*1.8 (1.62) + 0.6*0.9 (0.54) = 2.16 -> net = 5.04
    expect(lowerTileRes.netAreaSqm).toBeCloseTo(5.04, 4);
    expect(lowerTileRes.title).toContain('貼高180cm');

    const upperPaintRes = calculateWorkItem(
      room,
      {
        id: 'wi-up',
        type: 'paint',
        enabled: true,
        params: {
          ...paintBase,
          includeWalls: true,
          includeCeiling: false,
          wallStartHeightM: 1.8,
        },
      },
      'cm',
    );
    // Upper gross = 4*(2.6-1.8) = 3.2; ded = door 0.9*(2.1-1.8) = 0.27 -> net = 2.93
    expect(upperPaintRes.netAreaSqm).toBeCloseTo(2.93, 4);
    expect(upperPaintRes.title).toContain('180cm以上');

    // Exact partition invariant: lower tile + upper paint == full wall net area (10.4 - 1.89 - 0.54 = 7.97)
    expect(lowerTileRes.netAreaSqm + upperPaintRes.netAreaSqm).toBeCloseTo(7.97, 4);
  });
});
