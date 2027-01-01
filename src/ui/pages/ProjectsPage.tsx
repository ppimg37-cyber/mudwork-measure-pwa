import { useRef, useState } from 'react';
import { summarizeProject } from '../../domain/aggregator';
import {
  formatLineMaterialSummary,
  parseBackupJson,
  serializeBackup,
} from '../../domain/exporters';
import type { BackupPayload, Project, Unit } from '../../domain/types';
import { useAppState } from '../../state/AppContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { copyToClipboard, downloadTextFile } from '../utils/clipboard';

interface ProjectsPageProps {
  onSelectProject: (projectId: string) => void;
  onToast: (msg: string) => void;
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ProjectsPage({ onSelectProject, onToast }: ProjectsPageProps) {
  const {
    projects,
    globalPresets,
    saveStatus,
    storageMode,
    createProject,
    deleteProject,
    importBackup,
  } = useAppState();

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDate, setNewDate] = useState(todayStr);
  const [newNote, setNewNote] = useState('');
  const [newUnit, setNewUnit] = useState<Unit>(globalPresets.defaultUnit);

  const [showBackupPanel, setShowBackupPanel] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null);
  const [importIncludePresets, setImportIncludePresets] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      onToast('請輸入案場名稱');
      return;
    }
    const created = createProject(newName, newDate, newNote, newUnit);
    setNewName('');
    setNewNote('');
    setShowCreate(false);
    onToast(`已建立案場：${created.name}`);
    onSelectProject(created.id);
  };

  const handleQuickCopyLine = async (project: Project) => {
    const summary = summarizeProject(project);
    const text = formatLineMaterialSummary(project, summary);
    const ok = await copyToClipboard(text);
    onToast(ok ? `已複製「${project.name}」LINE 叫料單` : '複製失敗，請進入匯出頁手動複製');
  };

  const handleExportAllJson = () => {
    const json = serializeBackup(projects, globalPresets);
    const stamp = todayStr().replace(/-/g, '');
    downloadTextFile(`泥作丈量整機備份_${stamp}.json`, json, 'application/json;charset=utf-8');
    onToast('已下載整機 JSON 備份檔');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = parseBackupJson(text);
    if (!res.ok) {
      onToast(res.error);
      return;
    }
    setPendingBackup(res.payload);
  };

  const saveLabel =
    saveStatus === 'saving'
      ? '儲存中…'
      : saveStatus === 'error'
        ? '⚠️ 未寫入磁碟'
        : storageMode === 'indexedDB'
          ? '已離線儲存'
          : '離線備援儲存';

  const storageDesc =
    storageMode === 'indexedDB'
      ? 'IndexedDB 本機資料庫'
      : storageMode === 'localStorage'
        ? 'localStorage 備援模式'
        : '記憶體暫存模式（瀏覽器空間已滿或無痕受限，請立即匯出 JSON 備份！）';

  return (
    <>
      <header className="page-header">
        <h1>泥作丈量計算</h1>
        <div className="header-actions">
          <span className="save-badge">{saveLabel}</span>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowBackupPanel((v) => !v)}
          >
            備份
          </button>
        </div>
      </header>

      <main className="container">
        {saveStatus === 'error' && (
          <div className="alert-warn">
            ⚠️ 裝置離線儲存空間已滿或受瀏覽器限制，目前變更僅暫存於記憶體！請立即點右上角「備份 → 匯出全部 JSON」避免關閉分頁遺失資料。
          </div>
        )}

        {showBackupPanel && (
          <section className="card" aria-label="備份與還原">
            <div className="card-title-row">
              <h2>離線資料備份／還原</h2>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setShowBackupPanel(false)}
              >
                收合
              </button>
            </div>
            <p className="muted" style={{ margin: 0 }}>
              目前儲存模式：{storageDesc}。建議重要案場定期下載 JSON 備份，換手機或清快取可一鍵還原。
            </p>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={importIncludePresets}
                onChange={(e) => setImportIncludePresets(e.target.checked)}
              />
              <span>匯入 JSON 時一併還原「全域工地參數預設」</span>
            </label>
            <div className="grid-2">
              <button type="button" className="btn btn-primary" onClick={handleExportAllJson}>
                匯出全部 JSON
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => fileInputRef.current?.click()}
              >
                匯入 JSON 還原
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </section>
        )}

        <button
          type="button"
          className="btn btn-accent btn-block"
          onClick={() => {
            setNewUnit(globalPresets.defaultUnit);
            setShowCreate((v) => !v);
          }}
        >
          {showCreate ? '收合新增表單' : '＋ 新增工地案場'}
        </button>

        {showCreate && (
          <form className="card" onSubmit={handleCreate}>
            <h2>建立新案場</h2>
            <div className="field">
              <label htmlFor="new-proj-name">案場名稱（必填）</label>
              <input
                id="new-proj-name"
                className="input"
                type="text"
                placeholder="例如：大安區林宅 3F"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
              />
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="new-proj-date">丈量日期</label>
                <input
                  id="new-proj-date"
                  className="input"
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="new-proj-unit">輸入單位</label>
                <select
                  id="new-proj-unit"
                  className="select"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value as Unit)}
                >
                  <option value="cm">公分 (cm)</option>
                  <option value="m">公尺 (m)</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="new-proj-note">案場備註（選填）</label>
              <input
                id="new-proj-note"
                className="input"
                type="text"
                placeholder="例如：電梯大樓需保護、先叫防水與壁磚"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-block">
              建立並開始丈量
            </button>
          </form>
        )}

        {projects.length === 0 ? (
          <section className="card">
            <h2>尚無案場資料</h2>
            <p className="muted" style={{ margin: 0 }}>
              點上方「＋ 新增工地案場」建立第一個空間丈量紀錄，或切換下方「單筆快算」3 秒算出臨時牆面／地坪叫料。
            </p>
          </section>
        ) : (
          projects.map((proj) => {
            const totalItems = proj.rooms.reduce(
              (sum, r) => sum + r.workItems.filter((w) => w.enabled).length,
              0,
            );
            return (
              <article key={proj.id} className="card">
                <div className="card-title-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h2 style={{ marginBottom: 4 }}>{proj.name}</h2>
                    <div className="muted">
                      {proj.siteDate} ・ {proj.rooms.length} 個空間 ・ {totalItems} 項工項
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onSelectProject(proj.id)}
                  >
                    進入丈量
                  </button>
                </div>
                {proj.note && <div className="muted">備註：{proj.note}</div>}
                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => void handleQuickCopyLine(proj)}
                  >
                    複製 LINE 叫料
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => setDeleteTarget(proj)}
                  >
                    刪除
                  </button>
                </div>
              </article>
            );
          })
        )}
      </main>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="刪除案場確認"
        message={`確定要刪除「${deleteTarget?.name ?? ''}」與其所有空間丈量資料嗎？此操作無法復原。`}
        confirmLabel="確認刪除"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteProject(deleteTarget.id);
            onToast(`已刪除「${deleteTarget.name}」`);
          }
          setDeleteTarget(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingBackup)}
        title="匯入 JSON 備份"
        message={`偵測到 ${pendingBackup?.projects.length ?? 0} 筆案場資料。若遇到相同 ID 的案場，要「保留兩者（另存匯入副本）」還是「覆蓋更新」？`}
        confirmLabel="覆蓋同 ID 案場"
        secondaryAction={{
          label: '保留兩者（安全推薦）',
          onClick: () => {
            if (pendingBackup) {
              importBackup(pendingBackup, 'keep_both', importIncludePresets);
              onToast(`已安全合併匯入 ${pendingBackup.projects.length} 筆案場`);
            }
            setPendingBackup(null);
          },
        }}
        onCancel={() => setPendingBackup(null)}
        onConfirm={() => {
          if (pendingBackup) {
            importBackup(pendingBackup, 'overwrite', importIncludePresets);
            onToast(`已匯入並覆蓋更新 ${pendingBackup.projects.length} 筆案場`);
          }
          setPendingBackup(null);
        }}
      />
    </>
  );
}
