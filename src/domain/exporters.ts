import { aggregateRoomMaterials } from './aggregator';
import { formatNumber } from './geometry';
import { DEFAULT_GLOBAL_PRESETS, WORK_ITEM_LABELS } from './presets';
import type { BackupPayload, GlobalPresets, Project, ProjectSummary } from './types';

const SEP_LINE = '━━━━━━━━━━';

function formatAggLine(item: ProjectSummary['aggregatedMaterials'][number]): string {
  const qtyStr =
    item.unit === 'm³' || item.unit === 'm'
      ? formatNumber(item.orderQty, 1)
      : formatNumber(item.orderQty, 0);
  const extra = item.secondaryText ? `（${item.secondaryText.replace(/^實際\s*/, '實算 ')}）` : '';
  const conflict = item.hasBoxConflict ? ' ⚠️每箱片數不一致' : '';
  return `・${item.name}：${qtyStr} ${item.unit}${extra}${conflict}`;
}

function splitFormulaLines(formulaText: string): string[] {
  // Break compound formula text into short mobile-friendly lines
  return formulaText
    .split(/[；→]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function formatLineMaterialSummary(project: Project, summary: ProjectSummary): string {
  const lines: string[] = [
    `【泥作叫料清單】${project.name}`,
    `日期：${project.siteDate}`,
  ];
  if (project.note.trim()) {
    lines.push(`備註：${project.note.trim()}`);
  }
  lines.push(SEP_LINE);

  if (summary.aggregatedMaterials.length === 0) {
    lines.push('（目前尚無已啟用之工項材料）');
  } else {
    for (const mat of summary.aggregatedMaterials) {
      lines.push(formatAggLine(mat));
    }
  }

  const roomsWithMaterials = summary.roomResults
    .map((roomRes) => {
      const room = project.rooms.find((r) => r.id === roomRes.roomId);
      const floorPrefix = room?.floorLevel?.trim() ? `${room.floorLevel.trim()} ` : '';
      const displayRoomName =
        floorPrefix && !roomRes.roomName.startsWith(floorPrefix.trim())
          ? `${floorPrefix}${roomRes.roomName}`
          : roomRes.roomName;
      return {
        displayRoomName,
        materials: aggregateRoomMaterials(roomRes),
      };
    })
    .filter((entry) => entry.materials.length > 0);

  if (roomsWithMaterials.length > 0) {
    lines.push('');
    lines.push(SEP_LINE);
    lines.push('【各空間叫料明細】');
    for (const entry of roomsWithMaterials) {
      lines.push('');
      lines.push(`■ ${entry.displayRoomName}`);
      for (const mat of entry.materials) {
        lines.push(formatAggLine(mat));
      }
    }
  }

  lines.push(SEP_LINE);
  lines.push('※ 全案場合併進位計算，實際叫料請依現場微調');
  return lines.join('\n');
}

export function formatLinePerRoomWithFormulas(
  project: Project,
  summary: ProjectSummary,
  onlyRoomId?: string,
): string {
  const targetRooms = onlyRoomId
    ? summary.roomResults.filter((r) => r.roomId === onlyRoomId)
    : summary.roomResults;

  const lines: string[] = [
    `【各空間叫料與計算式】${project.name}`,
    `日期：${project.siteDate}`,
  ];
  if (project.note.trim()) {
    lines.push(`備註：${project.note.trim()}`);
  }

  for (const roomRes of targetRooms) {
    const room = project.rooms.find((r) => r.id === roomRes.roomId);
    const floorPrefix = room?.floorLevel?.trim() ? `${room.floorLevel.trim()} ` : '';
    const displayRoomName =
      floorPrefix && !roomRes.roomName.startsWith(floorPrefix.trim())
        ? `${floorPrefix}${roomRes.roomName}`
        : roomRes.roomName;
    const roomMats = aggregateRoomMaterials(roomRes);

    lines.push('');
    lines.push(SEP_LINE);
    lines.push(`■ ${displayRoomName}`);
    lines.push(
      `牆面 ${formatNumber(roomRes.wallNetSqm, 2)} m² (${formatNumber(roomRes.wallNetPing, 2)} 坪) ｜ 地坪 ${formatNumber(roomRes.floorNetSqm, 2)} m² (${formatNumber(roomRes.floorNetPing, 2)} 坪)`,
    );

    lines.push('');
    lines.push('【面積／長度計算式】');
    if (roomRes.wallFormulaText) {
      lines.push(`・全牆淨面積：${roomRes.wallFormulaText}`);
    }
    if (roomRes.floorFormulaText) {
      lines.push(`・地坪面積：${roomRes.floorFormulaText}`);
    }
    if (roomRes.beamFormulaText) {
      lines.push(`・樑面面積：${roomRes.beamFormulaText}`);
    }
    for (const item of roomRes.itemResults) {
      const parts = splitFormulaLines(item.formulaText);
      if (parts.length > 0) {
        lines.push(`・${item.title}：`);
        for (const pt of parts) {
          lines.push(`  - ${pt}`);
        }
      }
    }

    lines.push('');
    lines.push('【材料叫料與算式】');
    if (roomMats.length === 0) {
      lines.push('（尚無已啟用工項）');
    } else {
      for (const mat of roomMats) {
        lines.push(formatAggLine(mat));
        for (const s of mat.sources) {
          if (s.formulaNote) {
            lines.push(`  └ ${s.formulaNote}`);
          }
        }
      }
    }
  }

  lines.push('');
  lines.push(SEP_LINE);
  lines.push('※ 單空間進位僅供參考，全案採購請以合併進位總表為準');
  return lines.join('\n');
}

export function formatLineDetailedReport(project: Project, summary: ProjectSummary): string {
  const lines: string[] = [
    `【泥作丈量明細】${project.name}`,
    `日期：${project.siteDate}`,
  ];
  if (project.note.trim()) {
    lines.push(`案場備註：${project.note.trim()}`);
  }

  for (const roomRes of summary.roomResults) {
    const room = project.rooms.find((r) => r.id === roomRes.roomId);
    lines.push('');
    lines.push(SEP_LINE);
    lines.push(`■ ${roomRes.roomName}`);
    lines.push(
      `牆面淨面積：${formatNumber(roomRes.wallNetSqm, 2)} m²（${formatNumber(roomRes.wallNetPing, 2)} 坪）`,
    );
    lines.push(
      `地坪淨面積：${formatNumber(roomRes.floorNetSqm, 2)} m²（${formatNumber(roomRes.floorNetPing, 2)} 坪）`,
    );
    if (room?.note.trim()) {
      lines.push(`空間備註：${room.note.trim()}`);
    }

    if (roomRes.itemResults.length === 0) {
      lines.push('（尚未套用工項）');
    } else {
      for (const item of roomRes.itemResults) {
        lines.push('');
        lines.push(`▸ ${item.title}`);
        const areaPart = `面積：${formatNumber(item.netAreaSqm, 2)} m²（${formatNumber(item.netPing, 2)} 坪）`;
        lines.push(
          item.volumeM3 !== undefined
            ? `${areaPart}\n體積：${formatNumber(item.volumeM3, 3)} m³`
            : areaPart,
        );
        const formulaParts = splitFormulaLines(item.formulaText);
        if (formulaParts.length > 0) {
          lines.push(`算式：${formulaParts[0]}`);
          for (let i = 1; i < formulaParts.length; i += 1) {
            lines.push(`條件：${formulaParts[i]}`);
          }
        }
        for (const m of item.materials) {
          const disp =
            m.unit === 'm³' || m.unit === 'm'
              ? formatNumber(m.displayQty, 1)
              : formatNumber(m.displayQty, 0);
          const rawStr = formatNumber(m.rawQty, 2);
          const hintMatch = m.formulaNote.match(/（(約\s*[^）]+|[^）]*箱[^）]*)）/);
          const extraHint = hintMatch ? `，${hintMatch[1]}` : '';
          lines.push(`・${m.name}：${disp} ${m.unit}（實算 ${rawStr}${extraHint}）`);
        }
      }
    }
  }

  lines.push('');
  lines.push(SEP_LINE);
  lines.push('【全案場叫料總表（合併進位）】');
  if (summary.aggregatedMaterials.length === 0) {
    lines.push('（無材料）');
  } else {
    for (const mat of summary.aggregatedMaterials) {
      lines.push(formatAggLine(mat));
    }
  }
  lines.push(SEP_LINE);
  lines.push('※ 全案場合併進位計算，實際叫料請依現場微調');

  return lines.join('\n');
}

function escapeCsvCell(value: string | number | undefined): string {
  let str = value === undefined ? '' : String(value);
  // Prevent Excel formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatProjectCsv(project: Project, summary: ProjectSummary): string {
  const header = [
    '案場',
    '日期',
    '空間',
    '工項分類',
    '項目說明',
    '計算式',
    '淨面積(m²)',
    '淨面積(坪)',
    '體積(m³)',
    '材料品名',
    '規格',
    '精確用量',
    '建議叫料',
    '單位',
    '備註',
  ];

  const rows: string[][] = [header];

  for (const roomRes of summary.roomResults) {
    const room = project.rooms.find((r) => r.id === roomRes.roomId);
    for (const item of roomRes.itemResults) {
      for (const m of item.materials) {
        rows.push([
          project.name,
          project.siteDate,
          roomRes.roomName,
          WORK_ITEM_LABELS[item.type],
          item.title,
          item.formulaText,
          formatNumber(item.netAreaSqm, 2),
          formatNumber(item.netPing, 2),
          item.volumeM3 !== undefined ? formatNumber(item.volumeM3, 3) : '',
          m.name,
          m.spec,
          formatNumber(m.rawQty, 3),
          m.unit === 'm³' ? formatNumber(m.displayQty, 1) : formatNumber(m.displayQty, 0),
          m.unit,
          [m.formulaNote, room?.note.trim()].filter(Boolean).join('；'),
        ]);
      }
    }
  }

  // Blank separator + Aggregated summary section
  rows.push([]);
  rows.push(['【全案場叫料彙總（合併進位）】']);
  rows.push(['案場', '日期', '材料類別', '材料品名', '規格', '合計精確用量', '合併建議叫料', '單位', '補充說明', '來源明細']);

  for (const mat of summary.aggregatedMaterials) {
    const srcText = mat.sources
      .map((s) => `${s.roomName}/${s.workItemTitle}:${formatNumber(s.rawQty, 2)}${s.unit}`)
      .join(' + ');
    rows.push([
      project.name,
      project.siteDate,
      mat.category,
      mat.name,
      mat.spec,
      formatNumber(mat.totalRawQty, 3),
      mat.unit === 'm³' ? formatNumber(mat.orderQty, 1) : formatNumber(mat.orderQty, 0),
      mat.unit,
      [mat.secondaryText, mat.conflictMessage].filter(Boolean).join('；'),
      srcText,
    ]);
  }

  const body = rows.map((cols) => cols.map(escapeCsvCell).join(',')).join('\r\n');
  return `\uFEFF${body}`;
}

export function serializeBackup(projects: Project[], globalPresets: GlobalPresets): string {
  const payload: BackupPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    globalPresets,
    projects,
  };
  return JSON.stringify(payload, null, 2);
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

const VALID_WORK_ITEM_TYPES = new Set([
  'brick',
  'plaster',
  'tile',
  'concrete',
  'waterproof',
  'stair_plaster',
  'stair_tile',
  'paint',
]);

function validateGlobalPresets(raw: unknown): GlobalPresets | null {
  if (raw === undefined) return structuredClone(DEFAULT_GLOBAL_PRESETS);
  if (!isObjectRecord(raw)) return null;
  const d = structuredClone(DEFAULT_GLOBAL_PRESETS);
  if (raw.defaultUnit !== undefined) {
    if (raw.defaultUnit !== 'cm' && raw.defaultUnit !== 'm') return null;
    d.defaultUnit = raw.defaultUnit;
  }

  const copyNumericFields = <T extends Record<string, unknown>>(
    target: T,
    source: unknown,
    skipKeys: string[] = [],
  ): boolean => {
    if (source === undefined) return true;
    if (!isObjectRecord(source)) return false;
    for (const [k, v] of Object.entries(source)) {
      if (skipKeys.includes(k)) continue;
      if (!(k in target)) continue;
      if (!isFiniteNumber(v)) return false;
      (target as Record<string, unknown>)[k] = v;
    }
    return true;
  };

  if (!copyNumericFields(d.brick, raw.brick)) return null;
  if (!copyNumericFields(d.plaster, raw.plaster, ['mixRatios'])) return null;
  if (isObjectRecord(raw.plaster) && raw.plaster.mixRatios !== undefined) {
    if (!isObjectRecord(raw.plaster.mixRatios)) return null;
    for (const key of ['1:2', '1:3', '1:4'] as const) {
      const entry = raw.plaster.mixRatios[key];
      if (entry === undefined) continue;
      if (!isObjectRecord(entry) || !isFiniteNumber(entry.cementBags) || !isFiniteNumber(entry.sandM3)) {
        return null;
      }
      d.plaster.mixRatios[key] = { cementBags: entry.cementBags, sandM3: entry.sandM3 };
    }
  }
  if (!copyNumericFields(d.tile, raw.tile)) return null;
  if (!copyNumericFields(d.concrete, raw.concrete, ['mix124'])) return null;
  if (isObjectRecord(raw.concrete) && raw.concrete.mix124 !== undefined) {
    const m = raw.concrete.mix124;
    if (
      !isObjectRecord(m) ||
      !isFiniteNumber(m.cementBags) ||
      !isFiniteNumber(m.sandM3) ||
      !isFiniteNumber(m.gravelM3)
    ) {
      return null;
    }
    d.concrete.mix124 = { cementBags: m.cementBags, sandM3: m.sandM3, gravelM3: m.gravelM3 };
  }
  if (!copyNumericFields(d.waterproof, raw.waterproof)) return null;
  if (!copyNumericFields(d.stair, raw.stair)) return null;
  if (!copyNumericFields(d.paint, raw.paint)) return null;

  return d;
}

function validateProject(raw: unknown): Project | null {
  if (!isObjectRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.name !== 'string') return null;
  if (typeof raw.siteDate !== 'string') return null;
  if (typeof raw.note !== 'string') return null;
  if (raw.defaultUnit !== 'cm' && raw.defaultUnit !== 'm') return null;
  if (typeof raw.updatedAt !== 'string') return null;
  if (!Array.isArray(raw.rooms)) return null;

  for (const r of raw.rooms) {
    if (
      !isObjectRecord(r) ||
      typeof r.id !== 'string' ||
      typeof r.name !== 'string' ||
      typeof r.note !== 'string' ||
      !Array.isArray(r.walls) ||
      !Array.isArray(r.floors) ||
      !Array.isArray(r.openings) ||
      !Array.isArray(r.workItems)
    ) {
      return null;
    }
    for (const w of r.walls) {
      if (
        !isObjectRecord(w) ||
        typeof w.id !== 'string' ||
        typeof w.name !== 'string' ||
        !isFiniteNumber(w.lengthM) ||
        !isFiniteNumber(w.heightM)
      ) {
        return null;
      }
    }
    for (const f of r.floors) {
      if (
        !isObjectRecord(f) ||
        typeof f.id !== 'string' ||
        typeof f.name !== 'string' ||
        !isFiniteNumber(f.lengthM) ||
        !isFiniteNumber(f.widthM)
      ) {
        return null;
      }
    }
    for (const o of r.openings) {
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
        return null;
      }
    }
    for (const wi of r.workItems) {
      if (
        !isObjectRecord(wi) ||
        typeof wi.id !== 'string' ||
        typeof wi.type !== 'string' ||
        !VALID_WORK_ITEM_TYPES.has(wi.type) ||
        typeof wi.enabled !== 'boolean' ||
        !isObjectRecord(wi.params) ||
        wi.params.type !== wi.type
      ) {
        return null;
      }
    }
  }

  return raw as unknown as Project;
}

export function parseBackupJson(
  raw: string,
): { ok: true; payload: BackupPayload } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'JSON 格式損毀，無法解析備份檔案。' };
  }

  if (!isObjectRecord(parsed)) {
    return { ok: false, error: '備份檔案內容無效，必須為 JSON 物件。' };
  }

  if (parsed.schemaVersion !== 1) {
    return {
      ok: false,
      error: `不支援的備份版本（schemaVersion: ${String(parsed.schemaVersion)}），本工具僅支援版本 1。`,
    };
  }

  if (!Array.isArray(parsed.projects)) {
    return { ok: false, error: '備份檔案缺少 projects 案場陣列資料。' };
  }

  const validPresets = validateGlobalPresets(parsed.globalPresets);
  if (!validPresets) {
    return { ok: false, error: '備份檔案內含無效的全域參數數值型別，已取消匯入以保護現有資料。' };
  }

  const validProjects: Project[] = [];
  for (const proj of parsed.projects) {
    const validated = validateProject(proj);
    if (!validated) {
      return { ok: false, error: '備份檔案內含結構不完整的案場或空間資料，已取消匯入以保護現有資料。' };
    }
    validProjects.push(validated);
  }

  return {
    ok: true,
    payload: {
      schemaVersion: 1,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      globalPresets: validPresets,
      projects: validProjects,
    },
  };
}
