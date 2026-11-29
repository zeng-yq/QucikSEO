/**
 * Gemini 页面兜底填充与自动提交。
 *
 * 当 URL 携带 ?prompt=... 且 Gemini 未自动识别该参数时，
 * 本脚本等待输入框出现，填入 prompt 并触发发送。
 */

const PROMPT_PARAM = 'prompt';

/**
 * 等待任意一个 selector 命中元素，超时返回 null。
 * 使用 MutationObserver 监听 DOM 变化，避免 SPA 懒加载导致错过。
 */
function waitForElement(
  selectors: string[],
  timeoutMs = 10000,
  root: Document | Element = document,
): Promise<Element | null> {
  const existing = selectors.map((s) => root.querySelector(s)).find(Boolean);
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      observer.disconnect();
      resolve(null);
    }, timeoutMs);

    const observer = new MutationObserver(() => {
      const found = selectors.map((s) => root.querySelector(s)).find(Boolean);
      if (found) {
        window.clearTimeout(timer);
        observer.disconnect();
        resolve(found);
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
  });
}

/** 查找发送按钮。 */
function findSendButton(): HTMLElement | null {
  return document.querySelector(
    '[data-test-id="send-button"], button[aria-label*="Send" i], button[aria-label*="发送" i]',
  ) as HTMLElement | null;
}

/** contenteditable 编辑器(Gemini 用 Lexical):execCommand 走编辑器指令,才会进框架的数据模型。 */
function setContentEditableValue(el: Element, value: string): void {
  (el as HTMLElement).focus();
  const selection = window.getSelection();
  selection?.selectAllChildren(el);
  if (typeof document.execCommand === 'function' && document.execCommand('insertText', false, value)) return;
  // execCommand 不可用时退回直接写文本并派发 input;受控编辑器可能感知不到,但聊胜于无
  selection?.selectAllChildren(el);
  el.textContent = value;
  el.dispatchEvent(new InputEvent('input', { bubbles: true, data: value }));
}

/** 设置输入值并触发 React / 框架能感知的事件。 */
function setInputValue(el: Element, value: string): void {
  if (el.tagName.toLowerCase() === 'textarea' && el instanceof HTMLTextAreaElement) {
    const textarea = el;
    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
    if (nativeSetter) {
      nativeSetter.call(textarea, value);
    } else {
      textarea.value = value;
    }
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }

  setContentEditableValue(el, value);
}

/** 只读 URL 里的 prompt 参数,不动地址栏。 */
function peekPrompt(): string | null {
  return new URLSearchParams(location.search).get(PROMPT_PARAM);
}

/** 从地址栏移除 prompt 参数,防止刷新后重复提交。 */
function consumePrompt(): void {
  const params = new URLSearchParams(location.search);
  if (!params.has(PROMPT_PARAM)) return;
  params.delete(PROMPT_PARAM);
  const query = params.toString();
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
}

/** 页面顶部显示一条自动消失的错误提示,避免静默失败。 */
function showNotice(text: string): void {
  const notice = document.createElement('div');
  notice.textContent = text;
  notice.style.cssText = [
    'position:fixed',
    'top:12px',
    'left:50%',
    'transform:translateX(-50%)',
    'z-index:2147483647',
    'padding:8px 14px',
    'font:13px/1.5 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
    'color:#fff',
    'background:#c5221f',
    'border-radius:6px',
    'box-shadow:0 4px 12px rgba(0,0,0,0.24)',
  ].join(';');
  document.body.append(notice);
  window.setTimeout(() => notice.remove(), 6000);
}

export async function autoFillFromUrl(): Promise<void> {
  const prompt = peekPrompt();
  if (!prompt) return;
  consumePrompt();

  // 等待输入框出现；Gemini 是 SPA，textarea 可能延迟渲染。
  // 裸 'textarea' 会匹配页面里任意文本框,这里限定在 Gemini 自己的组件里。
  const input = await waitForElement([
    'textarea[data-test-id="input-text"]',
    'textarea[placeholder*="Ask" i]',
    'textarea[aria-label*="Ask" i]',
    'rich-textarea textarea',
    '[contenteditable="true"][role="textbox"]',
    '[contenteditable="true"]',
  ]);
  if (!input) {
    // 失败时把参数放回地址栏,用户刷新即可重试
    const params = new URLSearchParams(location.search);
    params.set(PROMPT_PARAM, prompt);
    history.replaceState(null, '', `${location.pathname}?${params.toString()}${location.hash}`);
    showNotice('QuickSEO:未找到 Gemini 输入框,prompt 参数已保留在地址栏,刷新后重试。');
    return;
  }

  setInputValue(input, prompt);

  // 稍微延迟再点发送，让框架完成状态更新。
  window.setTimeout(() => {
    const sendBtn = findSendButton();
    if (!sendBtn) {
      const params = new URLSearchParams(location.search);
      params.set(PROMPT_PARAM, prompt);
      history.replaceState(null, '', `${location.pathname}?${params.toString()}${location.hash}`);
      showNotice('QuickSEO:未找到发送按钮,prompt 已填入,参数保留在地址栏,可手动发送。');
      return;
    }
    sendBtn.click();
  }, 100);
}
