import { describe, it, expect, vi } from 'vitest';
import {
  DEFAULT_PANEL_PREFS, loadPanelPrefs, normalizePanelPrefs, onPanelPrefsChange, PANEL_PREFS_STORAGE_KEY,
  savePanelPrefs, togglePanelCollapsed,
} from '../lib/float-panel/prefs';

const storedPrefs = async () => (await chrome.storage.local.get(PANEL_PREFS_STORAGE_KEY))[PANEL_PREFS_STORAGE_KEY];

describe('normalizePanelPrefs', () => {
  it('空数据回退默认偏好', () => {
    expect(normalizePanelPrefs(undefined)).toEqual(DEFAULT_PANEL_PREFS);
    expect(normalizePanelPrefs('garbage')).toEqual(DEFAULT_PANEL_PREFS);
  });
  it('非法字段逐项回退,合法字段保留;旧版本存过的 tab 字段被丢弃', () => {
    expect(normalizePanelPrefs({
      collapsed: 'yes', panel: { left: 10, top: 20 }, ball: { left: 'x', top: 2 }, tab: 'sim',
    })).toEqual({ collapsed: false, panel: { left: 10, top: 20 }, ball: null });
  });
});

describe('loadPanelPrefs / savePanelPrefs', () => {
  it('没有存过 → 默认偏好', async () => {
    expect(await loadPanelPrefs()).toEqual(DEFAULT_PANEL_PREFS);
  });
  it('连续两次保存不同字段互不覆盖', async () => {
    await loadPanelPrefs();
    await savePanelPrefs({ collapsed: true });
    await savePanelPrefs({ ball: { left: 1, top: 2 } });
    expect(await storedPrefs()).toEqual({ ...DEFAULT_PANEL_PREFS, collapsed: true, ball: { left: 1, top: 2 } });
  });
  it('以 storage 最新值为底合并:其它标签页刚写的位置不会被本标签页的保存覆盖', async () => {
    // 模拟另一个标签页刚保存了面板位置与折叠状态,本标签页的内存缓存还是旧的
    await chrome.storage.local.set({
      [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true, panel: { left: 5, top: 6 } },
    });
    await savePanelPrefs({ ball: { left: 1, top: 2 } });
    expect(await storedPrefs()).toEqual({
      ...DEFAULT_PANEL_PREFS, collapsed: true, panel: { left: 5, top: 6 }, ball: { left: 1, top: 2 },
    });
  });
});

describe('onPanelPrefsChange', () => {
  it('其它标签页的写入会通知订阅者;取消订阅后不再通知', async () => {
    const listener = vi.fn();
    const unsubscribe = onPanelPrefsChange(listener);
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true } });
    expect(listener).toHaveBeenLastCalledWith({ ...DEFAULT_PANEL_PREFS, collapsed: true });
    unsubscribe();
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: DEFAULT_PANEL_PREFS });
    expect(listener).toHaveBeenCalledTimes(1);
  });
  it('忽略无关 storage key', async () => {
    const listener = vi.fn();
    onPanelPrefsChange(listener);
    await chrome.storage.local.set({ 'other:key': 1 });
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('togglePanelCollapsed', () => {
  it('来回翻转折叠状态并保留其它字段', async () => {
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, panel: { left: 7, top: 8 } } });
    await togglePanelCollapsed();
    expect(await storedPrefs()).toMatchObject({ collapsed: true, panel: { left: 7, top: 8 } });
    await togglePanelCollapsed();
    expect(await storedPrefs()).toMatchObject({ collapsed: false, panel: { left: 7, top: 8 } });
  });
});
