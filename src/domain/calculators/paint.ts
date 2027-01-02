import {
  computeFloorGeometry,
  computeWallBandGeometry,
  formatLength,
  formatNumber,
  safeNonNegative,
  safePositive,
  toPing,
} from '../geometry';
import { computeStairGeometry } from '../stairGeometry';
import type {
  MaterialLine,
  PaintCategory,
  PaintParams,
  Room,
  Unit,
  WorkItem,
  WorkItemCalcResult,
} from '../types';
import { roundByStrategy } from './rounding';

export const PAINT_CATEGORY_LABELS: Record<PaintCategory, string> = {
  cement: '水泥漆',
  latex: '乳膠漆',
  exterior_waterproof: '外牆防水彈性漆',
};

export function calculatePaint(
  room: Room,
  item: WorkItem & { params: PaintParams },
  unit: Unit,
): WorkItemCalcResult {
  const p = item.params;
  const warnings: string[] = [];

  const wallStartM = safeNonNegative(p.wallStartHeightM);
  const wallGeom = p.includeWalls
    ? computeWallBandGeometry(room.walls, room.openings, p.selectedWallIds, wallStartM, 'full', unit)
    : null;
  const ceilingGeom = p.includeCeiling
    ? computeFloorGeometry(room.floors, p.selectedFloorIds, unit)
    : null;
  const stairGeom =
    p.includeStairSoffit || p.stairSideFaces > 0 || p.includeStairUnderWall
      ? computeStairGeometry(room.stair, unit)
      : null;

  if (wallGeom?.deductionExceedsGross) {
    warnings.push('油漆高度範圍內洞口扣減大於牆面積，牆面淨面積已歸零。');
  }
  if ((wallGeom?.unassignedOpeningsWarningCount ?? 0) > 0) {
    warnings.push(
      `有 ${wallGeom?.unassignedOpeningsWarningCount} 筆洞口未指定所屬牆面，未計入局部牆面扣減。`,
    );
  }

  let totalArea = 0;
  const exprParts: string[] = [];

  if (wallGeom) {
    totalArea += wallGeom.netAreaSqm;
    exprParts.push(wallGeom.formulaText);
  }
  if (ceilingGeom) {
    totalArea += ceilingGeom.netAreaSqm;
    exprParts.push(`天花板 ${formatNumber(ceilingGeom.netAreaSqm, 2)} m²`);
  }
  if (stairGeom) {
    if (p.includeStairSoffit) {
      const soffit = stairGeom.soffitSlopeAreaSqm + stairGeom.landingBottomAreaSqm;
      totalArea += soffit;
      exprParts.push(`梯底與轉台底 ${formatNumber(soffit, 2)} m²`);
    }
    if (p.stairSideFaces > 0) {
      const side = stairGeom.sideSingleAreaSqm * p.stairSideFaces;
      totalArea += side;
      exprParts.push(`樓梯側邊×${p.stairSideFaces} ${formatNumber(side, 2)} m²`);
    }
    if (p.includeStairUnderWall) {
      totalArea += stairGeom.underWallAreaSqm;
      exprParts.push(`梯下封牆 ${formatNumber(stairGeom.underWallAreaSqm, 2)} m²`);
    }
  }

  if (totalArea <= 0 && !p.includeWalls && !p.includeCeiling && !p.includeStairSoffit) {
    warnings.push('請至少勾選一項油漆施作部位（牆面／天花板／梯底）。');
  }

  const coats = Math.max(1, Math.round(safePositive(p.coats) || 1));
  const wasteRate = safeNonNegative(p.wasteRate);
  const coverage = safePositive(p.coverageSqmPerBucketPerCoat);
  if (coverage <= 0) {
    warnings.push('油漆每桶單道塗佈面積必須大於 0 m²。');
  }

  const catLabel = PAINT_CATEGORY_LABELS[p.paintType];
  const colorTrimmed = p.colorName.trim();
  const bucketLabel = p.bucketSize === '5gal' ? '5加侖大桶' : '1加侖桶';
  const paintDisplayName = colorTrimmed
    ? `${catLabel}（${colorTrimmed}・${bucketLabel}）`
    : `${catLabel}（${bucketLabel}）`;

  const totalCoatArea = totalArea * coats;
  const rawPaintBuckets = coverage > 0 ? (totalCoatArea * (1 + wasteRate)) / coverage : 0;

  const materials: MaterialLine[] = [
    {
      aggregationKey: `油漆|${catLabel}|${colorTrimmed}|${bucketLabel}|桶`,
      category: '油漆',
      name: paintDisplayName,
      spec: `${bucketLabel}（單道 ${formatNumber(coverage, 1)} m²）`,
      rawQty: rawPaintBuckets,
      displayQty: roundByStrategy(rawPaintBuckets, 'ceil_int'),
      unit: '桶',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(totalArea, 2)} m² × ${coats} 道 × (1 + ${formatNumber(wasteRate * 100, 1)}%) ÷ ${formatNumber(coverage, 1)} m²/桶`,
    },
  ];

  if (p.includePutty) {
    const puttyCov = safePositive(p.puttyCoverageSqmPerBucket);
    if (puttyCov <= 0) {
      warnings.push('批土每桶覆蓋面積必須大於 0 m²。');
    }
    const rawPutty = puttyCov > 0 ? totalArea / puttyCov : 0;
    materials.push({
      aggregationKey: '油漆輔材|批土 (20kg)|20kg/桶|桶',
      category: '油漆輔材',
      name: '批土 (20kg)',
      spec: '20kg/桶',
      rawQty: rawPutty,
      displayQty: roundByStrategy(rawPutty, 'ceil_int'),
      unit: '桶',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(totalArea, 2)} m² ÷ ${formatNumber(puttyCov, 1)} m²/桶`,
    });
  }

  if (p.includePrimer) {
    const primerCov = safePositive(p.primerCoverageSqmPerBucket);
    if (primerCov <= 0) {
      warnings.push('底漆每桶覆蓋面積必須大於 0 m²。');
    }
    const rawPrimer = primerCov > 0 ? (totalArea * (1 + wasteRate)) / primerCov : 0;
    materials.push({
      aggregationKey: `油漆輔材|封閉底漆|${bucketLabel}|桶`,
      category: '油漆輔材',
      name: `封閉底漆（${bucketLabel}）`,
      spec: `${bucketLabel}（1道）`,
      rawQty: rawPrimer,
      displayQty: roundByStrategy(rawPrimer, 'ceil_int'),
      unit: '桶',
      rounding: 'ceil_int',
      formulaNote: `${formatNumber(totalArea, 2)} m² × 1 道 × (1 + ${formatNumber(wasteRate * 100, 1)}%) ÷ ${formatNumber(primerCov, 1)} m²/桶`,
    });
  }

  const netPing = toPing(totalArea);
  const unitLabel = unit === 'cm' ? 'cm' : 'm';
  const startTag =
    p.includeWalls && wallStartM > 0 ? `${formatLength(wallStartM, unit)}${unitLabel}以上` : '';
  const targetNames: string[] = [];
  if (p.includeWalls) targetNames.push(startTag ? `牆面${startTag}` : '牆面');
  if (p.includeCeiling) targetNames.push('天花板');
  if (p.includeStairSoffit || p.stairSideFaces > 0 || p.includeStairUnderWall) {
    targetNames.push('樓梯底側');
  }

  const autoTitle = `${targetNames.join('＋') || '油漆'}（${catLabel}${colorTrimmed ? `・${colorTrimmed}` : ''}）`;

  return {
    workItemId: item.id,
    type: 'paint',
    title: item.label?.trim() || autoTitle,
    grossAreaSqm: totalArea + (wallGeom?.deductionAreaSqm ?? 0),
    deductionAreaSqm: wallGeom?.deductionAreaSqm ?? 0,
    netAreaSqm: totalArea,
    netPing,
    formulaText: `${exprParts.join(' ＋ ') || '未選部位'} → 單道 ${formatNumber(totalArea, 2)} m² (${formatNumber(netPing, 2)} 坪) × ${coats} 道 = ${formatNumber(totalCoatArea, 2)} m²`,
    materials,
    deductionExceedsGross: Boolean(wallGeom?.deductionExceedsGross),
    unassignedOpeningsWarningCount: wallGeom?.unassignedOpeningsWarningCount ?? 0,
    warnings,
  };
}
