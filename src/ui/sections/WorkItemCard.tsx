import { useState } from 'react';
import { calculateWorkItem } from '../../domain/calculators';
import { formatNumber } from '../../domain/geometry';
import type { GlobalPresets, Room, Unit, WorkItem, WorkItemParams } from '../../domain/types';
import { WorkItemParamsForm } from './WorkItemParamsForm';

interface WorkItemCardProps {
  room: Room;
  unit: Unit;
  workItem: WorkItem;
  globalPresets: GlobalPresets;
  onUpdate: (next: WorkItem) => void;
  onDelete: () => void;
  onApplyGlobalPresets: () => void;
  onJumpToOpenings?: () => void;
}

export function WorkItemCard({
  room,
  unit,
  workItem,
  globalPresets,
  onUpdate,
  onDelete,
  onApplyGlobalPresets,
  onJumpToOpenings,
}: WorkItemCardProps) {
  const [expanded, setExpanded] = useState(false);
  const result = calculateWorkItem(room, workItem, unit);

  const primaryMaterial = result.materials[0];
  const primaryDisplay = primaryMaterial
    ? `${primaryMaterial.unit === 'm³' || primaryMaterial.unit === 'm' ? formatNumber(primaryMaterial.displayQty, 1) : formatNumber(primaryMaterial.displayQty, 0)} ${primaryMaterial.unit}`
    : '-';

  return (
    <article
      className="card"
      style={{
        opacity: workItem.enabled ? 1 : 0.62,
        borderColor: result.warnings.length > 0 ? 'var(--warn-border)' : 'var(--border)',
      }}
    >
      <div className="card-title-row">
        <label className="checkbox-row" style={{ flex: 1, minHeight: 40 }}>
          <input
            type="checkbox"
            checked={workItem.enabled}
            onChange={(e) => onUpdate({ ...workItem, enabled: e.target.checked })}
          />
          <span style={{ fontSize: 17 }}>{result.title}</span>
        </label>
        <div className="row-wrap" style={{ gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
          >
            {expanded ? '收合參數' : '計算式／調整'}
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={onDelete}
            aria-label={`刪除${result.title}`}
          >
            刪除
          </button>
        </div>
      </div>

      {/* Compact live metrics */}
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <div>
          <span className="kpi-primary">{formatNumber(result.netAreaSqm, 2)} m²</span>{' '}
          <span className="muted">({formatNumber(result.netPing, 2)} 坪)</span>
          {result.volumeM3 !== undefined && (
            <span className="muted"> ・ {formatNumber(result.volumeM3, 3)} m³</span>
          )}
        </div>
        <div className="kpi-number">
          {primaryMaterial?.name.split('（')[0]} ≈ {primaryDisplay}
        </div>
      </div>

      {/* Materials preview tags */}
      <div className="row-wrap">
        {result.materials.map((m) => (
          <span key={m.aggregationKey + m.name} className="alert-info" style={{ padding: '4px 8px' }}>
            <strong>{m.name}</strong>：實際 {formatNumber(m.rawQty, 2)}（單區 {m.unit === 'm³' || m.unit === 'm' ? formatNumber(m.displayQty, 1) : formatNumber(m.displayQty, 0)} {m.unit}）
          </span>
        ))}
      </div>

      {/* Warnings */}
      {result.warnings.map((w) => (
        <div key={w} className="alert-warn">
          ⚠️ {w}
          {result.unassignedOpeningsWarningCount > 0 && onJumpToOpenings && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ marginLeft: 8, minHeight: 34 }}
              onClick={onJumpToOpenings}
            >
              去指定所屬牆面
            </button>
          )}
        </div>
      ))}

      {/* Expanded details & editable parameters */}
      {expanded && (
        <>
          <div className="formula-box">
            <strong>計算式：</strong>
            {result.formulaText}
            <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
              {result.materials.map((m) => (
                <li key={m.name}>
                  {m.name}：{m.formulaNote}
                </li>
              ))}
            </ul>
          </div>

          <hr className="divider" />

          <WorkItemParamsForm
            room={room}
            unit={unit}
            params={workItem.params}
            globalPresets={globalPresets}
            onChange={(nextParams: WorkItemParams) =>
              onUpdate({ ...workItem, params: nextParams })
            }
            onResetToGlobalPresets={onApplyGlobalPresets}
          />

          <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-danger btn-sm" onClick={onDelete}>
              刪除此工項
            </button>
          </div>
        </>
      )}
    </article>
  );
}
