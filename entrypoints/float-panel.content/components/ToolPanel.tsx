interface ToolPanelProps {
  logo: React.ReactNode;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}

/** 工具卡片壳:统一 logo + 标题 header(可选右侧 action),下方放各工具特有的表单控件。 */
export default function ToolPanel({ logo, title, subtitle, action, children }: ToolPanelProps) {
  return (
    <section
      style={{
        border: '1px solid var(--color-hairline)',
        borderRadius: 0,
        background: 'var(--color-surface-card)',
        padding: 'var(--space-sm) var(--space-md)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 'var(--space-sm)' }}>
        <span style={{ display: 'inline-flex', lineHeight: 0 }}>{logo}</span>
        {/* 组标题用衬线,与站点区块标题同一声音 */}
        <span style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 500, letterSpacing: '-0.01em', color: 'var(--color-ink)' }}>{title}</span>
        {subtitle && <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{subtitle}</span>}
        {action && <span style={{ marginLeft: 'auto' }}>{action}</span>}
      </div>
      {children}
    </section>
  );
}
