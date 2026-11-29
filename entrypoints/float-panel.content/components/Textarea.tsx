export default function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={props.className ? `qs-textarea ${props.className}` : 'qs-textarea'}
      style={{
        width: '100%', padding: '8px 10px', resize: 'vertical',
        background: 'var(--color-surface-card)', color: 'var(--color-ink)',
        border: '1px solid var(--color-input)', borderRadius: 'var(--radius-xs)',
        fontSize: 13, lineHeight: 1.5, fontFamily: 'var(--font-mono)', ...props.style,
      }}
    />
  );
}
