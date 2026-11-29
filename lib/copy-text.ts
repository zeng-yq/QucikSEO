/**
 * 剪贴板写入:在给定 shadow root 里放一个临时 textarea 走 execCommand。
 * 面板环境不可依赖 navigator.clipboard(非安全上下文 / 无用户手势授权时会抛错)。
 */

export function copyTextViaShadow(shadow: ShadowRoot, text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
  textarea.setAttribute('aria-hidden', 'true');
  shadow.append(textarea);
  textarea.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}
