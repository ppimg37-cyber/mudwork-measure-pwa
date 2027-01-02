import { useMemo, useState } from 'react';
import { aggregateRoomMaterials, summarizeProject } from '../../domain/aggregator';
import { formatLineMaterialSummary, formatLinePerRoomWithFormulas } from '../../domain/exporters';
import { formatNumber } from '../../domain/geometry';
import type { Project } from '../../domain/types';
import { copyToClipboard } from '../utils/clipboard';

interface SummaryTabProps {
  project: Project;
  onToast: (msg: string) => void;
}

export function SummaryTab({ project, onToast }: SummaryTabProps) {
  const summary = useMemo(() => summarizeProject(project), [project]);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleCopyBrief = async () => {
    const text = formatLineMaterialSummary(project, summary);
    const ok = await copyToClipboard(text);
    onToast(ok ? '已複製全案場 LINE 叫料總表' : '複製失敗');
  };

  const handleCopyPerRoom = async (roomId?: string, roomLabel?: string) => {
    const text = formatLinePerRoomWithFormulas(project, summary, roomId);
    const ok = await copyToClipboard(text);
    onToast(
      ok
        ? roomLabel
          ? `已複製「${roomLabel}」叫料與計算式`
          : '已複製各空間叫料與計算式'
        : '複製失敗',
    );
  };

  const hasAnyConflict = summary.aggregatedMaterials.some((m) => m.hasBoxConflict);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="alert-info">
        <strong>合併進位計算：</strong>全案場相同材料先加總各空間實際用量，最後再統一進位，避免各空間重複進位導致超買。點任一材料可展開來源空間明細。
      </div>

      {hasAnyConflict && (
        <div className="alert-warn">
          ⚠️ 偵測到同款磁磚在不同空間填寫了不同的「每箱片數」，總表已自動分列計算，建議回「空間丈量」統一每箱片數。
        </div>
      )}

      {summary.aggregatedMaterials.length === 0 ? (
        <section className="card">
          <h2>尚無叫料項目</h2>
          <p className="muted" style={{ margin: 0 }}>
            請先在「空間丈量」分頁輸入尺寸並加入至少一個泥作工項。
          </p>
        </section>
      ) : (
        <>
          <button
            type="button"
            className="btn btn-accent btn-block"
            onClick={() => void handleCopyBrief()}
          >
            一鍵複製 LINE 叫料總表
          </button>

          {summary.aggregatedMaterials.map((mat) => {
            const isOpen = expandedKeys.has(mat.key);
            const qtyDisplay =
              mat.unit === 'm³' || mat.unit === 'm'
                ? formatNumber(mat.orderQty, 1)
                : formatNumber(mat.orderQty, 0);
            return (
              <article
                key={mat.key}
                className="card"
                style={{
                  borderColor: mat.hasBoxConflict ? 'var(--warn-border)' : 'var(--border)',
                }}
              >
                <div
                  className="card-title-row"
                  style={{ cursor: 'pointer' }}
                  onClick={() => toggleExpand(mat.key)}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="muted">{mat.category}</div>
                    <h3 style={{ marginTop: 2 }}>{mat.name}</h3>
                    {mat.secondaryText && <div className="muted">{mat.secondaryText}</div>}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="kpi-number">
                      {qtyDisplay} {mat.unit}
                    </div>
                    <div className="muted">{isOpen ? '▲ 收合來源' : `▼ 來自 ${mat.sources.length} 項`}</div>
                  </div>
                </div>

                {mat.hasBoxConflict && mat.conflictMessage && (
                  <div className="alert-warn">⚠️ {mat.conflictMessage}</div>
                )}

                {isOpen && (
                  <div className="formula-box">
                    <strong>來源空間明細（實際用量加總）：</strong>
                    <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                      {mat.sources.map((s, idx) => (
                        <li key={`${s.roomId}-${s.workItemId}-${idx}`}>
                          {s.roomName} / {s.workItemTitle}：{formatNumber(s.rawQty, 2)} {s.unit}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            );
          })}
        </>
      )}

      {/* Per-room area & material overview */}
      <section className="card">
        <div className="card-title-row">
          <h2>各空間叫料與面積總覽</h2>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => void handleCopyPerRoom()}
          >
            一鍵複製全部（含計算式）
          </button>
        </div>
        {summary.roomResults.map((r) => {
          const room = project.rooms.find((rm) => rm.id === r.roomId);
          const floorPrefix = room?.floorLevel?.trim() ? `${room.floorLevel.trim()} ` : '';
          const displayName =
            floorPrefix && !r.roomName.startsWith(floorPrefix.trim())
              ? `${floorPrefix}${r.roomName}`
              : r.roomName;
          const roomMats = aggregateRoomMaterials(r);
          return (
            <div
              key={r.roomId}
              style={{
                padding: '10px 0',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{displayName}</strong>
                  <div className="muted" style={{ fontSize: 13 }}>
                    牆面 {formatNumber(r.wallNetSqm, 2)} m² ({formatNumber(r.wallNetPing, 2)} 坪) ｜
                    地坪 {formatNumber(r.floorNetSqm, 2)} m² ({formatNumber(r.floorNetPing, 2)} 坪)
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => void handleCopyPerRoom(r.roomId, displayName)}
                >
                  複製此空間
                </button>
              </div>
              <div
                className="formula-box"
                style={{ marginTop: 8, fontSize: 12, lineHeight: 1.65 }}
              >
                <strong style={{ display: 'block', marginBottom: 4 }}>【面積／長度計算式】</strong>
                {r.wallFormulaText && <div>・全牆淨面積：{r.wallFormulaText}</div>}
                {r.floorFormulaText && <div>・地坪面積：{r.floorFormulaText}</div>}
                {r.beamFormulaText && <div>・樑面面積：{r.beamFormulaText}</div>}
                {r.itemResults.map((item) => {
                  const parts = item.formulaText
                    .split(/[；→]/)
                    .map((s) => s.trim())
                    .filter(Boolean);
                  if (parts.length === 0) return null;
                  return (
                    <div key={item.workItemId} style={{ marginTop: 4 }}>
                      <strong>・{item.title}</strong>
                      {parts.map((pt, idx) => (
                        <div key={`${item.workItemId}-fp-${idx}`} style={{ paddingLeft: 12 }}>
                          - {pt}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
              {roomMats.length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <strong style={{ fontSize: 13 }}>【材料叫料與算式】</strong>
                  <ul
                    style={{
                      margin: '6px 0 0',
                      paddingLeft: 18,
                      fontSize: 14,
                      lineHeight: 1.6,
                    }}
                  >
                    {roomMats.map((m) => {
                      const q =
                        m.unit === 'm³' || m.unit === 'm'
                          ? formatNumber(m.orderQty, 1)
                          : formatNumber(m.orderQty, 0);
                      return (
                        <li key={m.key} style={{ marginBottom: 8 }}>
                          <div>
                            <strong>{m.name}</strong>：{q} {m.unit}
                            {m.secondaryText
                              ? `（${m.secondaryText.replace(/^實際\s*/, '實算 ')}）`
                              : ''}
                          </div>
                          {m.sources.map(
                            (s, idx) =>
                              s.formulaNote && (
                                <div
                                  key={`${m.key}-src-${idx}`}
                                  className="muted"
                                  style={{ fontSize: 12, marginTop: 2, paddingLeft: 6 }}
                                >
                                  └ {s.formulaNote}
                                </div>
                              ),
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
