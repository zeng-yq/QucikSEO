/**
 * 悬浮面板偏好,保存在 chrome.storage.local。
 * 所有标签页共享同一份:在任一标签页折叠或拖动,其它标签页同步变化。
 */

import type { Point } from './geometry';

export const PANEL_PREFS_STORAGE_KEY = 'quickseo:panel-prefs';

export type PanelTab = 'sites' | 'google' | 'sim';

export interface PanelPrefs {
  /** true 表示折叠成悬浮球。 */
  collapsed: boolean;
  /** 面板左上角;null 表示停在默认位置(右下角)。 */
  panel: Point | null;
  /** 悬浮球最近一次拖到的左上角;null 表示没拖过,折叠时贴在面板右上角。 */
  ball: Point | null;
  /** 最近打开的顶层页签。 */
  tab: PanelTab;
}

export const DEFAULT_PANEL_PREFS: PanelPrefs = { collapsed: false, panel: null, ball: null, tab: 'sites' };

function readPoint(value: unknown): Point | null {
  if (typeof value !== 'object' || value === null) return null;
  const { left, top } = value as Record<string, unknown>;
  return Number.isFinite(left) && Number.isFinite(top) ? { left: left as number, top: top as number } : null;
}

/** 校验 storage 里的原始数据,非法字段回退默认值。 */
export function normalizePanelPrefs(value: unknown): PanelPrefs {
  if (typeof value !== 'object' || value === null) return { ...DEFAULT_PANEL_PREFS };
  const raw = value as Record<string, unknown>;
  return {
    collapsed: raw.collapsed === true,
    panel: readPoint(raw.panel),
    ball: readPoint(raw.ball),
    tab: raw.tab === 'sim' || raw.tab === 'google' ? raw.tab : 'sites',
  };
}

// 最近一次读到或写入的偏好。合并保存时以它为底,避免连续保存互相覆盖。
let current: PanelPrefs = { ...DEFAULT_PANEL_PREFS };

export function loadPanelPrefs(): Promise<PanelPrefs> {
  return chrome.storage.local.get(PANEL_PREFS_STORAGE_KEY).then((items) => {
    current = normalizePanelPrefs(items[PANEL_PREFS_STORAGE_KEY]);
    return current;
  });
}

/** 合并保存部分字段。 */
export async function savePanelPrefs(patch: Partial<PanelPrefs>): Promise<void> {
  current = { ...current, ...patch };
  await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: current });
}

/** 订阅偏好变化(来自其它标签页或本标签页的写入),返回取消订阅函数。 */
export function onPanelPrefsChange(listener: (prefs: PanelPrefs) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[PANEL_PREFS_STORAGE_KEY];
    if (area !== 'local' || !change) return;
    current = normalizePanelPrefs(change.newValue);
    listener(current);
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

/** 翻转全局折叠状态(工具栏图标点击时调用)。 */
export async function togglePanelCollapsed(): Promise<void> {
  const prefs = await loadPanelPrefs();
  await savePanelPrefs({ collapsed: !prefs.collapsed });
}
