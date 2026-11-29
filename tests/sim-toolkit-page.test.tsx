import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import SimToolkit from '../entrypoints/float-panel.content/pages/SimToolkit';
import { KEYWORD_REPORT_URL, SERP_REPORT_URL, SIM_ORIGIN } from '../lib/sim/routes';

const KEYWORD_REPORT_28D = `${SIM_ORIGIN}/#/organicsearch/pageAnalysis/website-keyword-v2/*/999/28d?key=ahrefs.com`;
const KEYWORD_REPORT_12M = `${SIM_ORIGIN}/#/organicsearch/pageAnalysis/website-keyword-v2/united-states/999/12m?key=ahrefs.com`;
const SERP_REPORT = `${SIM_ORIGIN}/#/digitalsuite/acquisition/keyword/organic/search/999/28d/keywordAnalysis_2?keyword=ai%20writer`;
const BACKLINKS_TABLE_WITH_KEY = `${SIM_ORIGIN}/#/digitalsuite/acquisition/backlinks/table/999/?sort=DomainScore&key=ahrefs.com`;

function stubLocation(href: string): void {
  // jsdom 里跨源 replaceState 会抛错,统一用 stubGlobal 提供地址
  vi.stubGlobal('location', new URL(href));
}

/** 原生工具箱渲染在自己的 shadow root 里。 */
const nativePaneHidden = (id: string) => screen.getByTestId('sim-toolkit-host').shadowRoot!.getElementById(id)!.hidden;
const paneDisplay = () => screen.getByTestId('sim-toolkit-host').closest<HTMLElement>('.sim__pane')!.style.display;
const hostDisplay = () => screen.getByTestId('sim-toolkit-host').style.display;
const thumbPosition = () => document.querySelector('.sim-switch__thumb')!.getAttribute('data-position');

function renderPage() {
  const onPeek = vi.fn();
  render(<SimToolkit onPeek={onPeek} />);
  return { onPeek };
}

function slideTo(label: string): void {
  fireEvent.click(screen.getByRole('button', { name: label }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  document.body.innerHTML = '';
});

describe('SimToolkit 页面(滑块开关 + 下方操作区)', () => {
  it('滑块点击只切换下方操作区,不打开任何页面', () => {
    stubLocation('https://example.org/some/page');
    renderPage();
    // 普通网页的初始档位就落在「关键词页面」:选中态、不可提取提示与入口链接立即可见
    expect(screen.getByRole('button', { name: '关键词页面' })).toHaveClass('is-active');
    expect(screen.getByRole('status')).toHaveTextContent('当前页面不可提取');
    expect(hostDisplay()).toBe('none');
    slideTo('关键词页面');
    expect(paneDisplay()).toBe('flex');
    expect(thumbPosition()).toBe('left');
    expect(screen.getByRole('status')).toHaveTextContent('当前页面不可提取');
    // 页面不可提取:操作区整个隐藏,只留提示;提示里的链接新标签页打开 28 天关键词报表
    expect(hostDisplay()).toBe('none');
    const link = screen.getByRole('link', { name: '打开 28 天关键词报表' });
    expect(link).toHaveAttribute('href', KEYWORD_REPORT_URL);
    expect(link).toHaveAttribute('target', '_blank');
    expect(nativePaneHidden('keywords-pane')).toBe(false);
    slideTo('SERP 快照');
    expect(thumbPosition()).toBe('right');
    expect(screen.getByRole('status')).toHaveTextContent('当前页面不可查询');
    // SERP 档同样有报表直达链接,新标签页打开
    const serpLink = screen.getByRole('link', { name: '打开关键词的 SERP 报表' });
    expect(serpLink).toHaveAttribute('href', SERP_REPORT_URL);
    expect(serpLink).toHaveAttribute('target', '_blank');
    expect(hostDisplay()).toBe('none');
    expect(nativePaneHidden('whois-pane')).toBe(false);
    expect(nativePaneHidden('keywords-pane')).toBe(true);
  });

  it('处于关键词报表页:自动滑到关键词档;28 天报表没有不可提取提示', () => {
    stubLocation(KEYWORD_REPORT_28D);
    renderPage();
    expect(thumbPosition()).toBe('left');
    expect(paneDisplay()).toBe('flex');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    // 可提取页面:操作区显示,没有提示链接
    expect(hostDisplay()).toBe('');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(nativePaneHidden('keywords-pane')).toBe(false);
  });

  it('处于 12 个月视图:滑到关键词档,并提示需要 28 天', () => {
    stubLocation(KEYWORD_REPORT_12M);
    renderPage();
    expect(thumbPosition()).toBe('left');
    expect(screen.getByRole('status')).toHaveTextContent('12 个月');
  });

  it('处于 SERP 报表页:自动滑到 SERP 快照档', () => {
    stubLocation(SERP_REPORT);
    renderPage();
    expect(thumbPosition()).toBe('right');
    expect(nativePaneHidden('whois-pane')).toBe(false);
  });

  it('带 key 的反向链接明细:自动打开「外链检查」;滑块两档都不算选中', () => {
    stubLocation(BACKLINKS_TABLE_WITH_KEY);
    renderPage();
    expect(nativePaneHidden('backlinks-pane')).toBe(false);
    expect(screen.queryByRole('button', { name: '外链检查' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '关键词页面' })).not.toHaveClass('is-active');
  });

  it('入口反向链接明细没有 key:不自动打开操作区', () => {
    stubLocation(`${SIM_ORIGIN}/#/digitalsuite/acquisition/backlinks/table/999/?sort=DomainScore`);
    renderPage();
    expect(paneDisplay()).toBe('none');
    // 空档不渲染 thumb,滑块看起来就是未选中
    expect(document.querySelector('.sim-switch__thumb')).toBeNull();
  });

  it('地址里的网站变化(Similarweb 自己写入 key)后,「外链检查」自动打开', () => {
    stubLocation(`${SIM_ORIGIN}/#/digitalsuite/acquisition/backlinks/table/999/?sort=DomainScore`);
    renderPage();
    act(() => {
      location.hash = `${location.hash}&key=ahrefs.com`;
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(nativePaneHidden('backlinks-pane')).toBe(false);
  });
});
