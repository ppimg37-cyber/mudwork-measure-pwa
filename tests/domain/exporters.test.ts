import { describe, it, expect } from 'vitest';
import { summarizeProject } from '../../src/domain/aggregator';
import {
  formatLineDetailedReport,
  formatLineMaterialSummary,
  formatLinePerRoomWithFormulas,
  formatProjectCsv,
  parseBackupJson,
  serializeBackup,
} from '../../src/domain/exporters';
import { createDefaultWorkItemParams, DEFAULT_GLOBAL_PRESETS } from '../../src/domain/presets';
import type { Project } from '../../src/domain/types';

function makeSampleProject(): Project {
  const tileBase = createDefaultWorkItemParams('tile', DEFAULT_GLOBAL_PRESETS);
  if (tileBase.type !== 'tile') throw new Error('expected tile');
  return {
    id: 'p1',
    name: '大安區林宅 3F',
    siteDate: '2027-01-01',
    note: '現場先叫壁磚與益膠泥',
    defaultUnit: 'cm',
    updatedAt: '2027-01-01T00:00:00Z',
    rooms: [
      {
        id: 'r1',
        name: '主浴',
        note: '窗台加做人造石',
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
        ],
        workItems: [
          {
            id: 't1',
            type: 'tile',
            enabled: true,
            params: {
              ...tileBase,
              placement: 'wall',
              modelName: '冠軍霧灰',
              tileWidthCm: 30,
              tileHeightCm: 60,
              piecesPerBox: 8,
            },
          },
        ],
      },
    ],
  };
}

describe('LINE, CSV, and JSON exporters', () => {
  it('formats LINE material summary and detailed report cleanly for mobile reading', () => {
    const project = makeSampleProject();
    const summary = summarizeProject(project);

    const brief = formatLineMaterialSummary(project, summary);
    expect(brief).toContain('【泥作叫料清單】大安區林宅 3F');
    expect(brief).toContain('日期：2027-01-01');
    expect(brief).toContain('冠軍霧灰');
    expect(brief).toContain('箱');
    expect(brief).toContain('【各空間叫料明細】');
    expect(brief).toContain('■ 主浴');
    expect(brief).not.toContain('（（');
    expect(brief).not.toContain('））');
    expect(brief).toContain('合併進位');

    const perRoomFormulas = formatLinePerRoomWithFormulas(project, summary);
    expect(perRoomFormulas).toContain('【各空間叫料與計算式】大安區林宅 3F');
    expect(perRoomFormulas).toContain('■ 主浴');
    expect(perRoomFormulas).toContain('【面積／長度計算式】');
    expect(perRoomFormulas).toContain('全牆淨面積：');
    expect(perRoomFormulas).toContain('地坪面積：');
    expect(perRoomFormulas).toContain('【材料叫料與算式】');
    expect(perRoomFormulas).toContain('└ ');

    const detailed = formatLineDetailedReport(project, summary);
    expect(detailed).toContain('【泥作丈量明細】大安區林宅 3F');
    expect(detailed).toContain('■ 主浴');
    expect(detailed).toContain('牆面淨面積：');
    expect(detailed).toContain('地坪淨面積：');
    // Wall & floor summaries should be on separate lines so mobile LINE does not wrap awkwardly
    expect(detailed).not.toMatch(/牆面淨面積：.*｜地坪淨面積：/);
    expect(detailed).toContain('浴室門');
    expect(detailed).toContain('m²');
    expect(detailed).toContain('坪');
    // Material lines should put order quantity first without verbose inline formula tail
    expect(detailed).not.toContain('｜81 m²');
    expect(detailed).toContain('【全案場叫料總表（合併進位）】');
  });

  it('outputs UTF-8 BOM CSV with RFC4180 escaping and Excel formula injection protection', () => {
    const project = makeSampleProject();
    project.name = '=CMD("bad"), "林宅"\n3F';
    const summary = summarizeProject(project);
    const csv = formatProjectCsv(project, summary);

    expect(csv.charCodeAt(0)).toBe(0xfeff);
    // Formula prefix escaped with single quote and quotes doubled inside quoted field
    expect(csv).toContain(`"'=CMD(""bad""), ""林宅""\n3F"`);
    expect(csv).toContain('全案場叫料彙總');
  });

  it('serializes and validates JSON backup payloads, rejecting corrupted or incompatible files', () => {
    const project = makeSampleProject();
    const raw = serializeBackup([project], DEFAULT_GLOBAL_PRESETS);
    const okRes = parseBackupJson(raw);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.payload.projects).toHaveLength(1);
      expect(okRes.payload.projects[0].name).toBe('大安區林宅 3F');
    }

    const badJson = parseBackupJson('{not-valid-json');
    expect(badJson.ok).toBe(false);

    const wrongVersion = parseBackupJson(
      JSON.stringify({ schemaVersion: 99, projects: [], globalPresets: DEFAULT_GLOBAL_PRESETS }),
    );
    expect(wrongVersion.ok).toBe(false);

    const missingProjects = parseBackupJson(JSON.stringify({ schemaVersion: 1 }));
    expect(missingProjects.ok).toBe(false);

    const malformedNested = parseBackupJson(
      JSON.stringify({
        schemaVersion: 1,
        globalPresets: { brick: { halfBrickPerSqm: 'bad' } },
        projects: [
          {
            id: 'p-bad',
            name: '殘缺案場',
            rooms: [{ id: 'r1', name: '主浴', walls: 'not-array' }],
          },
        ],
      }),
    );
    expect(malformedNested.ok).toBe(false);
  });
});
