import { useMemo, useState } from 'react';
import { summarizeProject } from '../../domain/aggregator';
import {
  formatLineDetailedReport,
  formatLineMaterialSummary,
  formatProjectCsv,
  serializeBackup,
} from '../../domain/exporters';
import { buildShareUrl, type SharePayload } from '../../domain/handover';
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
  const [shareScope, setShareScope] = useState<'all' | string>('all');
  const [shareError, setShareError] = useState<string | null>(null);
  const [lastShareLen, setLastShareLen] = useState<number | null>(null);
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

  const generateCurrentShareUrl = async () => {
    setShareError(null);
    const roomsToShare =
      shareScope === 'all'
        ? project.rooms
        : project.rooms.filter((r) => r.id === shareScope);

    if (roomsToShare.length === 0) {
      setShareError('此案場尚無可分享的空間。');
      return null;
    }

    const payload: SharePayload = {
      v: 1,
      scope: shareScope === 'all' ? 'project' : 'room',
      projectName: project.name,
      siteDate: project.siteDate,
      note: project.note,
      defaultUnit: project.defaultUnit,
      rooms: roomsToShare,
    };

    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const res = await buildShareUrl(baseUrl, payload);
    if (!res.ok) {
      setShareError(res.error);
      setLastShareLen(null);
      return null;
    }
    setLastShareLen(res.length);
    return { url: res.url, roomsCount: roomsToShare.length, label: roomsToShare.map((r) => r.name).join('、') };
  };

  const handleCopyShareLink = async () => {
    const built = await generateCurrentShareUrl();
    if (!built) return;
    const message = `【泥作丈量交接】${project.name}（${built.label}）\n點開連結即可一鍵合併空間算料：\n${built.url}`;
    const ok = await copyToClipboard(message);
    onToast(ok ? `已複製交接連結（${built.roomsCount} 個空間），直接貼到 LINE！` : '複製失敗');
  };

  const handleNativeShareLink = async () => {
    const built = await generateCurrentShareUrl();
    if (!built) return;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `泥作丈量交接：${project.name}`,
          text: `【泥作丈量交接】${project.name}（${built.label}），點開即可合併空間算料：`,
          url: built.url,
        });
        return;
      } catch {
        // User cancelled or share unavailable; fallback silently
        return;
      }
    }
    await handleCopyShareLink();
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

      <section className="card" style={{ borderColor: 'var(--primary)' }}>
        <h2>多人交接連結（貼 LINE 合併空間）</h2>
        <p className="muted" style={{ margin: 0 }}>
          免帳號、不經伺服器。將連結貼進 LINE 群組，同事點開即可把你的空間<strong>合併進同一案場</strong>一起算總料，不會覆蓋原本資料。
        </p>

        <div className="field">
          <label htmlFor="share-scope-select">選擇要交接的範圍</label>
          <select
            id="share-scope-select"
            className="select"
            value={shareScope}
            onChange={(e) => {
              setShareScope(e.target.value);
              setShareError(null);
            }}
          >
            <option value="all">整個案場（全部 {project.rooms.length} 個空間）</option>
            {project.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                只分享單一空間：{r.name}
              </option>
            ))}
          </select>
        </div>

        {shareError && <div className="alert-warn">⚠️ {shareError}</div>}
        {lastShareLen !== null && !shareError && (
          <div className="muted">最新產生連結長度：{lastShareLen} 字元（安全範圍內）</div>
        )}

        <div className="grid-2">
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => void handleCopyShareLink()}
          >
            複製交接連結
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleNativeShareLink()}
          >
            手機直接分享
          </button>
        </div>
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
