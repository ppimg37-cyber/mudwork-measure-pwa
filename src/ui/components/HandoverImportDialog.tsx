import { useEffect, useId, useRef, useState } from 'react';
import type { SharePayload } from '../../domain/handover';
import type { Project } from '../../domain/types';

interface HandoverImportDialogProps {
  payload: SharePayload | null;
  projects: Project[];
  onMergeIntoProject: (projectId: string) => void;
  onCreateNewProject: () => void;
  onClose: () => void;
}

export function HandoverImportDialog({
  payload,
  projects,
  onMergeIntoProject,
  onCreateNewProject,
  onClose,
}: HandoverImportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [targetProjectId, setTargetProjectId] = useState<string>('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (payload && !dialog.open) {
      const sameName = projects.find((p) => p.name.trim() === payload.projectName.trim());
      setTargetProjectId(sameName?.id ?? projects[0]?.id ?? '');
      dialog.showModal();
    } else if (!payload && dialog.open) {
      dialog.close();
    }
  }, [payload, projects]);

  const totalItems = payload
    ? payload.rooms.reduce((sum, r) => sum + r.workItems.filter((w) => w.enabled).length, 0)
    : 0;

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h1 id={titleId}>收到交接丈量資料</h1>
      {payload && (
        <>
          <div className="alert-info">
            <div>
              <strong>來源案場：</strong>
              {payload.projectName}（{payload.siteDate}）
            </div>
            <div className="muted" style={{ marginTop: 4 }}>
              內含 {payload.rooms.length} 個空間（{payload.rooms.map((r) => r.name).join('、')}），共{' '}
              {totalItems} 項泥作工項
            </div>
          </div>

          {projects.length > 0 && (
            <div className="field">
              <label htmlFor="handover-target-proj">合併進哪一個現有案場？（絕不覆蓋原有空間）</label>
              <select
                id="handover-target-proj"
                className="select"
                value={targetProjectId}
                onChange={(e) => setTargetProjectId(e.target.value)}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}（{p.siteDate}，{p.rooms.length} 空間）
                  </option>
                ))}
              </select>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {projects.length > 0 && targetProjectId && (
              <button
                type="button"
                className="btn btn-accent btn-block"
                onClick={() => onMergeIntoProject(targetProjectId)}
              >
                合併空間進選定案場（分區彙整推薦）
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={onCreateNewProject}
            >
              建立為獨立新案場
            </button>
            <button type="button" className="btn btn-outline btn-block" autoFocus onClick={onClose}>
              取消（不匯入）
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
