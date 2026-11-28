export type Tab = 'sites' | 'tmp';

const TABS: { key: Tab; label: string }[] = [
  { key: 'sites', label: '常用网站' },
  { key: 'tmp', label: 'tmp' },
];

export default function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <div className="tab-bar">
      {TABS.map((it) => (
        <button
          key={it.key}
          type="button"
          className={`tab${tab === it.key ? ' is-active' : ''}`}
          aria-current={tab === it.key ? 'page' : undefined}
          onClick={() => onChange(it.key)}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
