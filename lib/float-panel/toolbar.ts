/**
 * 工具栏图标点击的处理(background)。
 * 目标:让面板在每一个页面都有反应,而不是只在"恰好注入成功"的页面上出现。
 */

import { PANEL_PING_MESSAGE } from './messages';
import { loadPanelPrefs, savePanelPrefs, togglePanelCollapsed } from './prefs';

/** 悬浮面板内容脚本的构建产物路径(对应 entrypoints/float-panel.content)。 */
export const PANEL_SCRIPT_PATH = 'content-scripts/float-panel.js';

/** 页面不允许注入面板时(chrome://、应用商店等)打开的独立窗口页面。 */
export const STANDALONE_PANEL_URL = '/panel.html';

/** 标签页里是否已挂载悬浮面板。没有接收方时 sendMessage 会拒绝,视为未挂载。 */
export async function hasPanel(tabId: number): Promise<boolean> {
  try {
    const reply = (await chrome.tabs.sendMessage(tabId, { type: PANEL_PING_MESSAGE })) as { ok?: unknown } | undefined;
    return reply?.ok === true;
  } catch {
    return false;
  }
}

/** 注入到页面里执行:清掉扩展重载前残留的旧面板。旧面板的脚本上下文已失效,留着只会显示一个点不动的空壳。 */
function removeStalePanel(): void {
  document.getElementById('quickseo-float-panel')?.remove();
}

// 正在注入的标签页 → 进行中的任务。工具栏连点时复用同一次注入,避免并发双探测/双注入。
const inflightEnsure = new Map<number, Promise<boolean>>();

/** 确保标签页里有悬浮面板;返回 false 表示页面不允许注入。同一标签页并发调用等待同一任务。 */
export function ensurePanel(tabId: number): Promise<boolean> {
  const existing = inflightEnsure.get(tabId);
  if (existing) return existing;
  const task = injectPanel(tabId).finally(() => inflightEnsure.delete(tabId));
  inflightEnsure.set(tabId, task);
  return task;
}

async function injectPanel(tabId: number): Promise<boolean> {
  if (await hasPanel(tabId)) return true;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, func: removeStalePanel });
    await chrome.scripting.executeScript({ target: { tabId }, files: [PANEL_SCRIPT_PATH] });
  } catch {
    return false;
  }
  return hasPanel(tabId);
}

/** 工具栏图标点击:有面板就切换折叠;面板缺失就补注入并展开;受限页面打不开面板时弹出独立窗口。 */
export async function handleToolbarClick(tabId: number): Promise<void> {
  if (await hasPanel(tabId)) {
    await togglePanelCollapsed();
    return;
  }
  if (await ensurePanel(tabId)) {
    if ((await loadPanelPrefs()).collapsed) await savePanelPrefs({ collapsed: false });
    return;
  }
  await chrome.windows.create({
    url: chrome.runtime.getURL(STANDALONE_PANEL_URL),
    type: 'popup',
    width: 390,
    height: 660,
  });
}

/** 扩展安装、更新或重新加载后,已打开的标签页不会自动获得内容脚本;主动补注入,让面板继续可见。 */
export async function injectPanelIntoOpenTabs(): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  await Promise.all(tabs.map((tab) => (tab.id == null ? null : ensurePanel(tab.id))));
}
