import { describe, it, expect } from 'vitest';
import { backlinkReport, nativeExcelDownload } from '../lib/sim/backlinks-rules';

describe('backlinkReport', () => {
  it('已在 table 报表 → ready: true 原样使用', () => {
    const hash = '#/digitalsuite/acquisition/backlinks/table/united-states/?key=example.com&duration=28d';
    expect(backlinkReport(hash)).toEqual({ source: 'example.com', href: hash, ready: true });
  });

  it('在网站关键词报表 → 构造 table 报表链接(ready: false)', () => {
    const scope = backlinkReport('#/organicsearch/pageAnalysis/website-keyword-v2/united-states/example.com/28d?duration=28d&key=example.com');
    expect(scope).toMatchObject({ source: 'example.com', ready: false });
    // 与原版一致:取关键词路由的第二个路径段作为报表地域参数
    expect(scope!.href).toContain('#/digitalsuite/acquisition/backlinks/table/example.com/');
    expect(scope!.href).toContain('key=example.com');
  });

  it('不在相关报表或缺少 key → null', () => {
    expect(backlinkReport('#/digitalsuite/acquisition/backlinks/overview/united-states/')).toBeNull();
    expect(backlinkReport('#/some/other/page')).toBeNull();
  });
});

describe('nativeExcelDownload', () => {
  const reportUrl = 'https://sim.3ue.co/#/digitalsuite/acquisition/backlinks/table/united-states/?key=example.com';

  function item(overrides: Partial<chrome.downloads.DownloadItem>): chrome.downloads.DownloadItem {
    return {
      id: 1, filename: '/tmp/report.xlsx', state: 'complete', exists: true,
      url: 'blob:https://sim.3ue.co/abc', finalUrl: '', referrer: '',
      ...overrides,
    } as chrome.downloads.DownloadItem;
  }

  it('匹配站内来源的 xlsx 下载', () => {
    expect(nativeExcelDownload(item({}), reportUrl)).toBe(true);
    expect(nativeExcelDownload(item({ url: 'blob:https://evil.com/x', finalUrl: '' }), reportUrl)).toBe(false);
  });

  it('扩展自身下载与非 xlsx → false', () => {
    expect(nativeExcelDownload(item({ byExtensionId: 'abc' }), reportUrl)).toBe(false);
    expect(nativeExcelDownload(item({ filename: '/tmp/report.csv' }), reportUrl)).toBe(false);
  });

  it('referrer 指向其它报表 → false', () => {
    expect(nativeExcelDownload(item({ referrer: 'https://sim.3ue.co/#/other/report' }), reportUrl)).toBe(false);
  });
});
