import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSimToolkit, type SimToolkit } from '../lib/sim/toolkit';
import { EXTRACTION_SETTINGS_STORAGE_KEY } from '../lib/sim/extraction-settings';
import { PRELOAD_START_EVENT } from '../lib/sim/events';
import { SIM_ORIGIN } from '../lib/sim/routes';
import { WHOIS_SETTINGS_STORAGE_KEY } from '../lib/sim/whois-settings';

// 手动打开的关键词报表入口形态(28 天、不带 key)
const KEYWORD_REPORT_ENTRY = `${SIM_ORIGIN}/#/organicsearch/pageAnalysis/website-keyword-v2/*/999/28d`;

function mount(): { toolkit: SimToolkit; shadow: ShadowRoot } {
  const host = document.createElement('div');
  document.body.append(host);
  const toolkit = createSimToolkit(host, { onCollapse() {} });
  return { toolkit, shadow: host.shadowRoot! };
}

function hiddenPanes(shadow: ShadowRoot): string[] {
  return ['keywords-pane', 'whois-pane', 'backlinks-pane'].filter((id) => shadow.getElementById(id)!.hidden);
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('createSimToolkit', () => {
  it('初始时三个操作区全部隐藏', () => {
    const { shadow } = mount();
    expect(hiddenPanes(shadow)).toEqual(['keywords-pane', 'whois-pane', 'backlinks-pane']);
  });

  it('showTool 一次只显示指定的操作区;传 null 全部隐藏', () => {
    const { toolkit, shadow } = mount();
    toolkit.showTool('whois');
    expect(hiddenPanes(shadow)).toEqual(['keywords-pane', 'backlinks-pane']);
    toolkit.showTool('backlinks');
    expect(hiddenPanes(shadow)).toEqual(['keywords-pane', 'whois-pane']);
    toolkit.showTool(null);
    expect(hiddenPanes(shadow)).toEqual(['keywords-pane', 'whois-pane', 'backlinks-pane']);
  });

  it('两个齿轮各自打开自己的设置弹窗;点背景或 × 关闭', () => {
    const { toolkit, shadow } = mount();
    const toggle = shadow.getElementById('settings-toggle')!;
    const backdrop = shadow.getElementById('settings-backdrop')!;
    const whoisToggle = shadow.getElementById('whois-settings-toggle')!;
    const whoisBackdrop = shadow.getElementById('whois-settings-backdrop')!;
    expect(backdrop.hidden).toBe(true);
    expect(whoisBackdrop.hidden).toBe(true);
    // 关键词档:提取设置
    toggle.click();
    expect(backdrop.hidden).toBe(false);
    expect(whoisBackdrop.hidden).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    backdrop.click();
    expect(backdrop.hidden).toBe(true);
    toggle.click();
    (shadow.getElementById('settings-close') as HTMLButtonElement).click();
    expect(backdrop.hidden).toBe(true);
    // SERP 档:新站查找设置,与提取设置互不相干
    whoisToggle.click();
    expect(whoisBackdrop.hidden).toBe(false);
    expect(backdrop.hidden).toBe(true);
    expect(whoisToggle.getAttribute('aria-expanded')).toBe('true');
    whoisBackdrop.click();
    expect(whoisBackdrop.hidden).toBe(true);
    whoisToggle.click();
    (shadow.getElementById('whois-settings-close') as HTMLButtonElement).click();
    expect(whoisBackdrop.hidden).toBe(true);
    toolkit.destroy();
  });

  it('挂载时读入保存的提取设置', async () => {
    await chrome.storage.local.set({
      [EXTRACTION_SETTINGS_STORAGE_KEY]: { threshold: 5, minimumRecent: 1000, maximumPages: 8 },
    });
    const { toolkit, shadow } = mount();
    const value = (id: string) => (shadow.getElementById(id) as HTMLInputElement).value;
    // 等挂载时异步读入设置的链路走完
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(value('threshold')).toBe('5');
    expect(value('minimum-recent')).toBe('1000');
    expect(value('maximum-pages')).toBe('8');
    toolkit.destroy();
  });

  it('修改设置输入后保存到扩展本地', async () => {
    const { toolkit, shadow } = mount();
    await Promise.resolve();
    const pages = shadow.getElementById('maximum-pages') as HTMLInputElement;
    pages.value = '7';
    pages.dispatchEvent(new Event('change'));
    // 保存以 storage 最新值为底异步合并,等一拍再读
    await new Promise((resolve) => setTimeout(resolve, 0));
    const stored = await chrome.storage.local.get(EXTRACTION_SETTINGS_STORAGE_KEY);
    expect(stored[EXTRACTION_SETTINGS_STORAGE_KEY]).toEqual({ threshold: 3, minimumRecent: null, maximumPages: 7 });
    toolkit.destroy();
  });

  it('修改查找月数后保存到扩展本地', async () => {
    const { toolkit, shadow } = mount();
    await Promise.resolve();
    const months = shadow.getElementById('whois-months') as HTMLInputElement;
    months.value = '8';
    months.dispatchEvent(new Event('input'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const stored = await chrome.storage.local.get(WHOIS_SETTINGS_STORAGE_KEY);
    expect(stored[WHOIS_SETTINGS_STORAGE_KEY]).toEqual({ months: 8 });
    toolkit.destroy();
  });

  it('清空「暴涨倍数」不落盘:NaN 不会把已保存的设置顶回默认值', async () => {
    const { toolkit, shadow } = mount();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const threshold = shadow.getElementById('threshold') as HTMLInputElement;
    threshold.value = '';
    threshold.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const stored = await chrome.storage.local.get(EXTRACTION_SETTINGS_STORAGE_KEY);
    expect(stored[EXTRACTION_SETTINGS_STORAGE_KEY]).toBeUndefined();
    toolkit.destroy();
  });

  describe('等待后台预读期间', () => {
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

    it('改「提取页数」重建预读后,按钮恢复可用而不是永久禁用', async () => {
      vi.stubGlobal('location', new URL(KEYWORD_REPORT_ENTRY));
      const { toolkit, shadow } = mount();
      await tick();
      const extract = shadow.getElementById('extract') as HTMLButtonElement;
      const cancel = shadow.getElementById('cancel') as HTMLButtonElement;
      const pages = shadow.getElementById('maximum-pages') as HTMLInputElement;
      extract.click();
      await tick();
      // 等待预读中:按钮组禁用,「停止」顶替「提取新词」
      expect(extract.disabled).toBe(true);
      expect(extract.hidden).toBe(true);
      expect(cancel.hidden).toBe(false);
      pages.value = '7';
      pages.dispatchEvent(new Event('change'));
      await tick();
      expect(extract.disabled).toBe(false);
      expect(extract.hidden).toBe(false);
      expect(cancel.hidden).toBe(true);
      toolkit.destroy();
    });

    it('点「停止」中止预读,按钮恢复且提示可直接读取报表', async () => {
      vi.stubGlobal('location', new URL(KEYWORD_REPORT_ENTRY));
      const { toolkit, shadow } = mount();
      await tick();
      const extract = shadow.getElementById('extract') as HTMLButtonElement;
      const cancel = shadow.getElementById('cancel') as HTMLButtonElement;
      extract.click();
      await tick();
      cancel.click();
      await tick();
      expect(extract.disabled).toBe(false);
      expect(extract.hidden).toBe(false);
      expect(cancel.hidden).toBe(true);
      expect(shadow.getElementById('status')!.textContent).toContain('已停止后台准备');
      toolkit.destroy();
    });
  });

  describe('预读遵守「提取前页数」', () => {
    /** 收集预读请求(面板 → 捕获脚本的 START 事件)。 */
    function collectPreloadStarts(): Array<Record<string, unknown>> {
      const starts: Array<Record<string, unknown>> = [];
      document.addEventListener(PRELOAD_START_EVENT, (event) => {
        starts.push((event as CustomEvent<Record<string, unknown>>).detail);
      });
      return starts;
    }

    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

    it('关键词报表上自动预读,带上「提取前页数」设置', async () => {
      vi.stubGlobal('location', new URL(KEYWORD_REPORT_ENTRY));
      const starts = collectPreloadStarts();
      const { toolkit } = mount();
      await tick();
      expect(starts).toHaveLength(1);
      expect(starts[0]).toMatchObject({ maximumPages: 3 });
      toolkit.destroy();
    });

    it('改「提取前页数」后按新上限重新预读', async () => {
      vi.stubGlobal('location', new URL(KEYWORD_REPORT_ENTRY));
      const starts = collectPreloadStarts();
      const { toolkit, shadow } = mount();
      await tick();
      expect(starts).toHaveLength(1);
      const pages = shadow.getElementById('maximum-pages') as HTMLInputElement;
      pages.value = '7';
      pages.dispatchEvent(new Event('change'));
      await tick();
      expect(starts).toHaveLength(2);
      expect(starts[1]).toMatchObject({ maximumPages: 7 });
      toolkit.destroy();
    });

    it('留空页数 → 预读全部页(null)', async () => {
      vi.stubGlobal('location', new URL(KEYWORD_REPORT_ENTRY));
      const starts = collectPreloadStarts();
      const { toolkit, shadow } = mount();
      await tick();
      const pages = shadow.getElementById('maximum-pages') as HTMLInputElement;
      pages.value = '';
      pages.dispatchEvent(new Event('change'));
      await tick();
      expect(starts.at(-1)).toMatchObject({ maximumPages: null });
      toolkit.destroy();
    });
  });

  it('不在 sim.3ue.co:不监听路由变化', () => {
    const { toolkit } = mount();
    const listener = vi.fn();
    toolkit.onRouteChange(listener);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(listener).not.toHaveBeenCalled();
    toolkit.destroy();
  });

  it('在 sim.3ue.co:路由变化时通知订阅者;取消订阅或销毁后不再通知', () => {
    vi.stubGlobal('location', new URL(KEYWORD_REPORT_ENTRY));
    const { toolkit } = mount();
    const listener = vi.fn();
    const unsubscribe = toolkit.onRouteChange(listener);
    const second = vi.fn();
    toolkit.onRouteChange(second);

    location.hash = '#/activation/home';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(listener).toHaveBeenLastCalledWith(`${SIM_ORIGIN}/#/activation/home`);
    expect(second).toHaveBeenCalledTimes(1);

    unsubscribe();
    location.hash = '#/digitalsuite/acquisition/backlinks/overview/999/';
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);

    toolkit.destroy();
    location.hash = '#/activation/home';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(second).toHaveBeenCalledTimes(2);
  });
});
