/**
 * 外链报表路由规则与 Excel 下载匹配(纯函数,移植自 similarweb-toolkit/backlinks-rules.js)。
 */

import { normalizeDomain } from './whois-rules';

export interface BacklinkScope {
  source: string;
  href: string;
  ready: boolean;
}

const backlinksRoute = /^#\/digitalsuite\/acquisition\/backlinks\/(table|domains|overview)\/([^/]+)\//i;
const keywordsRoute = /^#\/organicsearch\/pageAnalysis\/website-keyword-v2\/[^/]+\/([^/]+)\/[^/?]+/i;

/**
 * 从当前 hash 解析可用的外链报表:
 *  - 已在 table 报表 → ready: true,原样使用
 *  - 在关键词页/其它外链视图 → 构造 table 报表链接(ready: false,需要跳转)
 *  - 不在相关报表 → null
 */
export function backlinkReport(hash: string): BacklinkScope | null {
  const params = new URLSearchParams(hash.split('?')[1]);
  const source = normalizeDomain(params.get('key'));
  if (!source) return null;
  const report = backlinksRoute.exec(hash);
  if (report && report[1].toLowerCase() === 'table') return { source, href: hash, ready: true };
  const site = keywordsRoute.exec(hash);
  if (!report && !site) return null;
  const country = report?.[2] ?? site![1];
  const query = new URLSearchParams({
    duration: params.get('duration') || '28d', key: source, sort: 'DomainScore', asc: 'false',
  });
  return { source, href: `#/digitalsuite/acquisition/backlinks/table/${country}/?${query}`, ready: false };
}

/** 判断一条浏览器下载是否为当前报表触发的 Similarweb 原生 Excel(排除扩展自身下载)。 */
export function nativeExcelDownload(item: chrome.downloads.DownloadItem, reportUrl: string): boolean {
  if (item.byExtensionId || !/\.xlsx$/i.test(item.filename ?? '')) return false;
  const report = new URL(reportUrl);
  try {
    if (item.referrer) {
      const referrer = new URL(item.referrer);
      if (referrer.origin !== report.origin || (referrer.hash && referrer.hash !== report.hash)) return false;
    }
    return [item.url, item.finalUrl].some(address => address && new URL(address).origin === report.origin);
  } catch {
    return false;
  }
}
