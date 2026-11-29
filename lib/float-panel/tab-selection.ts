/**
 * 当前标签页选中的面板页签。
 * 刻意放在内存里而不是 chrome.storage:每个标签页(以及独立窗口)各自记住自己的选择,
 * 互不影响;页面刷新后回到自动识别或默认的页签。折叠状态与位置仍走全局偏好(prefs.ts)。
 */

export type PanelTab = 'sites' | 'google' | 'sim';

let current: PanelTab = 'sites';
const listeners = new Set<(tab: PanelTab) => void>();

export function getPanelTab(): PanelTab {
  return current;
}

export function setPanelTab(tab: PanelTab): void {
  current = tab;
  for (const listener of listeners) listener(current);
}

/** 订阅本标签页的页签变化,返回取消订阅函数。 */
export function onPanelTabChange(listener: (tab: PanelTab) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
