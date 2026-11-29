/**
 * 剪贴板写入:优先 navigator.clipboard(异步、官方 API);
 * 不可用或被拒(非安全上下文 / 文档失焦 / 无授权)时,退回给定 shadow root 里
 * 放临时 textarea 走 execCommand 的旧路径。
 */

export async function copyTextViaShadow(shadow: ShadowRoot, text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 落到 execCommand 兜底
    }
  }
  return copyTextViaExecCommand(shadow, text);
}

function copyTextViaExecCommand(shadow: ShadowRoot, text: string): boolean {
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
