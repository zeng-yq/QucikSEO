import { describe, it, expect, vi } from 'vitest';
import { applyAutoOpenPrefs, detectAutoOpenTab } from '../lib/float-panel/auto-open';
import { DEFAULT_PANEL_PREFS, PANEL_PREFS_STORAGE_KEY } from '../lib/float-panel/prefs';

const storedPrefs = async () => (await chrome.storage.local.get(PANEL_PREFS_STORAGE_KEY))[PANEL_PREFS_STORAGE_KEY];

describe('detectAutoOpenTab', () => {
  it('Google 搜索结果页 → google;谷歌首页与其它搜索引擎 → null', () => {
    expect(detectAutoOpenTab('https://www.google.com/search?q=seo')).toBe('google');
    expect(detectAutoOpenTab('https://www.google.co.jp/search?q=seo')).toBe('google');
    expect(detectAutoOpenTab('https://www.google.com/')).toBeNull();
    expect(detectAutoOpenTab('https://www.baidu.com/s?wd=seo')).toBeNull();
  });
  it('Similarweb 关键词报表与 SERP 快照 → sim;反向链接等其它报表 → null', () => {
    expect(detectAutoOpenTab('https://sim.3ue.co/#/organicsearch/pageAnalysis/website-keyword-v2/united-states/999/28d?key=example.com')).toBe('sim');
    expect(detectAutoOpenTab('https://sim.3ue.co/#/digitalsuite/acquisition/keyword/organic/search/999/28d/keywordAnalysis_2?keyword=seo')).toBe('sim');
    expect(detectAutoOpenTab('https://sim.3ue.co/#/digitalsuite/acquisition/backlinks/table/999/?key=example.com')).toBeNull();
    expect(detectAutoOpenTab('https://sim.3ue.co/')).toBeNull();
  });
  it('无关网站与非法地址 → null', () => {
    expect(detectAutoOpenTab('https://example.com/page')).toBeNull();
    expect(detectAutoOpenTab('not a url')).toBeNull();
  });
});

describe('applyAutoOpenPrefs', () => {
  it('命中页面:展开面板并切到对应页签,保留面板与悬浮球位置', async () => {
    await chrome.storage.local.set({
      [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true, tab: 'sites', panel: { left: 10, top: 20 }, ball: { left: 30, top: 40 } },
    });
    await applyAutoOpenPrefs('https://www.google.com/search?q=seo');
    expect(await storedPrefs()).toEqual({
      collapsed: false, panel: { left: 10, top: 20 }, ball: { left: 30, top: 40 }, tab: 'google',
    });
  });
  it('页签与折叠状态已就位:不再写 storage', async () => {
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, tab: 'sim' } });
    const setSpy = vi.spyOn(chrome.storage.local, 'set');
    await applyAutoOpenPrefs('https://sim.3ue.co/#/organicsearch/pageAnalysis/website-keyword-v2/united-states/999/28d?key=example.com');
    expect(setSpy).not.toHaveBeenCalled();
    setSpy.mockRestore();
  });
  it('非支持页面:不写 storage,偏好原样保留', async () => {
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true, tab: 'sim' } });
    const setSpy = vi.spyOn(chrome.storage.local, 'set');
    await applyAutoOpenPrefs('https://example.com/page');
    expect(setSpy).not.toHaveBeenCalled();
    expect(await storedPrefs()).toMatchObject({ collapsed: true, tab: 'sim' });
    setSpy.mockRestore();
  });
});
