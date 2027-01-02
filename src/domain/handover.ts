import { generateId } from '../storage/repository';
import type { Project, Room, Unit, WorkItem } from './types';

export const MAX_SHARE_URL_LENGTH = 6000;
const MAX_DECODED_BYTES = 512 * 1024;
const SHARE_PREFIX = '#share=';
const VALID_WORK_ITEM_TYPES = new Set([
  'brick',
  'plaster',
  'tile',
  'concrete',
  'waterproof',
  'stair_plaster',
  'stair_tile',
  'paint',
  'wall_finish',
  'floor_tile_system',
  'window_waterproof',
]);

export interface SharePayload {
  v: 1;
  scope: 'project' | 'room';
  projectName: string;
  siteDate: string;
  note: string;
  defaultUnit: Unit;
  rooms: Room[];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(b64url)) return null;
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function gzipBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    await writer.write(input as BufferSource);
    await writer.close();
    const out = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

async function gunzipBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    const writePromise = writer.write(input as BufferSource).then(() => writer.close());
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_DECODED_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    await writePromise;
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return merged;
  } catch {
    return null;
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidRoom(raw: unknown): raw is Room {
  if (
    !isObjectRecord(raw) ||
    typeof raw.id !== 'string' ||
    typeof raw.name !== 'string' ||
    typeof raw.note !== 'string' ||
    !Array.isArray(raw.walls) ||
    !Array.isArray(raw.floors) ||
    !Array.isArray(raw.openings) ||
    !Array.isArray(raw.workItems)
  ) {
    return false;
  }
  for (const w of raw.walls) {
    if (
      !isObjectRecord(w) ||
      typeof w.id !== 'string' ||
      typeof w.name !== 'string' ||
      !isFiniteNumber(w.lengthM) ||
      !isFiniteNumber(w.heightM)
    ) {
      return false;
    }
  }
  for (const f of raw.floors) {
    if (
      !isObjectRecord(f) ||
      typeof f.id !== 'string' ||
      typeof f.name !== 'string' ||
      !isFiniteNumber(f.lengthM) ||
      !isFiniteNumber(f.widthM)
    ) {
      return false;
    }
  }
  for (const o of raw.openings) {
    if (
      !isObjectRecord(o) ||
      typeof o.id !== 'string' ||
      typeof o.name !== 'string' ||
      !isFiniteNumber(o.widthM) ||
      !isFiniteNumber(o.heightM) ||
      !isFiniteNumber(o.count) ||
      !isFiniteNumber(o.sillHeightM) ||
      typeof o.wallId !== 'string'
    ) {
      return false;
    }
  }
  for (const wi of raw.workItems) {
    if (
      !isObjectRecord(wi) ||
      typeof wi.id !== 'string' ||
      typeof wi.type !== 'string' ||
      !VALID_WORK_ITEM_TYPES.has(wi.type) ||
      typeof wi.enabled !== 'boolean' ||
      !isObjectRecord(wi.params) ||
      wi.params.type !== wi.type
    ) {
      return false;
    }
  }
  return true;
}

export async function encodeSharePayload(
  payload: SharePayload,
): Promise<{ ok: true; hash: string } | { ok: false; error: string }> {
  try {
    const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
    const compressed = await gzipBytes(jsonBytes);
    const useGzip = compressed !== null && compressed.length < jsonBytes.length;
    const mode = useGzip ? 'g' : 'u';
    const b64 = bytesToBase64Url(useGzip ? compressed : jsonBytes);
    return { ok: true, hash: `${SHARE_PREFIX}v1.${mode}.${b64}` };
  } catch {
    return { ok: false, error: '無法編碼交接連結，請改用匯出 JSON 備份檔。' };
  }
}

export async function buildShareUrl(
  baseUrl: string,
  payload: SharePayload,
): Promise<{ ok: true; url: string; length: number } | { ok: false; error: string }> {
  const encoded = await encodeSharePayload(payload);
  if (!encoded.ok) return encoded;
  const cleanBase = baseUrl.split('#')[0];
  const url = `${cleanBase}${encoded.hash}`;
  if (url.length > MAX_SHARE_URL_LENGTH) {
    return {
      ok: false,
      error: `交接連結長度（${url.length} 字元）超過上限 ${MAX_SHARE_URL_LENGTH} 字元，容易被 LINE 截斷；請改選「只分享單一空間」或改傳 JSON 備份檔。`,
    };
  }
  return { ok: true, url, length: url.length };
}

export async function decodeShareHash(
  hashOrUrl: string,
): Promise<{ ok: true; payload: SharePayload } | { ok: false; error: string }> {
  const idx = hashOrUrl.indexOf(SHARE_PREFIX);
  if (idx === -1) {
    return { ok: false, error: '網址中不含有效的交接資料片段。' };
  }
  const token = hashOrUrl.slice(idx + SHARE_PREFIX.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1' || (parts[1] !== 'g' && parts[1] !== 'u')) {
    return { ok: false, error: '不支援的交接連結格式或版本，請確認連結是否完整複製。' };
  }

  const rawBytes = base64UrlToBytes(parts[2]);
  if (!rawBytes) {
    return { ok: false, error: '交接連結已損毀或不完整，請對方重新複製連結。' };
  }

  const jsonBytes = parts[1] === 'g' ? await gunzipBytes(rawBytes) : rawBytes;
  if (!jsonBytes) {
    return { ok: false, error: '無法解壓交接連結內容，請確認連結未被截斷。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(jsonBytes));
  } catch {
    return { ok: false, error: '交接資料格式異常，無法解析。' };
  }

  if (
    !isObjectRecord(parsed) ||
    parsed.v !== 1 ||
    (parsed.scope !== 'project' && parsed.scope !== 'room') ||
    typeof parsed.projectName !== 'string' ||
    typeof parsed.siteDate !== 'string' ||
    typeof parsed.note !== 'string' ||
    (parsed.defaultUnit !== 'cm' && parsed.defaultUnit !== 'm') ||
    !Array.isArray(parsed.rooms) ||
    parsed.rooms.length === 0 ||
    !parsed.rooms.every(isValidRoom)
  ) {
    return { ok: false, error: '交接資料結構不完整，已拒絕匯入以保護現有案場。' };
  }

  return { ok: true, payload: parsed as unknown as SharePayload };
}

function makeUniqueRoomName(baseName: string, usedNames: Set<string>): string {
  const clean = baseName.trim() || '匯入空間';
  if (!usedNames.has(clean)) {
    usedNames.add(clean);
    return clean;
  }
  const firstCandidate = `${clean}（匯入）`;
  if (!usedNames.has(firstCandidate)) {
    usedNames.add(firstCandidate);
    return firstCandidate;
  }
  let n = 2;
  while (usedNames.has(`${clean}（匯入${n}）`)) {
    n += 1;
  }
  const nextName = `${clean}（匯入${n}）`;
  usedNames.add(nextName);
  return nextName;
}

function remapIds(ids: string[] | 'all', map: Map<string, string>): string[] | 'all' {
  if (ids === 'all') return 'all';
  const mapped = ids.map((oldId) => map.get(oldId)).filter((v): v is string => Boolean(v));
  return mapped.length === 0 ? 'all' : mapped;
}

/**
 * Clones an incoming room with brand-new IDs across walls, floors, openings, and workItems,
 * remapping every bound wallId / selectedWallIds / selectedFloorIds reference.
 */
export function rekeyRoomForMerge(room: Room, existingRoomNames: string[]): Room {
  const usedNames = new Set(existingRoomNames);
  const wallIdMap = new Map<string, string>();
  const floorIdMap = new Map<string, string>();

  const walls = room.walls.map((w) => {
    const newId = generateId('wall');
    wallIdMap.set(w.id, newId);
    return { ...w, id: newId };
  });

  const floors = room.floors.map((f) => {
    const newId = generateId('floor');
    floorIdMap.set(f.id, newId);
    return { ...f, id: newId };
  });

  const openings = room.openings.map((o) => ({
    ...o,
    id: generateId('open'),
    wallId: o.wallId === 'all_walls' ? ('all_walls' as const) : (wallIdMap.get(o.wallId) ?? 'all_walls'),
  }));

  const workItems = room.workItems.map((wi): WorkItem => {
    const clonedParams = structuredClone(wi.params);
    switch (clonedParams.type) {
      case 'brick':
        clonedParams.selectedWallIds = remapIds(clonedParams.selectedWallIds, wallIdMap);
        break;
      case 'plaster':
        clonedParams.selectedWallIds = remapIds(clonedParams.selectedWallIds, wallIdMap);
        clonedParams.selectedFloorIds = remapIds(clonedParams.selectedFloorIds, floorIdMap);
        break;
      case 'tile':
        clonedParams.selectedWallIds = remapIds(clonedParams.selectedWallIds, wallIdMap);
        clonedParams.selectedFloorIds = remapIds(clonedParams.selectedFloorIds, floorIdMap);
        break;
      case 'concrete':
        clonedParams.selectedFloorIds = remapIds(clonedParams.selectedFloorIds, floorIdMap);
        break;
      case 'waterproof':
        clonedParams.selectedWallIds = remapIds(clonedParams.selectedWallIds, wallIdMap);
        clonedParams.selectedFloorIds = remapIds(clonedParams.selectedFloorIds, floorIdMap);
        break;
      case 'stair_plaster':
        clonedParams.selectedWallIds = remapIds(clonedParams.selectedWallIds, wallIdMap);
        break;
      case 'stair_tile':
        clonedParams.selectedWallIds = remapIds(clonedParams.selectedWallIds, wallIdMap);
        break;
      case 'paint':
        clonedParams.selectedWallIds = remapIds(clonedParams.selectedWallIds, wallIdMap);
        clonedParams.selectedFloorIds = remapIds(clonedParams.selectedFloorIds, floorIdMap);
        break;
    }
    return {
      ...wi,
      id: generateId('wi'),
      params: clonedParams,
    };
  });

  return {
    ...room,
    id: generateId('room'),
    name: makeUniqueRoomName(room.name, usedNames),
    walls,
    floors,
    openings,
    workItems,
  };
}

export function mergeRoomsIntoProject(target: Project, incomingRooms: Room[]): Project {
  const existingNames = target.rooms.map((r) => r.name);
  const appended: Room[] = [];
  for (const room of incomingRooms) {
    const rekeyed = rekeyRoomForMerge(room, existingNames);
    existingNames.push(rekeyed.name);
    appended.push(rekeyed);
  }
  return {
    ...target,
    updatedAt: new Date().toISOString(),
    rooms: [...target.rooms, ...appended],
  };
}
