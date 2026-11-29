import { describe, it, expect, vi } from 'vitest';
import { applyAutoOpenPrefs, detectAutoOpenTab } from '../lib/float-panel/auto-open';
import { getPanelTab, setPanelTab } from '../lib/float-panel/tab-selection';
import { chromeMocks } from './setup';

/** 模拟 background 对 get 消息的回应(折叠状态是否被显式设置过);set 消息一律回 ok。 */
function mockCollapsedExplicit(explicit: boolean, collapsed = true): void {
  chromeMocks.runtimeSendMessage.mockImplementation((message: unknown) => {
    const type = (message as { type?: string })?.type;
    if (type === 'quickseo:tab-state-get') {
      return Promise.resolve({ state: { collapsed, panel: null, ball: null }, collapsedExplicit: explicit });
    }
    return Promise.resolve({ ok: true });
  });
}

/** 面板发出的「写折叠状态」消息里是否包含指定值。 */
const hasCollapseSet = (collapsed: boolean) =>
  chromeMocks.runtimeSendMessage.mock.calls.some(([message]) =>
    (message as { type?: string; patch?: { collapsed?: unknown } })?.type === 'quickseo:tab-state-set'
    && (message as { patch?: { collapsed?: unknown } }).patch?.collapsed === collapsed);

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
  it('支持页面且折叠从未显式设置:切页签并自动展开(写显式 collapsed: false)', async () => {
    mockCollapsedExplicit(false);
    setPanelTab('sites');
    await applyAutoOpenPrefs('https://www.google.com/search?q=seo');
    expect(getPanelTab()).toBe('google');
    expect(hasCollapseSet(false)).toBe(true);
    setPanelTab('sites');
  });
  it('支持页面但用户显式折叠过:只切页签,不再自动展开', async () => {
    mockCollapsedExplicit(true, true);
    setPanelTab('sites');
    await applyAutoOpenPrefs('https://sim.3ue.co/#/organicsearch/pageAnalysis/website-keyword-v2/united-states/999/28d?key=example.com');
    expect(getPanelTab()).toBe('sim');
    expect(chromeMocks.runtimeSendMessage).toHaveBeenCalledTimes(1); // 只有 get,没有 set
    setPanelTab('sites');
  });
  it('支持页面且已显式展开:不重复写', async () => {
    mockCollapsedExplicit(true, false);
    await applyAutoOpenPrefs('https://sim.3ue.co/#/digitalsuite/acquisition/keyword/organic/search/999/28d/keywordAnalysis_2?keyword=seo');
    expect(chromeMocks.runtimeSendMessage).toHaveBeenCalledTimes(1);
  });
  it('非支持页面:不发任何消息,也不动本地页签(保持默认折叠)', async () => {
    setPanelTab('sim');
    await applyAutoOpenPrefs('https://example.com/page');
    expect(chromeMocks.runtimeSendMessage).not.toHaveBeenCalled();
    expect(getPanelTab()).toBe('sim');
    setPanelTab('sites');
  });
});
