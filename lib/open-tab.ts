/**
 * 后台新标签页:面板里的打开链接保持当前页焦点,不跳到新标签页,便于连续打开多个。
 * 内容脚本不能调 chrome.tabs,统一发消息给 background 创建 active:false 的标签页;
 * 链接仍渲染成 <a target="_blank">,中键 / Ctrl+点击走浏览器原生行为(本就不抢焦点)。
 */

export const OPEN_BACKGROUND_TAB_MESSAGE = 'quickseo:open-background-tab';

interface OpenTabReply {
  ok?: boolean;
  error?: string;
}

/** 内容脚本侧:让 background 在后台新标签页打开 url;失败时抛出带原因的错误。 */
export async function openInBackgroundTab(url: string): Promise<void> {
  const reply = await chrome.runtime.sendMessage({ type: OPEN_BACKGROUND_TAB_MESSAGE, url }) as OpenTabReply | undefined;
  if (!reply?.ok) throw new Error(reply?.error ?? 'background 没有回应后台打开请求。');
}

/**
 * 把「普通左键点击 → 后台新标签页」接到 <a target="_blank"> 上。
 * 修饰键点击(Ctrl/Cmd/Shift/Alt)与中键不拦截,交给浏览器原生行为。
 */
export function openAnchorInBackground(anchor: HTMLAnchorElement): void {
  anchor.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void openInBackgroundTab(anchor.href).catch((error: unknown) => {
      console.warn('QuickSEO: 后台打开标签页失败,改为前台打开。', error);
      window.open(anchor.href, '_blank', 'noopener,noreferrer');
    });
  });
}

/** background 侧:注册 open-background-tab 消息处理;只接受 http/https 链接。 */
export function registerBackgroundTabOpener(): void {
  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if ((message as { type?: string } | undefined)?.type !== OPEN_BACKGROUND_TAB_MESSAGE) return;
    const url = (message as { url?: unknown }).url;
    let target: URL;
    try {
      target = new URL(typeof url === 'string' ? url : '');
    } catch {
      respond({ ok: false, error: `无效链接: ${String(url)}` });
      return;
    }
    if (target.protocol !== 'https:' && target.protocol !== 'http:') {
      respond({ ok: false, error: `仅支持 http/https 链接: ${target.href}` });
      return;
    }
    void chrome.tabs.create({ url: target.href, active: false })
      .then(() => respond({ ok: true }))
      .catch((error: unknown) => respond({ ok: false, error: String(error) }));
    return true;
  });
}
