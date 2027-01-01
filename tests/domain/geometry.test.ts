import { describe, it, expect } from 'vitest';
import {
  safePositive,
  toPing,
  formatLength,
  computeWallGeometry,
  computeFloorGeometry,
  computeWaterproofWallRiseGeometry,
} from '../../src/domain/geometry';
import type { FloorSurface, Opening, WallSurface } from '../../src/domain/types';

const sampleWalls: WallSurface[] = [
  { id: 'w1', name: 'A牆', lengthM: 2.4, heightM: 2.6 },
  { id: 'w2', name: 'B牆', lengthM: 1.8, heightM: 2.6 },
  { id: 'w3', name: 'C牆', lengthM: 2.4, heightM: 2.6 },
  { id: 'w4', name: 'D牆', lengthM: 1.8, heightM: 2.6 },
];

const sampleOpenings: Opening[] = [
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
];

describe('geometry utilities and surface calculations', () => {
  it('sanitizes negative, zero, NaN, and Infinity inputs via safePositive', () => {
    expect(safePositive(-5)).toBe(0);
    expect(safePositive(0)).toBe(0);
    expect(safePositive(Number.NaN)).toBe(0);
    expect(safePositive(Number.POSITIVE_INFINITY)).toBe(0);
    expect(safePositive(2.5)).toBe(2.5);
  });

  it('converts sqm to ping and formats length according to unit', () => {
    expect(toPing(10)).toBeCloseTo(3.025, 4);
    expect(formatLength(2.4, 'cm')).toBe('240');
    expect(formatLength(2.45, 'm')).toBe('2.45');
  });

  it('calculates main bathroom 4 walls minus door and window with transparent formula', () => {
    const res = computeWallGeometry(sampleWalls, sampleOpenings, 'all', 'cm');
    expect(res.grossAreaSqm).toBeCloseTo(21.84, 4);
    expect(res.deductionAreaSqm).toBeCloseTo(2.325, 4);
    expect(res.netAreaSqm).toBeCloseTo(19.515, 4);
    expect(res.netPing).toBeCloseTo(19.515 * 0.3025, 4);
    expect(res.deductionExceedsGross).toBe(false);
    expect(res.unassignedOpeningsWarningCount).toBe(0);
    expect(res.formulaText).toContain('240×260');
    expect(res.formulaText).toContain('浴室門');
    expect(res.formulaText).toContain('氣窗');
  });

  it('skips all_walls openings on partial wall selection and reports unassigned warning count', () => {
    const res = computeWallGeometry(sampleWalls, sampleOpenings, ['w2'], 'cm');
    // w2 = 1.8 * 2.6 = 4.68; only o2 (bound to w2 = 0.54) is deducted; o1 (all_walls) skipped with warning
    expect(res.grossAreaSqm).toBeCloseTo(4.68, 4);
    expect(res.deductionAreaSqm).toBeCloseTo(0.54, 4);
    expect(res.netAreaSqm).toBeCloseTo(4.14, 4);
    expect(res.unassignedOpeningsWarningCount).toBe(1);
  });

  it('clamps netArea to 0 and flags deductionExceedsGross when openings exceed wall area', () => {
    const tinyWall: WallSurface[] = [{ id: 'w1', name: '小牆', lengthM: 1, heightM: 1 }];
    const hugeDoor: Opening[] = [
      {
        id: 'o1',
        type: 'door',
        name: '大門',
        widthM: 1.5,
        heightM: 2.1,
        count: 1,
        sillHeightM: 0,
        wallId: 'w1',
      },
    ];
    const res = computeWallGeometry(tinyWall, hugeDoor, 'all', 'cm');
    expect(res.netAreaSqm).toBe(0);
    expect(res.deductionExceedsGross).toBe(true);
  });

  it('sums multi-rectangle floors without floor opening deductions', () => {
    const floors: FloorSurface[] = [
      { id: 'f1', name: '乾區', lengthM: 1.5, widthM: 1.8 },
      { id: 'f2', name: '濕區', lengthM: 0.9, widthM: 1.8 },
    ];
    const res = computeFloorGeometry(floors, 'all', 'cm');
    expect(res.grossAreaSqm).toBeCloseTo(4.32, 4);
    expect(res.netAreaSqm).toBeCloseTo(4.32, 4);
    expect(res.formulaText).toContain('150×180');
    expect(res.formulaText).toContain('90×180');
  });

  it('computes waterproof wall rise overlaps accurately for 30cm, 180cm, and full height', () => {
    // 30cm rise: wall total length 8.4m * 0.3 = 2.52; door (sill 0) overlap 0.3 -> 0.255; window (sill 0.9) overlap 0
    const rise30 = computeWaterproofWallRiseGeometry(sampleWalls, sampleOpenings, 'all', 0.3, 'cm');
    expect(rise30.grossAreaSqm).toBeCloseTo(2.52, 4);
    expect(rise30.deductionAreaSqm).toBeCloseTo(0.255, 4);
    expect(rise30.netAreaSqm).toBeCloseTo(2.265, 4);
    expect(rise30.selectedWallTotalLengthM).toBeCloseTo(8.4, 4);

    // 180cm rise: 8.4 * 1.8 = 15.12; door overlap 1.8 -> 1.53; window (sill 0.9..1.8) overlap 0.9 -> 0.54
    const rise180 = computeWaterproofWallRiseGeometry(sampleWalls, sampleOpenings, 'all', 1.8, 'cm');
    expect(rise180.grossAreaSqm).toBeCloseTo(15.12, 4);
    expect(rise180.deductionAreaSqm).toBeCloseTo(2.07, 4);
    expect(rise180.netAreaSqm).toBeCloseTo(13.05, 4);

    // full height: all_walls door deducted in full (0.85 * 2.1 = 1.785), window deducted (0.6 * 0.9 = 0.54)
    const riseFull = computeWaterproofWallRiseGeometry(
      sampleWalls,
      sampleOpenings,
      'all',
      'full',
      'cm',
    );
    expect(riseFull.grossAreaSqm).toBeCloseTo(21.84, 4);
    expect(riseFull.deductionAreaSqm).toBeCloseTo(2.325, 4);
    expect(riseFull.netAreaSqm).toBeCloseTo(19.515, 4);
  });

  it('clamps extreme opening overlaps when sill exceeds wall height or opening taller than wall', () => {
    const halfWall: WallSurface[] = [{ id: 'w1', name: '半牆', lengthM: 2.0, heightM: 1.2 }];
    const extremeOpenings: Opening[] = [
      {
        id: 'oHigh',
        type: 'window',
        name: '高窗',
        widthM: 1.0,
        heightM: 0.6,
        count: 1,
        sillHeightM: 1.5, // above 1.2m wall
        wallId: 'w1',
      },
      {
        id: 'oTall',
        type: 'door',
        name: '超高門',
        widthM: 0.5,
        heightM: 3.0, // taller than 1.2m wall
        count: 1,
        sillHeightM: 0,
        wallId: 'w1',
      },
    ];
    const res = computeWaterproofWallRiseGeometry(halfWall, extremeOpenings, 'all', 'full', 'cm');
    // gross = 2.0 * 1.2 = 2.4; oHigh overlap = 0; oTall overlap clamped to 1.2 -> 0.5 * 1.2 = 0.6
    expect(res.grossAreaSqm).toBeCloseTo(2.4, 4);
    expect(res.deductionAreaSqm).toBeCloseTo(0.6, 4);
    expect(res.netAreaSqm).toBeCloseTo(1.8, 4);
  });
});
