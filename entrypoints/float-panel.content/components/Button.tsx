interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
}
/** 基础样式与 hover/active 在 global.css 的 .qs-btn;这里只挂类名,调用方的内联覆盖仍然生效。 */
export default function Button({ variant = 'primary', style, className, ...rest }: ButtonProps) {
  const variantClass = `qs-btn qs-btn--${variant}`;
  return <button {...rest} className={className ? `${variantClass} ${className}` : variantClass} style={style} />;
}
