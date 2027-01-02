import { calculateWorkItem, roundByStrategy } from './calculators';
import {
  computeBeamGeometry,
  computeFloorGeometry,
  computeWallGeometry,
  formatNumber,
  toPing,
} from './geometry';
import type {
  AggregatedMaterial,
  MaterialLine,
  MaterialSourceBreakdown,
  Project,
  ProjectSummary,
  RoomCalcResult,
  TileMaterialMeta,
} from './types';

interface GeneralBucket {
  key: string;
  category: string;
  name: string;
  spec: string;
  unit: string;
  rounding: MaterialLine['rounding'];
  totalRawQty: number;
  totalAreaSqm: number;
  sources: MaterialSourceBreakdown[];
}

interface TileEntry {
  line: MaterialLine;
  meta: TileMaterialMeta;
  source: MaterialSourceBreakdown;
}

export function summarizeProject(project: Project): ProjectSummary {
  const roomResults: RoomCalcResult[] = [];
  const generalMap = new Map<string, GeneralBucket>();
  const tileGroups = new Map<string, TileEntry[]>();

  for (const room of project.rooms) {
    const wallGeom = computeWallGeometry(
      room.walls,
      room.openings,
      'all',
      project.defaultUnit,
      room.columns,
    );
    const floorGeom = computeFloorGeometry(
      room.floors,
      'all',
      project.defaultUnit,
      room.columns,
    );
    const beamGeom = computeBeamGeometry(room.beams, room.ceilingHeightM, project.defaultUnit);
    const itemResults = room.workItems
      .filter((wi) => wi.enabled)
      .map((wi) => calculateWorkItem(room, wi, project.defaultUnit));

    roomResults.push({
      roomId: room.id,
      roomName: room.name,
      wallGrossSqm: wallGeom.grossAreaSqm,
      wallDeductionSqm: wallGeom.deductionAreaSqm,
      wallNetSqm: wallGeom.netAreaSqm,
      wallNetPing: wallGeom.netPing,
      wallFormulaText: wallGeom.formulaText,
      floorNetSqm: floorGeom.netAreaSqm,
      floorNetPing: floorGeom.netPing,
      floorFormulaText: floorGeom.formulaText,
      beamFormulaText: beamGeom.formulaText || undefined,
      itemResults,
    });

    for (const res of itemResults) {
      for (const line of res.materials) {
        const source: MaterialSourceBreakdown = {
          roomId: room.id,
          roomName: room.name,
          workItemId: res.workItemId,
          workItemTitle: res.title,
          rawQty: line.rawQty,
          unit: line.unit,
          areaSqm: line.areaSqm,
          formulaNote: line.formulaNote,
        };

        if (line.tileMeta) {
          const list = tileGroups.get(line.aggregationKey) ?? [];
          list.push({ line, meta: line.tileMeta, source });
          tileGroups.set(line.aggregationKey, list);
        } else {
          const existing = generalMap.get(line.aggregationKey);
          if (existing) {
            existing.totalRawQty += line.rawQty;
            existing.totalAreaSqm += line.areaSqm ?? 0;
            existing.sources.push(source);
          } else {
            generalMap.set(line.aggregationKey, {
              key: line.aggregationKey,
              category: line.category,
              name: line.name,
              spec: line.spec,
              unit: line.unit,
              rounding: line.rounding,
              totalRawQty: line.rawQty,
              totalAreaSqm: line.areaSqm ?? 0,
              sources: [source],
            });
          }
        }
      }
    }
  }

  const aggregatedMaterials: AggregatedMaterial[] = [];

  // Process tiles first so primary finish materials appear at top
  for (const [key, entries] of tileGroups.entries()) {
    const distinctBoxSizes = new Set<number>();
    for (const e of entries) {
      if (e.meta.piecesPerBox && e.meta.piecesPerBox > 0) {
        distinctBoxSizes.add(e.meta.piecesPerBox);
      }
    }

    const sample = entries[0];
    if (distinctBoxSizes.size <= 1) {
      const boxSize = distinctBoxSizes.size === 1 ? [...distinctBoxSizes][0] : undefined;
      const totalRawPieces = entries.reduce((sum, e) => sum + e.line.rawQty, 0);
      const totalPieces = roundByStrategy(totalRawPieces, 'ceil_int');
      const sources = entries.map((e) => e.source);

      if (boxSize) {
        const boxes = roundByStrategy(totalPieces / boxSize, 'ceil_int');
        aggregatedMaterials.push({
          key,
          category: sample.line.category,
          name: sample.line.name,
          spec: sample.line.spec,
          totalRawQty: totalRawPieces,
          orderQty: boxes,
          unit: '箱',
          secondaryText: `共 ${totalPieces} 片，${boxSize}片/箱`,
          rounding: 'ceil_int',
          sources,
        });
      } else {
        aggregatedMaterials.push({
          key,
          category: sample.line.category,
          name: sample.line.name,
          spec: sample.line.spec,
          totalRawQty: totalRawPieces,
          orderQty: totalPieces,
          unit: '片',
          rounding: 'ceil_int',
          sources,
        });
      }
    } else {
      // Conflicting piecesPerBox across rooms: split by box size and flag warning
      const subGroups = new Map<string, TileEntry[]>();
      for (const e of entries) {
        const subKey = e.meta.piecesPerBox ? String(e.meta.piecesPerBox) : 'none';
        const list = subGroups.get(subKey) ?? [];
        list.push(e);
        subGroups.set(subKey, list);
      }
      const conflictRooms = Array.from(new Set(entries.map((e) => e.source.roomName))).join('、');
      const conflictMessage = `同款磁磚每箱片數設定不一致（${conflictRooms}），已分列計算，請統一規格。`;

      for (const [subKey, subEntries] of subGroups.entries()) {
        const totalRawPieces = subEntries.reduce((sum, e) => sum + e.line.rawQty, 0);
        const totalPieces = roundByStrategy(totalRawPieces, 'ceil_int');
        const boxSize = subKey === 'none' ? undefined : Number(subKey);
        const sources = subEntries.map((e) => e.source);

        if (boxSize) {
          const boxes = roundByStrategy(totalPieces / boxSize, 'ceil_int');
          aggregatedMaterials.push({
            key: `${key}|box:${boxSize}`,
            category: sample.line.category,
            name: `${sample.line.name} [${boxSize}片/箱]`,
            spec: sample.line.spec,
            totalRawQty: totalRawPieces,
            orderQty: boxes,
            unit: '箱',
            secondaryText: `共 ${totalPieces} 片，${boxSize}片/箱`,
            rounding: 'ceil_int',
            sources,
            hasBoxConflict: true,
            conflictMessage,
          });
        } else {
          aggregatedMaterials.push({
            key: `${key}|box:none`,
            category: sample.line.category,
            name: `${sample.line.name} [未填箱數]`,
            spec: sample.line.spec,
            totalRawQty: totalRawPieces,
            orderQty: totalPieces,
            unit: '片',
            rounding: 'ceil_int',
            sources,
            hasBoxConflict: true,
            conflictMessage,
          });
        }
      }
    }
  }

  // Process general materials
  for (const bucket of generalMap.values()) {
    const orderQty = roundByStrategy(bucket.totalRawQty, bucket.rounding);
    const baseSecondary =
      bucket.unit === 'm³'
        ? `實際 ${formatNumber(bucket.totalRawQty, 3)} m³`
        : `實際 ${formatNumber(bucket.totalRawQty, 2)} ${bucket.unit}`;
    const areaSuffix =
      bucket.category === '防水材' && bucket.totalAreaSqm > 0
        ? `，防水面積 ${formatNumber(bucket.totalAreaSqm, 2)} m²（${formatNumber(toPing(bucket.totalAreaSqm), 2)} 坪）`
        : '';
    const secondaryText = `${baseSecondary}${areaSuffix}`;

    aggregatedMaterials.push({
      key: bucket.key,
      category: bucket.category,
      name: bucket.name,
      spec: bucket.spec,
      totalRawQty: bucket.totalRawQty,
      orderQty,
      unit: bucket.unit,
      secondaryText,
      rounding: bucket.rounding,
      sources: bucket.sources,
    });
  }

  return {
    projectId: project.id,
    roomResults,
    aggregatedMaterials,
  };
}

/**
 * Aggregates all material lines within a single room by aggregationKey,
 * reusing the exact same tile-box and rounding rules as the project summary.
 */
export function aggregateRoomMaterials(roomRes: RoomCalcResult): AggregatedMaterial[] {
  const generalMap = new Map<string, GeneralBucket>();
  const tileGroups = new Map<string, TileEntry[]>();

  for (const res of roomRes.itemResults) {
    for (const line of res.materials) {
      const source: MaterialSourceBreakdown = {
        roomId: roomRes.roomId,
        roomName: roomRes.roomName,
        workItemId: res.workItemId,
        workItemTitle: res.title,
        rawQty: line.rawQty,
        unit: line.unit,
        areaSqm: line.areaSqm,
        formulaNote: line.formulaNote,
      };
      if (line.tileMeta) {
        const list = tileGroups.get(line.aggregationKey) ?? [];
        list.push({ line, meta: line.tileMeta, source });
        tileGroups.set(line.aggregationKey, list);
      } else {
        const existing = generalMap.get(line.aggregationKey);
        if (existing) {
          existing.totalRawQty += line.rawQty;
          existing.totalAreaSqm += line.areaSqm ?? 0;
          existing.sources.push(source);
        } else {
          generalMap.set(line.aggregationKey, {
            key: line.aggregationKey,
            category: line.category,
            name: line.name,
            spec: line.spec,
            unit: line.unit,
            rounding: line.rounding,
            totalRawQty: line.rawQty,
            totalAreaSqm: line.areaSqm ?? 0,
            sources: [source],
          });
        }
      }
    }
  }

  const out: AggregatedMaterial[] = [];

  for (const [key, entries] of tileGroups.entries()) {
    const distinctBoxSizes = new Set<number>();
    for (const e of entries) {
      if (e.meta.piecesPerBox && e.meta.piecesPerBox > 0) {
        distinctBoxSizes.add(e.meta.piecesPerBox);
      }
    }
    const sample = entries[0];
    const totalRawPieces = entries.reduce((sum, e) => sum + e.line.rawQty, 0);
    const totalPieces = roundByStrategy(totalRawPieces, 'ceil_int');
    const sources = entries.map((e) => e.source);

    if (distinctBoxSizes.size === 1) {
      const boxSize = [...distinctBoxSizes][0];
      const boxes = roundByStrategy(totalPieces / boxSize, 'ceil_int');
      out.push({
        key,
        category: sample.line.category,
        name: sample.line.name,
        spec: sample.line.spec,
        totalRawQty: totalRawPieces,
        orderQty: boxes,
        unit: '箱',
        secondaryText: `共 ${totalPieces} 片，${boxSize}片/箱`,
        rounding: 'ceil_int',
        sources,
      });
    } else {
      out.push({
        key,
        category: sample.line.category,
        name: sample.line.name,
        spec: sample.line.spec,
        totalRawQty: totalRawPieces,
        orderQty: totalPieces,
        unit: '片',
        rounding: 'ceil_int',
        sources,
      });
    }
  }

  for (const bucket of generalMap.values()) {
    const orderQty = roundByStrategy(bucket.totalRawQty, bucket.rounding);
    const baseSecondary =
      bucket.unit === 'm³'
        ? `實際 ${formatNumber(bucket.totalRawQty, 3)} m³`
        : `實際 ${formatNumber(bucket.totalRawQty, 2)} ${bucket.unit}`;
    const areaSuffix =
      bucket.category === '防水材' && bucket.totalAreaSqm > 0
        ? `，防水面積 ${formatNumber(bucket.totalAreaSqm, 2)} m²（${formatNumber(toPing(bucket.totalAreaSqm), 2)} 坪）`
        : '';
    const secondaryText = `${baseSecondary}${areaSuffix}`;
    out.push({
      key: bucket.key,
      category: bucket.category,
      name: bucket.name,
      spec: bucket.spec,
      totalRawQty: bucket.totalRawQty,
      orderQty,
      unit: bucket.unit,
      secondaryText,
      rounding: bucket.rounding,
      sources: bucket.sources,
    });
  }

  return out;
}
