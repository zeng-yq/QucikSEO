import { describe, it, expect, vi } from 'vitest';
import { applyAutoOpenPrefs, detectAutoOpenTab } from '../lib/float-panel/auto-open';
import { getPanelTab, setPanelTab } from '../lib/float-panel/tab-selection';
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
  it('命中页面:本标签页页签切到对应档,面板展开,位置保留且不写 tab 进全局偏好', async () => {
    setPanelTab('sites');
    await chrome.storage.local.set({
      [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true, panel: { left: 10, top: 20 }, ball: { left: 30, top: 40 } },
    });
    await applyAutoOpenPrefs('https://www.google.com/search?q=seo');
    expect(getPanelTab()).toBe('google');
    expect(await storedPrefs()).toEqual({
      collapsed: false, panel: { left: 10, top: 20 }, ball: { left: 30, top: 40 },
    });
    setPanelTab('sites');
  });
  it('面板已展开:只切本地页签,不再写 storage', async () => {
    setPanelTab('sites');
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS } });
    const setSpy = vi.spyOn(chrome.storage.local, 'set');
    await applyAutoOpenPrefs('https://sim.3ue.co/#/organicsearch/pageAnalysis/website-keyword-v2/united-states/999/28d?key=example.com');
    expect(getPanelTab()).toBe('sim');
    expect(setSpy).not.toHaveBeenCalled();
    setSpy.mockRestore();
    setPanelTab('sites');
  });
  it('非支持页面:不写 storage,也不动本地页签', async () => {
    setPanelTab('sim');
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true } });
    const setSpy = vi.spyOn(chrome.storage.local, 'set');
    await applyAutoOpenPrefs('https://example.com/page');
    expect(setSpy).not.toHaveBeenCalled();
    expect(getPanelTab()).toBe('sim');
    expect(await storedPrefs()).toMatchObject({ collapsed: true });
    setSpy.mockRestore();
    setPanelTab('sites');
  });
});
