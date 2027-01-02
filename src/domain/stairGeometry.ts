import { generateId } from '../storage/repository';
import { formatLength, formatNumber, safeNonNegative, safePositive } from './geometry';
import type { StairConfig, StairLayout, Unit, WallSurface } from './types';

export interface StairGeometryResult {
  totalSteps: number;
  totalRunM: number;
  totalRiseM: number;
  totalSlopeLengthM: number;
  treadAreaSqm: number;
  riserAreaSqm: number;
  frontStepAreaSqm: number;
  landingTopAreaSqm: number;
  soffitSlopeAreaSqm: number;
  landingBottomAreaSqm: number;
  sideSingleAreaSqm: number;
  underWallAreaSqm: number;
  nosingTotalLengthM: number;
  formulaSummary: string;
}

export function computeRiserFromFloorHeight(floorHeightM: number, totalSteps: number): number {
  const h = safePositive(floorHeightM);
  const n = Math.floor(safePositive(totalSteps));
  if (h <= 0 || n <= 0) return 0;
  return h / n;
}

export function createDefaultStairConfig(layout: StairLayout = 'u_turn'): StairConfig {
  if (layout === 'straight') {
    return {
      layout: 'straight',
      floorHeightM: 3.2,
      flights: [
        {
          id: generateId('fl'),
          name: '第1段',
          widthM: 1.1,
          steps: 17,
          treadM: 0.28,
          riserM: Number((3.2 / 17).toFixed(4)),
          waistThicknessM: 0.15,
        },
      ],
      landings: [],
      underWallMode: 'auto_triangle',
      customUnderWallWidthM: 4.76,
      customUnderWallHeightM: 3.2,
      underWallDoorDeductSqm: 0,
    };
  }

  if (layout === 'l_turn') {
    return {
      layout: 'l_turn',
      floorHeightM: 3.2,
      flights: [
        {
          id: generateId('fl'),
          name: '下段梯',
          widthM: 1.1,
          steps: 9,
          treadM: 0.28,
          riserM: Number((3.2 / 18).toFixed(4)),
          waistThicknessM: 0.15,
        },
        {
          id: generateId('fl'),
          name: '上段梯',
          widthM: 1.1,
          steps: 9,
          treadM: 0.28,
          riserM: Number((3.2 / 18).toFixed(4)),
          waistThicknessM: 0.15,
        },
      ],
      landings: [{ id: generateId('ld'), name: '轉角平台', lengthM: 1.1, widthM: 1.1 }],
      underWallMode: 'auto_triangle',
      customUnderWallWidthM: 2.52,
      customUnderWallHeightM: 1.6,
      underWallDoorDeductSqm: 0,
    };
  }

  // Default: U-turn double-flight stair (most common in Taiwan townhouses & buildings)
  return {
    layout: 'u_turn',
    floorHeightM: 3.2,
    flights: [
      {
        id: generateId('fl'),
        name: '下段梯',
        widthM: 1.1,
        steps: 9,
        treadM: 0.28,
        riserM: Number((3.2 / 18).toFixed(4)),
        waistThicknessM: 0.15,
      },
      {
        id: generateId('fl'),
        name: '上段梯',
        widthM: 1.1,
        steps: 9,
        treadM: 0.28,
        riserM: Number((3.2 / 18).toFixed(4)),
        waistThicknessM: 0.15,
      },
    ],
    landings: [{ id: generateId('ld'), name: '中間轉台', lengthM: 2.3, widthM: 1.1 }],
    underWallMode: 'auto_triangle',
    customUnderWallWidthM: 2.52,
    customUnderWallHeightM: 1.6,
    underWallDoorDeductSqm: 0,
  };
}

/**
 * Generates stairwell perimeter walls using stair layout dimensions and floorHeightM.
 */
export function generateStairwellWalls(stair: StairConfig): WallSurface[] {
  const heightM = safePositive(stair.floorHeightM) || 3.2;
  const f1 = stair.flights[0];
  const f2 = stair.flights[1];
  const landing1 = stair.landings[0];

  const f1Run = f1 ? safePositive(f1.steps) * safePositive(f1.treadM) : 0;
  const f2Run = f2 ? safePositive(f2.steps) * safePositive(f2.treadM) : 0;
  const f1Width = f1 ? safePositive(f1.widthM) : 1.1;
  const landingLen = landing1 ? safePositive(landing1.lengthM) : f1Width * 2 + 0.1;
  const landingDepth = landing1 ? safePositive(landing1.widthM) : 0;

  if (stair.layout === 'straight') {
    const totalLen = f1Run + landingDepth;
    return [
      { id: generateId('wall'), name: '梯間左側牆', lengthM: Number(totalLen.toFixed(3)), heightM },
      { id: generateId('wall'), name: '梯間右側牆', lengthM: Number(totalLen.toFixed(3)), heightM },
      { id: generateId('wall'), name: '梯間背牆', lengthM: Number(f1Width.toFixed(3)), heightM },
    ];
  }

  if (stair.layout === 'l_turn') {
    const sideA = f1Run + (landingDepth || f1Width);
    const sideB = f2Run + (landing1 ? safePositive(landing1.lengthM) : f1Width);
    return [
      { id: generateId('wall'), name: '下段外側牆', lengthM: Number(sideA.toFixed(3)), heightM },
      { id: generateId('wall'), name: '上段外側牆', lengthM: Number(sideB.toFixed(3)), heightM },
      { id: generateId('wall'), name: '下段內側牆', lengthM: Number(f1Run.toFixed(3)), heightM },
      { id: generateId('wall'), name: '上段內側牆', lengthM: Number(f2Run.toFixed(3)), heightM },
    ];
  }

  // U-turn stairwell: 2 long side walls + landing back wall + entry wall
  const maxRun = Math.max(f1Run, f2Run);
  const wellLen = maxRun + landingDepth;
  const wellWidth = landing1 ? landingLen : f1Width * 2 + 0.1;

  return [
    { id: generateId('wall'), name: '梯間左長牆', lengthM: Number(wellLen.toFixed(3)), heightM },
    { id: generateId('wall'), name: '梯間右長牆', lengthM: Number(wellLen.toFixed(3)), heightM },
    { id: generateId('wall'), name: '轉台背牆', lengthM: Number(wellWidth.toFixed(3)), heightM },
    { id: generateId('wall'), name: '梯口對牆', lengthM: Number(wellWidth.toFixed(3)), heightM },
  ];
}

export function computeStairGeometry(
  stair: StairConfig | undefined,
  unit: Unit,
): StairGeometryResult {
  if (!stair) {
    return {
      totalSteps: 0,
      totalRunM: 0,
      totalRiseM: 0,
      totalSlopeLengthM: 0,
      treadAreaSqm: 0,
      riserAreaSqm: 0,
      frontStepAreaSqm: 0,
      landingTopAreaSqm: 0,
      soffitSlopeAreaSqm: 0,
      landingBottomAreaSqm: 0,
      sideSingleAreaSqm: 0,
      underWallAreaSqm: 0,
      nosingTotalLengthM: 0,
      formulaSummary: '尚未設定樓梯尺寸',
    };
  }

  let totalSteps = 0;
  let totalRunM = 0;
  let totalRiseM = 0;
  let totalSlopeLengthM = 0;
  let treadAreaSqm = 0;
  let riserAreaSqm = 0;
  let soffitSlopeAreaSqm = 0;
  let sideSingleAreaSqm = 0;
  let nosingTotalLengthM = 0;
  const flightDesc: string[] = [];

  for (const fl of stair.flights) {
    const w = safePositive(fl.widthM);
    const n = Math.floor(safePositive(fl.steps));
    const t = safePositive(fl.treadM);
    const r = safePositive(fl.riserM);
    const d = safePositive(fl.waistThicknessM);
    if (n <= 0) continue;

    const runM = n * t;
    const riseM = n * r;
    const slopeM = Math.hypot(runM, riseM);

    totalSteps += n;
    totalRunM += runM;
    totalRiseM += riseM;
    totalSlopeLengthM += slopeM;
    treadAreaSqm += n * w * t;
    riserAreaSqm += n * w * r;
    soffitSlopeAreaSqm += slopeM * w;
    // Stepped triangles (N * T * R / 2) + inclined waist slab edge (slope * d)
    sideSingleAreaSqm += (n * t * r) / 2 + slopeM * d;
    nosingTotalLengthM += n * w;

    flightDesc.push(
      `${fl.name}(${n}階 寬${formatLength(w, unit)} 踏${formatLength(t, unit)} 踢${formatLength(r, unit)})`,
    );
  }

  let landingTopAreaSqm = 0;
  const landingDesc: string[] = [];
  for (const ld of stair.landings) {
    const l = safePositive(ld.lengthM);
    const w = safePositive(ld.widthM);
    landingTopAreaSqm += l * w;
    landingDesc.push(`${ld.name}(${formatLength(l, unit)}×${formatLength(w, unit)})`);
  }

  const landingBottomAreaSqm = landingTopAreaSqm;
  const frontStepAreaSqm = treadAreaSqm + riserAreaSqm;

  let rawUnderWall = 0;
  if (stair.underWallMode === 'auto_triangle' && stair.flights.length > 0) {
    const first = stair.flights[0];
    const run = Math.floor(safePositive(first.steps)) * safePositive(first.treadM);
    const rise = Math.floor(safePositive(first.steps)) * safePositive(first.riserM);
    rawUnderWall = (run * rise) / 2;
  } else if (stair.underWallMode === 'custom') {
    rawUnderWall =
      (safePositive(stair.customUnderWallWidthM) * safePositive(stair.customUnderWallHeightM)) / 2;
  }
  const underWallAreaSqm = Math.max(0, rawUnderWall - safeNonNegative(stair.underWallDoorDeductSqm));

  const unitLabel = unit === 'cm' ? 'cm' : 'm';
  const landingPart = landingDesc.length > 0 ? `＋轉台[${landingDesc.join('+')}]` : '';
  const formulaSummary = `樓梯[${unitLabel}] ${flightDesc.join(' + ') || '無梯段'}${landingPart}（總${totalSteps}階、斜長${formatNumber(totalSlopeLengthM, 2)}m）`;

  return {
    totalSteps,
    totalRunM,
    totalRiseM,
    totalSlopeLengthM,
    treadAreaSqm,
    riserAreaSqm,
    frontStepAreaSqm,
    landingTopAreaSqm,
    soffitSlopeAreaSqm,
    landingBottomAreaSqm,
    sideSingleAreaSqm,
    underWallAreaSqm,
    nosingTotalLengthM,
    formulaSummary,
  };
}
