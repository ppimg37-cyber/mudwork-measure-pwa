import { useMemo, useState } from 'react';
import { summarizeProject } from '../../domain/aggregator';
import {
  formatLineDetailedReport,
  formatLineMaterialSummary,
  formatProjectCsv,
  serializeBackup,
} from '../../domain/exporters';
import type { Project } from '../../domain/types';
import { useAppState } from '../../state/AppContext';
import { copyToClipboard, downloadTextFile } from '../utils/clipboard';

interface ExportTabProps {
  project: Project;
  onToast: (msg: string) => void;
}

export function ExportTab({ project, onToast }: ExportTabProps) {
  const { globalPresets } = useAppState();
  const [lineMode, setLineMode] = useState<'brief' | 'detailed'>('brief');
  const summary = useMemo(() => summarizeProject(project), [project]);

  const previewText = useMemo(
    () =>
      lineMode === 'brief'
        ? formatLineMaterialSummary(project, summary)
        : formatLineDetailedReport(project, summary),
    [lineMode, project, summary],
  );

  const safeFileBase = `${project.name.replace(/[\\/:*?"<>|]/g, '_')}_${project.siteDate.replace(/-/g, '')}`;

  const handleCopyLine = async () => {
    const ok = await copyToClipboard(previewText);
    onToast(
      ok
        ? `已複製「${lineMode === 'brief' ? 'LINE 叫料精簡版' : '丈量明細版'}」`
        : '複製失敗，請長按下方預覽框手動複製',
    );
  };

  const handleDownloadCsv = () => {
    const csv = formatProjectCsv(project, summary);
    downloadTextFile(`泥作丈量_${safeFileBase}.csv`, csv, 'text/csv;charset=utf-8');
    onToast('已下載 Excel 相容 CSV（含 UTF-8 BOM）');
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const handleDownloadSingleJson = () => {
    const json = serializeBackup([project], globalPresets);
    downloadTextFile(`泥作案場備份_${safeFileBase}.json`, json, 'application/json;charset=utf-8');
    onToast('已下載此案場 JSON 備份檔');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="card">
        <h2>LINE 一鍵複製</h2>
        <div className="grid-2">
          <button
            type="button"
            className={`btn ${lineMode === 'brief' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setLineMode('brief')}
          >
            叫料精簡版
          </button>
          <button
            type="button"
            className={`btn ${lineMode === 'detailed' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setLineMode('detailed')}
          >
            丈量明細版
          </button>
        </div>

        <textarea
          className="textarea"
          readOnly
          rows={11}
          aria-label="LINE 複製文字預覽"
          value={previewText}
          style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}
        />

        <button
          type="button"
          className="btn btn-accent btn-block"
          onClick={() => void handleCopyLine()}
        >
          一鍵複製貼到 LINE
        </button>
      </section>

      <section className="card">
        <h2>留底檔案匯出（Excel / PDF / JSON）</h2>
        <p className="muted" style={{ margin: 0 }}>
          CSV 內建 UTF-8 BOM 確保電腦 Excel 雙擊不亂碼；列印功能在手機可直接「另存為 PDF」留存 A4 計算書。
        </p>
        <div className="grid-2">
          <button type="button" className="btn btn-primary" onClick={handleDownloadCsv}>
            匯出 Excel CSV
          </button>
          <button type="button" className="btn btn-primary" onClick={handlePrintPdf}>
            列印 / 存 A4 PDF
          </button>
        </div>
        <button
          type="button"
          className="btn btn-outline btn-block"
          onClick={handleDownloadSingleJson}
        >
          匯出此案場 JSON 備份
        </button>
      </section>
    </div>
  );
}
