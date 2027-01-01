import React, { useCallback, useEffect, useRef, useState } from 'react';
import { decodeShareHash, type SharePayload } from './domain/handover';
import { AppProvider, useAppState } from './state/AppContext';
import { BottomNav, type NavTab } from './ui/components/BottomNav';
import { HandoverImportDialog } from './ui/components/HandoverImportDialog';
import { PresetsPage } from './ui/pages/PresetsPage';
import { ProjectDetailPage } from './ui/pages/ProjectDetailPage';
import { ProjectsPage } from './ui/pages/ProjectsPage';
import { QuickCalcPage } from './ui/pages/QuickCalcPage';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : '發生未預期的畫面錯誤',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="container" style={{ paddingTop: 32 }}>
          <section className="card" style={{ borderColor: 'var(--danger)' }}>
            <h2>畫面發生異常（已攔截保護）</h2>
            <p className="muted" style={{ margin: 0 }}>
              錯誤訊息：{this.state.message}
            </p>
            <p className="muted" style={{ margin: 0 }}>
              你的離線案場資料仍在裝置中，請先嘗試重新載入頁面。
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              重新載入工具
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

function AppShell() {
  const { isReady, projects, mergeShareIntoProject, importShareAsNewProject } = useAppState();
  const [activeTab, setActiveTab] = useState<NavTab>('projects');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [incomingShare, setIncomingShare] = useState<SharePayload | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const clearShareHash = useCallback(() => {
    if (window.location.hash.startsWith('#share=')) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  }, []);

  useEffect(() => {
    if (!isReady) return;
    const inspectHash = async () => {
      if (!window.location.hash.startsWith('#share=')) return;
      const decoded = await decodeShareHash(window.location.hash);
      if (decoded.ok) {
        setIncomingShare(decoded.payload);
      } else {
        clearShareHash();
        showToast(decoded.error);
      }
    };
    void inspectHash();
    const onHashChange = () => {
      void inspectHash();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [isReady, clearShareHash, showToast]);

  if (!isReady) {
    return (
      <div className="container" style={{ paddingTop: 48, textAlign: 'center' }}>
        <p className="muted">載入離線資料庫中…</p>
      </div>
    );
  }

  const activeProject = selectedProjectId
    ? projects.find((p) => p.id === selectedProjectId) ?? null
    : null;

  return (
    <div className="app-shell">
      {activeTab === 'projects' && !activeProject && (
        <ProjectsPage
          onSelectProject={(id) => setSelectedProjectId(id)}
          onToast={showToast}
        />
      )}

      {activeTab === 'projects' && activeProject && (
        <ProjectDetailPage
          project={activeProject}
          onBack={() => setSelectedProjectId(null)}
          onToast={showToast}
        />
      )}

      {activeTab === 'quick' && (
        <QuickCalcPage
          onSavedToProject={(projectId) => {
            setSelectedProjectId(projectId);
            setActiveTab('projects');
          }}
          onToast={showToast}
        />
      )}

      {activeTab === 'presets' && <PresetsPage onToast={showToast} />}

      <BottomNav
        active={activeTab}
        onChange={(tab) => {
          setActiveTab(tab);
          if (tab !== 'projects') {
            setSelectedProjectId(null);
          }
        }}
      />

      <HandoverImportDialog
        payload={incomingShare}
        projects={projects}
        onMergeIntoProject={(targetId) => {
          if (!incomingShare) return;
          mergeShareIntoProject(targetId, incomingShare.rooms);
          const count = incomingShare.rooms.length;
          setIncomingShare(null);
          clearShareHash();
          setSelectedProjectId(targetId);
          setActiveTab('projects');
          showToast(`已將 ${count} 個空間安全合併進案場！`);
        }}
        onCreateNewProject={() => {
          if (!incomingShare) return;
          const created = importShareAsNewProject(incomingShare);
          setIncomingShare(null);
          clearShareHash();
          setSelectedProjectId(created.id);
          setActiveTab('projects');
          showToast(`已匯入為新案場：${created.name}`);
        }}
        onClose={() => {
          setIncomingShare(null);
          clearShareHash();
        }}
      />

      {toastMsg && (
        <div className="toast no-print" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </AppErrorBoundary>
  );
}

export default App;
