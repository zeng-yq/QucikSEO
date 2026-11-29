import { afterEach, describe, it, expect } from 'vitest';
import { extractGoogleDomains, extractGoogleResults, isGoogleSearchPage, readSiteDataStats } from '../lib/google/rules';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('isGoogleSearchPage', () => {
  it('Google 各分域的 /search 路径 → 是搜索结果页', () => {
    expect(isGoogleSearchPage('https://www.google.com/search?q=psl+score')).toBe(true);
    expect(isGoogleSearchPage('https://www.google.co.uk/search?q=x#ab')).toBe(true);
    expect(isGoogleSearchPage('https://www.google.com.hk/search?q=x')).toBe(true);
  });

  it('非搜索页或非 Google 域 → 否', () => {
    expect(isGoogleSearchPage('https://www.google.com/')).toBe(false);
    expect(isGoogleSearchPage('https://www.google.com/webhp')).toBe(false);
    expect(isGoogleSearchPage('https://example.com/search?q=x')).toBe(false);
    expect(isGoogleSearchPage('not a url')).toBe(false);
  });
});

describe('extractGoogleResults', () => {
  function mount(): void {
    document.body.innerHTML = `
      <div id="search">
        <div class="g" id="block-1">
          <a href="https://thefacereport.com/tools/psl"><h3>PSL Score Test</h3></a>
          <div class="sitedata"><span>每月访问量: 1.32M</span><span>域名创建: 2026/3/12</span><span>DR: 28</span></div>
        </div>
        <div class="g" id="block-2">
          <a href="https://www.example.com/"><h3>Example Domain</h3></a>
        </div>
        <div class="g">
          <a href="https://thefacereport.com/other"><h3>同一域名的子页</h3></a>
        </div>
      </div>`;
  }

  it('按出现顺序提取主结果域名并去重', () => {
    mount();
    expect(extractGoogleDomains()).toEqual(['thefacereport.com', 'www.example.com']);
  });

  it('记录每个域名所在的结果块,供 SiteData 解析定位', () => {
    mount();
    const [first] = extractGoogleResults();
    expect(first.container?.id).toBe('block-1');
  });

  it('没有结果或相对链接无法解析时不误报', () => {
    document.body.innerHTML = '<div id="search"><a href="/search?q=x"><h3>站内</h3></a></div>';
    expect(extractGoogleDomains()).toEqual([]);
    document.body.innerHTML = '';
    expect(extractGoogleDomains()).toEqual([]);
  });
});

describe('readSiteDataStats', () => {
  it('从结果块文本解析访问量、DR 与域名创建', () => {
    document.body.innerHTML = `
      <div class="g" id="block">
        <a href="https://a.com/"><h3>t</h3></a>
        <div class="sitedata"><span>每月访问量: 1.32M</span><span>域名创建: 2026/3/12</span><span>DR: 28</span></div>
      </div>`;
    expect(readSiteDataStats(document.getElementById('block'))).toEqual({
      visits: '1.32M', dr: 28, created: '2026/3/12',
    });
  });

  it('没有 SiteData 注入或数值缺失时返回 null,不误读无关文本', () => {
    document.body.innerHTML = '<div class="g" id="block"><a href="https://a.com/"><h3>t</h3></a></div>';
    expect(readSiteDataStats(document.getElementById('block'))).toEqual({ visits: null, dr: null, created: null });
    expect(readSiteDataStats(null)).toEqual({ visits: null, dr: null, created: null });
    document.body.innerHTML = '<div id="block"><span>DR: 85.6%</span><span>DR:</span></div>';
    expect(readSiteDataStats(document.getElementById('block'))).toEqual({ visits: null, dr: null, created: null });
  });
});
