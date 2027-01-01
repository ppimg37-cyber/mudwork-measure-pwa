import { describe, it, expect } from 'vitest';
import {
  buildShareUrl,
  decodeShareHash,
  MAX_SHARE_URL_LENGTH,
  mergeRoomsIntoProject,
  rekeyRoomForMerge,
  type SharePayload,
} from '../../src/domain/handover';
import { createDefaultWorkItemParams, DEFAULT_GLOBAL_PRESETS } from '../../src/domain/presets';
import type { Project, Room } from '../../src/domain/types';

function makeRoomWithBoundRefs(name = '主浴'): Room {
  const tileParams = createDefaultWorkItemParams('tile', DEFAULT_GLOBAL_PRESETS);
  const brickParams = createDefaultWorkItemParams('brick', DEFAULT_GLOBAL_PRESETS);
  if (tileParams.type !== 'tile' || brickParams.type !== 'brick') {
    throw new Error('expected tile and brick');
  }
  return {
    id: 'r-orig',
    name,
    note: '現場備註',
    walls: [
      { id: 'w-a', name: 'A牆', lengthM: 2.4, heightM: 2.6 },
      { id: 'w-b', name: 'B牆', lengthM: 1.8, heightM: 2.6 },
    ],
    floors: [{ id: 'f-1', name: '主地坪', lengthM: 2.4, widthM: 1.8 }],
    openings: [
      {
        id: 'o-1',
        type: 'window',
        name: '氣窗',
        widthM: 0.6,
        heightM: 0.9,
        count: 1,
        sillHeightM: 0.9,
        wallId: 'w-b',
      },
      {
        id: 'o-2',
        type: 'door',
        name: '門',
        widthM: 0.85,
        heightM: 2.1,
        count: 1,
        sillHeightM: 0,
        wallId: 'all_walls',
      },
    ],
    workItems: [
      {
        id: 'wi-1',
        type: 'tile',
        enabled: true,
        params: { ...tileParams, selectedWallIds: ['w-a'], selectedFloorIds: ['f-1'] },
      },
      {
        id: 'wi-2',
        type: 'brick',
        enabled: true,
        params: { ...brickParams, selectedWallIds: 'all' },
      },
    ],
  };
}

describe('handover share link codec and safe room merge', () => {
  it('encodes and decodes a handover share URL round-trip cleanly', async () => {
    const payload: SharePayload = {
      v: 1,
      scope: 'room',
      projectName: '管理樓-1F',
      siteDate: '2027-01-01',
      note: '2F 梯廳交接',
      defaultUnit: 'cm',
      rooms: [makeRoomWithBoundRefs('2F 梯廳')],
    };

    const built = await buildShareUrl('https://ppimg37-cyber.github.io/mudwork-measure-pwa/', payload);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.url).toContain('#share=v1.');
    expect(built.url.length).toBeLessThanOrEqual(MAX_SHARE_URL_LENGTH);

    const decoded = await decodeShareHash(built.url);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.payload.projectName).toBe('管理樓-1F');
    expect(decoded.payload.rooms).toHaveLength(1);
    expect(decoded.payload.rooms[0].name).toBe('2F 梯廳');
    expect(decoded.payload.rooms[0].openings[0].wallId).toBe('w-b');
  });

  it('rejects oversized share payloads exceeding MAX_SHARE_URL_LENGTH with helpful message', async () => {
    // Generate high-entropy incompressible text so gzip output still exceeds MAX_SHARE_URL_LENGTH
    const randChunk = (seed: number) => {
      let s = seed;
      let out = '';
      for (let i = 0; i < 600; i += 1) {
        s = (s * 1664525 + 1013904223) >>> 0;
        out += String.fromCharCode(33 + (s % 90));
      }
      return out;
    };
    const hugeRooms: Room[] = Array.from({ length: 16 }, (_, idx) => ({
      ...makeRoomWithBoundRefs(`空間-${idx}`),
      note: randChunk(idx + 1),
    }));
    const payload: SharePayload = {
      v: 1,
      scope: 'project',
      projectName: '超大案場',
      siteDate: '2027-01-01',
      note: '',
      defaultUnit: 'cm',
      rooms: hugeRooms,
    };

    const built = await buildShareUrl('https://example.com/', payload);
    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.error).toContain('單一空間');
    }
  });

  it('rejects corrupted or malformed share hashes safely', async () => {
    const bad1 = await decodeShareHash('#share=v1.g.!!!not-base64!!!');
    expect(bad1.ok).toBe(false);

    const bad2 = await decodeShareHash('#share=v2.u.e30');
    expect(bad2.ok).toBe(false);
  });

  it('rekeys all IDs and remaps opening.wallId and workItem selectedWallIds/selectedFloorIds on merge', () => {
    const orig = makeRoomWithBoundRefs('主浴');
    const rekeyed = rekeyRoomForMerge(orig, ['主浴', '走道']);

    expect(rekeyed.id).not.toBe(orig.id);
    expect(rekeyed.name).toBe('主浴（匯入）');

    const newWallA = rekeyed.walls[0].id;
    const newWallB = rekeyed.walls[1].id;
    const newFloor1 = rekeyed.floors[0].id;
    expect(newWallA).not.toBe('w-a');
    expect(newWallB).not.toBe('w-b');
    expect(newFloor1).not.toBe('f-1');

    // Bound opening wallId remapped to newWallB; all_walls preserved
    expect(rekeyed.openings[0].wallId).toBe(newWallB);
    expect(rekeyed.openings[1].wallId).toBe('all_walls');

    // Work item selectedWallIds & selectedFloorIds remapped to new IDs
    const tileWi = rekeyed.workItems[0].params;
    expect(tileWi.type === 'tile' && tileWi.selectedWallIds).toEqual([newWallA]);
    expect(tileWi.type === 'tile' && tileWi.selectedFloorIds).toEqual([newFloor1]);
    const brickWi = rekeyed.workItems[1].params;
    expect(brickWi.type === 'brick' && brickWi.selectedWallIds).toBe('all');
  });

  it('appends incoming rooms into existing project without mutating original rooms', () => {
    const existingRoom = makeRoomWithBoundRefs('主浴');
    const target: Project = {
      id: 'p-1',
      name: '管理樓-1F',
      siteDate: '2027-01-01',
      note: '',
      defaultUnit: 'cm',
      updatedAt: '2027-01-01T00:00:00Z',
      rooms: [existingRoom],
    };

    const incoming = [makeRoomWithBoundRefs('主浴'), makeRoomWithBoundRefs('2F 梯廳')];
    const merged = mergeRoomsIntoProject(target, incoming);

    expect(merged.rooms).toHaveLength(3);
    expect(merged.rooms[0].id).toBe('r-orig');
    expect(merged.rooms[0].name).toBe('主浴');
    expect(merged.rooms[1].name).toBe('主浴（匯入）');
    expect(merged.rooms[2].name).toBe('2F 梯廳');
    expect(new Set(merged.rooms.map((r) => r.id)).size).toBe(3);
  });
});
