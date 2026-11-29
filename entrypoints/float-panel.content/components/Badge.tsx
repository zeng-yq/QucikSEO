export default function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span style={{
      display: 'inline-block', background: 'var(--color-surface-soft)', color: 'var(--color-muted)',
      fontSize: 12, fontWeight: 500, borderRadius: 0, padding: '2px 10px',
    }}>{children}</span>
  );
}
