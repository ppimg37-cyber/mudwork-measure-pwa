import { describe, it, expect } from 'vitest';
import { summarizeProject } from '../../src/domain/aggregator';
import { createDefaultWorkItemParams, DEFAULT_GLOBAL_PRESETS } from '../../src/domain/presets';
import type { Project, Room, WorkItem } from '../../src/domain/types';

function makeTileItem(
  id: string,
  placement: 'wall' | 'floor',
  w: number,
  h: number,
  modelName: string,
  piecesPerBox?: number,
  adhCov = 3.0,
): WorkItem {
  const base = createDefaultWorkItemParams('tile', DEFAULT_GLOBAL_PRESETS);
  if (base.type !== 'tile') throw new Error('expected tile');
  return {
    id,
    type: 'tile',
    enabled: true,
    params: {
      ...base,
      placement,
      modelName,
      tileWidthCm: w,
      tileHeightCm: h,
      piecesPerBox,
      wasteRate: 0.05,
      adhesiveCoverageSqmPerBag: adhCov,
      includeGrout: false,
    },
  };
}

describe('project material aggregator', () => {
  it('merges raw quantities across rooms before ceiling (avoids double-rounding over-ordering)', () => {
    const project: Project = {
      id: 'p1',
      name: '林宅 3F',
      siteDate: '2027-01-01',
      note: '',
      defaultUnit: 'cm',
      updatedAt: '2027-01-01T00:00:00Z',
      rooms: [
        {
          id: 'r1',
          name: '主浴',
          note: '',
          walls: [
            { id: 'w1', name: 'A牆', lengthM: 2.4, heightM: 2.6 },
            { id: 'w2', name: 'B牆', lengthM: 1.8, heightM: 2.6 },
            { id: 'w3', name: 'C牆', lengthM: 2.4, heightM: 2.6 },
            { id: 'w4', name: 'D牆', lengthM: 1.8, heightM: 2.6 },
          ],
          floors: [{ id: 'f1', name: '地坪', lengthM: 2.4, widthM: 1.8 }],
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
          workItems: [
            makeTileItem('t1', 'wall', 30, 60, '冠軍霧灰', 8, 3.0), // adhesive raw 6.83025
            makeTileItem('t2', 'floor', 30, 30, '霧面止滑', undefined, 4.0), // adhesive raw 1.134
          ],
        },
      ],
    };

    const summary = summarizeProject(project);
    const adh = summary.aggregatedMaterials.find((m) => m.name.includes('益膠泥'));
    // 6.83025 + 1.134 = 7.96425 -> ceil to 8 (not 7 + 2 = 9)
    expect(adh?.totalRawQty).toBeCloseTo(7.96425, 4);
    expect(adh?.orderQty).toBe(8);
    expect(adh?.sources).toHaveLength(2);
  });

  it('merges same tile across rooms when one specifies piecesPerBox and the other leaves it blank', () => {
    const roomA: Room = {
      id: 'rA',
      name: '主浴',
      note: '',
      walls: [{ id: 'w1', name: '牆', lengthM: 3.6, heightM: 2.4 }], // 8.64 m2 -> 8.64/0.18*1.05 = 50.4 pcs
      floors: [],
      openings: [],
      workItems: [makeTileItem('tA', 'wall', 30, 60, '冠軍霧灰', 8, 3.0)],
    };
    const roomB: Room = {
      id: 'rB',
      name: '客浴',
      note: '',
      walls: [{ id: 'w2', name: '牆', lengthM: 2.87, heightM: 2.4 }], // 6.888 m2 -> 6.888/0.18*1.05 = 40.18 pcs
      floors: [],
      openings: [],
      workItems: [makeTileItem('tB', 'wall', 30, 60, '冠軍霧灰', undefined, 3.0)],
    };
    const project: Project = {
      id: 'p2',
      name: '合併測試',
      siteDate: '2027-01-01',
      note: '',
      defaultUnit: 'cm',
      updatedAt: '2027-01-01T00:00:00Z',
      rooms: [roomA, roomB],
    };

    const summary = summarizeProject(project);
    const tileMats = summary.aggregatedMaterials.filter((m) => m.category === '磁磚');
    expect(tileMats).toHaveLength(1);
    // 50.4 + 40.18 = 90.58 -> 91 pcs -> ceil(91 / 8) = 12 boxes
    expect(tileMats[0].unit).toBe('箱');
    expect(tileMats[0].orderQty).toBe(12);
    expect(tileMats[0].secondaryText).toContain('91 片');
    expect(tileMats[0].hasBoxConflict).toBeFalsy();
  });

  it('splits same tile with conflict warning when rooms specify different piecesPerBox', () => {
    const roomA: Room = {
      id: 'rA',
      name: '主浴',
      note: '',
      walls: [{ id: 'w1', name: '牆', lengthM: 3.6, heightM: 2.4 }],
      floors: [],
      openings: [],
      workItems: [makeTileItem('tA', 'wall', 30, 60, '冠軍霧灰', 8, 3.0)],
    };
    const roomB: Room = {
      id: 'rB',
      name: '客浴',
      note: '',
      walls: [{ id: 'w2', name: '牆', lengthM: 3.6, heightM: 2.4 }],
      floors: [],
      openings: [],
      workItems: [makeTileItem('tB', 'wall', 30, 60, '冠軍霧灰', 6, 3.0)],
    };
    const project: Project = {
      id: 'p3',
      name: '衝突測試',
      siteDate: '2027-01-01',
      note: '',
      defaultUnit: 'cm',
      updatedAt: '2027-01-01T00:00:00Z',
      rooms: [roomA, roomB],
    };

    const summary = summarizeProject(project);
    const tileMats = summary.aggregatedMaterials.filter((m) => m.category === '磁磚');
    expect(tileMats).toHaveLength(2);
    expect(tileMats.every((t) => t.hasBoxConflict === true)).toBe(true);
    expect(tileMats[0].conflictMessage).toContain('不一致');
  });

  it('rounds bulk sand to 0.1 m3 and ready-mix concrete to 0.5 m3 across rooms', () => {
    const concreteBase = createDefaultWorkItemParams('concrete', DEFAULT_GLOBAL_PRESETS);
    if (concreteBase.type !== 'concrete') throw new Error('expected concrete');
    const plasterBase = createDefaultWorkItemParams('plaster', DEFAULT_GLOBAL_PRESETS);
    if (plasterBase.type !== 'plaster') throw new Error('expected plaster');

    const project: Project = {
      id: 'p4',
      name: '散裝進位測試',
      siteDate: '2027-01-01',
      note: '',
      defaultUnit: 'cm',
      updatedAt: '2027-01-01T00:00:00Z',
      rooms: [
        {
          id: 'r1',
          name: '陽台',
          note: '',
          walls: [{ id: 'w1', name: '牆', lengthM: 10, heightM: 2.5 }],
          floors: [{ id: 'f1', name: '地坪', lengthM: 5, widthM: 4.38 }], // ~21.9 m2 * 0.05 * 1.05 = 1.14975 m3
          openings: [],
          workItems: [
            {
              id: 'c1',
              type: 'concrete',
              enabled: true,
              params: { ...concreteBase, thicknessCm: 5, materialMode: 'ready_mix', readyMixStepM3: 0.5 },
            },
            {
              id: 'pl1',
              type: 'plaster',
              enabled: true,
              params: { ...plasterBase, surfaceTarget: 'wall', thicknessCm: 1.5, mortarMode: 'self_mix' },
            },
          ],
        },
      ],
    };

    const summary = summarizeProject(project);
    const readyMix = summary.aggregatedMaterials.find((m) => m.name.includes('預拌混凝土'));
    const sand = summary.aggregatedMaterials.find((m) => m.name.includes('河砂'));
    expect(readyMix?.orderQty).toBeCloseTo(1.5, 4);
    expect(sand?.orderQty).toBeCloseTo(0.5, 4);
  });

  it('aggregates same SKU ready-mix concrete and waterproof material even when step/coverage differ across rooms', () => {
    const concreteBase = createDefaultWorkItemParams('concrete', DEFAULT_GLOBAL_PRESETS);
    const wpBase = createDefaultWorkItemParams('waterproof', DEFAULT_GLOBAL_PRESETS);
    if (concreteBase.type !== 'concrete' || wpBase.type !== 'waterproof') {
      throw new Error('expected concrete and waterproof');
    }
    const project: Project = {
      id: 'p-sku',
      name: '同款合併測試',
      siteDate: '2027-01-01',
      note: '',
      defaultUnit: 'cm',
      updatedAt: '2027-01-01T00:00:00Z',
      rooms: [
        {
          id: 'r1',
          name: '主浴',
          note: '',
          walls: [],
          floors: [{ id: 'f1', name: '地坪', lengthM: 2, widthM: 2 }], // 4 m2
          openings: [],
          workItems: [
            {
              id: 'c1',
              type: 'concrete',
              enabled: true,
              params: { ...concreteBase, thicknessCm: 5, readyMixStepM3: 0.5 },
            },
            {
              id: 'w1',
              type: 'waterproof',
              enabled: true,
              params: { ...wpBase, includeWall: false, coverageSqmPerBucketPerCoat: 15 },
            },
          ],
        },
        {
          id: 'r2',
          name: '客浴',
          note: '',
          walls: [],
          floors: [{ id: 'f2', name: '地坪', lengthM: 2, widthM: 2 }], // 4 m2
          openings: [],
          workItems: [
            {
              id: 'c2',
              type: 'concrete',
              enabled: true,
              params: { ...concreteBase, thicknessCm: 5, readyMixStepM3: 0.1 },
            },
            {
              id: 'w2',
              type: 'waterproof',
              enabled: true,
              params: { ...wpBase, includeWall: false, coverageSqmPerBucketPerCoat: 12 },
            },
          ],
        },
      ],
    };

    const summary = summarizeProject(project);
    const concretes = summary.aggregatedMaterials.filter((m) => m.name === '預拌混凝土');
    const wps = summary.aggregatedMaterials.filter((m) => m.category === '防水材');
    expect(concretes).toHaveLength(1);
    expect(wps).toHaveLength(1);
    expect(concretes[0].sources).toHaveLength(2);
    expect(wps[0].sources).toHaveLength(2);
  });
});
