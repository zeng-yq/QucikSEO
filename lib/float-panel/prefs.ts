/**
 * 悬浮面板偏好,保存在 chrome.storage.local。
 * 所有标签页共享同一份:在任一标签页折叠或拖动,其它标签页同步变化。
 * 保存以 storage 最新值为底串行合并,background 与各标签页并发保存不同字段时不会互相覆盖。
 */

import { createStoredPref } from '../stored-pref';
import type { Point } from './geometry';

export const PANEL_PREFS_STORAGE_KEY = 'quickseo:panel-prefs';

export interface PanelPrefs {
  /** true 表示折叠成悬浮球。 */
  collapsed: boolean;
  /** 面板左上角;null 表示停在默认位置(右下角)。 */
  panel: Point | null;
  /** 悬浮球最近一次拖到的左上角;null 表示没拖过,折叠时贴在面板右上角。 */
  ball: Point | null;
}

export const DEFAULT_PANEL_PREFS: PanelPrefs = { collapsed: false, panel: null, ball: null };

function readPoint(value: unknown): Point | null {
  if (typeof value !== 'object' || value === null) return null;
  const { left, top } = value as Record<string, unknown>;
  return Number.isFinite(left) && Number.isFinite(top) ? { left: left as number, top: top as number } : null;
}

/** 校验 storage 里的原始数据,非法字段回退默认值(旧版本存过的 tab 字段直接丢弃)。 */
export function normalizePanelPrefs(value: unknown): PanelPrefs {
  if (typeof value !== 'object' || value === null) return { ...DEFAULT_PANEL_PREFS };
  const raw = value as Record<string, unknown>;
  return {
    collapsed: raw.collapsed === true,
    panel: readPoint(raw.panel),
    ball: readPoint(raw.ball),
  };
}

const pref = createStoredPref(PANEL_PREFS_STORAGE_KEY, normalizePanelPrefs, DEFAULT_PANEL_PREFS);

export function loadPanelPrefs(): Promise<PanelPrefs> {
  return pref.load();
}

/** 合并保存部分字段;以 storage 最新值为底,不会覆盖其它标签页刚写入的字段。 */
export function savePanelPrefs(patch: Partial<PanelPrefs>): Promise<void> {
  return pref.save(patch);
}

/** 订阅偏好变化(来自其它标签页或本标签页的写入),返回取消订阅函数。 */
export function onPanelPrefsChange(listener: (prefs: PanelPrefs) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[PANEL_PREFS_STORAGE_KEY];
    if (area !== 'local' || !change) return;
    listener(normalizePanelPrefs(change.newValue));
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

/** 翻转全局折叠状态(工具栏图标点击时调用);读改写在排他段里完成,快速连点不丢翻转。 */
export function togglePanelCollapsed(): Promise<void> {
  return pref.update(latest => ({ collapsed: !latest.collapsed }));
}
