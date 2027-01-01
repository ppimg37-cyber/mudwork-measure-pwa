import { useMemo } from 'react';
import { summarizeProject } from '../../domain/aggregator';
import { formatNumber } from '../../domain/geometry';
import { WORK_ITEM_LABELS } from '../../domain/presets';
import type { Project } from '../../domain/types';

interface PrintSheetProps {
  project: Project;
}

export function PrintSheet({ project }: PrintSheetProps) {
  const summary = useMemo(() => summarizeProject(project), [project]);

  return (
    <section className="print-sheet" aria-label="A4 泥作丈量與數量計算表">
      <header className="print-header">
        <div>
          <h1>泥作丈量與數量計算表</h1>
          <p>
            <strong>案場：</strong>
            {project.name}　｜　<strong>丈量日期：</strong>
            {project.siteDate}　｜　<strong>顯示單位：</strong>
            {project.defaultUnit}
          </p>
          {project.note && (
            <p>
              <strong>案場備註：</strong>
              {project.note}
            </p>
          )}
        </div>
      </header>

      {summary.roomResults.map((roomRes) => {
        const room = project.rooms.find((r) => r.id === roomRes.roomId);
        return (
          <div key={roomRes.roomId} className="print-block">
            <h2>
              空間：{roomRes.roomName}（牆面淨面積 {formatNumber(roomRes.wallNetSqm, 2)} m² /{' '}
              {formatNumber(roomRes.wallNetPing, 2)} 坪｜地坪淨面積{' '}
              {formatNumber(roomRes.floorNetSqm, 2)} m² / {formatNumber(roomRes.floorNetPing, 2)}{' '}
              坪）
            </h2>
            {room?.note && <p className="print-note">備註：{room.note}</p>}

            {roomRes.itemResults.length === 0 ? (
              <p className="print-note">（此空間尚未啟用泥作工項）</p>
            ) : (
              <table className="print-table">
                <thead>
                  <tr>
                    <th style={{ width: '16%' }}>工項</th>
                    <th style={{ width: '44%' }}>尺寸與計算式</th>
                    <th style={{ width: '16%' }}>淨面積 / 體積</th>
                    <th style={{ width: '24%' }}>材料估算</th>
                  </tr>
                </thead>
                <tbody>
                  {roomRes.itemResults.map((item) => (
                    <tr key={item.workItemId}>
                      <td>
                        <strong>{WORK_ITEM_LABELS[item.type]}</strong>
                        <div>{item.title}</div>
                      </td>
                      <td>{item.formulaText}</td>
                      <td>
                        {formatNumber(item.netAreaSqm, 2)} m²
                        <br />({formatNumber(item.netPing, 2)} 坪)
                        {item.volumeM3 !== undefined && (
                          <>
                            <br />
                            {formatNumber(item.volumeM3, 3)} m³
                          </>
                        )}
                      </td>
                      <td>
                        {item.materials.map((m) => (
                          <div key={m.aggregationKey + m.name}>
                            {m.name}：實際 {formatNumber(m.rawQty, 2)}（單區{' '}
                            {m.unit === 'm³'
                              ? formatNumber(m.displayQty, 1)
                              : formatNumber(m.displayQty, 0)}{' '}
                            {m.unit}）
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}

      <div className="print-block">
        <h2>全案場叫料彙總表（合併進位計算）</h2>
        {summary.aggregatedMaterials.length === 0 ? (
          <p className="print-note">（無材料項目）</p>
        ) : (
          <table className="print-table">
            <thead>
              <tr>
                <th style={{ width: '14%' }}>類別</th>
                <th style={{ width: '26%' }}>材料品名與規格</th>
                <th style={{ width: '16%' }}>合併建議叫料</th>
                <th style={{ width: '44%' }}>來源空間明細與說明</th>
              </tr>
            </thead>
            <tbody>
              {summary.aggregatedMaterials.map((mat) => (
                <tr key={mat.key}>
                  <td>{mat.category}</td>
                  <td>
                    <strong>{mat.name}</strong>
                    {mat.spec && <div className="print-sub">{mat.spec}</div>}
                  </td>
                  <td>
                    <strong>
                      {mat.unit === 'm³'
                        ? formatNumber(mat.orderQty, 1)
                        : formatNumber(mat.orderQty, 0)}{' '}
                      {mat.unit}
                    </strong>
                    {mat.secondaryText && <div className="print-sub">{mat.secondaryText}</div>}
                  </td>
                  <td>
                    {mat.sources
                      .map(
                        (s) =>
                          `${s.roomName}/${s.workItemTitle} (${formatNumber(s.rawQty, 2)}${s.unit})`,
                      )
                      .join(' ＋ ')}
                    {mat.conflictMessage && (
                      <div className="print-sub">⚠️ {mat.conflictMessage}</div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
