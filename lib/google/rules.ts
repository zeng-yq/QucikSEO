/**
 * Google 搜索快照的页面识别与提取(纯函数,便于 jsdom 测试)。
 * 域名来自 Google 结果页的 DOM;每月访问量与 DR 解析自 SiteData 扩展注入在
 * 结果块里的统计文本(文本锚定,不依赖它的类名)。
 */

import { normalizeDomain } from '../sim/whois-rules';

/** 当前地址是否为 Google 搜索结果页(www.google.com、各国分域同理)。 */
export function isGoogleSearchPage(href: string): boolean {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  return /(^|\.)google\.[a-z]{2,}(\.[a-z]{2,})?$/.test(url.hostname) && url.pathname === '/search';
}

export interface GoogleResult {
  domain: string;
  /** 结果块容器;SiteData 的统计注入在块内,用于就近解析。 */
  container: Element | null;
}

export interface SiteDataStats {
  visits: string | null;
  dr: number | null;
  created: string | null;
}

const resultContainerSelector = 'div.g, div.MjjYud';

/** 从 Google 搜索结果页读出主结果域名,按出现顺序去重;doc 参数便于测试。 */
export function extractGoogleResults(doc: Document = document): GoogleResult[] {
  const results: GoogleResult[] = [];
  const seen = new Set<string>();
  for (const heading of doc.querySelectorAll('#search a[href] h3')) {
    const anchor = heading.closest('a[href]');
    if (!anchor) continue;
    let domain: string | null = null;
    try {
      domain = normalizeDomain(new URL(anchor.getAttribute('href')!, urlBase(doc)).hostname);
    } catch {
      domain = null;
    }
    if (domain && !seen.has(domain)) {
      seen.add(domain);
      results.push({ domain, container: anchor.closest(resultContainerSelector) });
    }
  }
  return results;
}

export function extractGoogleDomains(doc: Document = document): string[] {
  return extractGoogleResults(doc).map(result => result.domain);
}

function urlBase(doc: Document): string {
  return doc.baseURI || 'https://www.google.com/';
}

/** 从结果块文本解析 SiteData 注入的统计;块为空或还没注入时三个字段都是 null。 */
export function readSiteDataStats(container: Element | null): SiteDataStats {
  const text = container?.textContent ?? '';
  const visits = /每月访问量[:：]\s*([0-9][\d.,]*\s*[KMB万亿kmb]?)/.exec(text)?.[1] ?? null;
  const drText = /DR[:：]\s*(\d{1,3})(?![\d.%])/.exec(text)?.[1] ?? null;
  const created = /域名创建[:：]\s*(\d{4}[/-]\d{1,2}[/-]\d{1,2})/.exec(text)?.[1] ?? null;
  return { visits, dr: drText === null ? null : Number(drText), created };
}
