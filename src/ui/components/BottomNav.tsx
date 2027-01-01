export type NavTab = 'projects' | 'quick' | 'presets';

interface BottomNavProps {
  active: NavTab;
  onChange: (tab: NavTab) => void;
}

export function BottomNav({ active, onChange }: BottomNavProps) {
  return (
    <nav className="bottom-nav no-print" aria-label="主導覽">
      <button
        type="button"
        className={active === 'projects' ? 'active' : ''}
        onClick={() => onChange('projects')}
        aria-current={active === 'projects' ? 'page' : undefined}
      >
        <span className="nav-icon" aria-hidden="true">
          📐
        </span>
        <span>案場</span>
      </button>
      <button
        type="button"
        className={active === 'quick' ? 'active' : ''}
        onClick={() => onChange('quick')}
        aria-current={active === 'quick' ? 'page' : undefined}
      >
        <span className="nav-icon" aria-hidden="true">
          ⚡
        </span>
        <span>單筆快算</span>
      </button>
      <button
        type="button"
        className={active === 'presets' ? 'active' : ''}
        onClick={() => onChange('presets')}
        aria-current={active === 'presets' ? 'page' : undefined}
      >
        <span className="nav-icon" aria-hidden="true">
          ⚙️
        </span>
        <span>參數預設</span>
      </button>
    </nav>
  );
}
