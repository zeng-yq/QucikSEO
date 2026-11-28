/** background → 内容脚本:探测悬浮面板是否已挂载;已挂载的一方回复 { ok: true }。 */
export const PANEL_PING_MESSAGE = 'quickseo:panel-ping';

/** 内容脚本侧:回应 background 的探测。 */
export function registerPanelPingResponder(): void {
  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if ((message as { type?: string } | undefined)?.type !== PANEL_PING_MESSAGE) return;
    respond({ ok: true });
  });
}
