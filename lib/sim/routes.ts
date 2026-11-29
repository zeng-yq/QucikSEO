/**
 * Similarweb 报表路由的识别与构造(纯函数)。
 * 实测的地址形态(sim.3ue.co):
 *  - 关键词报表  #/organicsearch/pageAnalysis/website-keyword-v2/{国家}/999/{周期}?key={域名}
 *  - SERP 报表   #/digitalsuite/acquisition/keyword/organic/search/999/{周期}/keywordAnalysis_2?keyword={关键词}
 *  - 反向链接    #/digitalsuite/acquisition/backlinks/{table|domains|overview}/999/?key={域名}
 * 路径里的 999 是 Similarweb 的网站占位符,真正的网站由 key 参数指定;从左侧导航进入的报表不带 key。
 */

import { normalizeDomain } from './whois-rules';

export const SIM_ORIGIN = 'https://sim.3ue.co';

/** 空白的 28 天关键词报表:不带域名,打开后在报表顶栏填写网站。 */
export const KEYWORD_REPORT_URL = `${SIM_ORIGIN}/#/organicsearch/pageAnalysis/website-keyword-v2/united-states/999/28d`;

/** 空白的 SERP 快照报表:不带关键词,打开后在报表里填写。 */
export const SERP_REPORT_URL = `${SIM_ORIGIN}/#/digitalsuite/acquisition/keyword/organic/search/999/28d/keywordAnalysis_2`;

export type SimTool = 'keywords' | 'whois' | 'backlinks';

export type SimRoute =
  | { kind: 'off-site' }
  | { kind: 'other' }
  | { kind: 'keywords'; duration: string | null; domain: string | null }
  | { kind: 'serp'; keyword: string | null }
  | { kind: 'backlinks'; view: 'table' | 'domains' | 'overview'; domain: string | null };

const KEYWORDS_ROUTE = /^#\/organicsearch\/pageAnalysis\/website-keyword-v2\/[^/?]+\/[^/?]+\/([^/?]+)(?:\?|$)/i;
const SERP_ROUTE = /^#\/digitalsuite\/acquisition\/keyword\/organic\/search\/[^/?]+\/[^/?]+\/keywordAnalysis_2(?:\?|$)/i;
const BACKLINKS_ROUTE = /^#\/digitalsuite\/acquisition\/backlinks\/(table|domains|overview)\//i;

const DURATION_LABELS: Record<string, string> = {
  '28d': '28 天',
  '1m': '1 个月',
  '3m': '3 个月',
  '6m': '6 个月',
  '12m': '12 个月',
  '24m': '24 个月',
};

/** 报表周期代码转中文;不认识的代码原样返回。 */
export function formatDuration(duration: string): string {
  return DURATION_LABELS[duration.toLowerCase()] ?? duration;
}

/** 从完整地址识别当前是哪一种报表。地址无法解析或不在 sim.3ue.co 都算 off-site。 */
export function parseSimRoute(href: string): SimRoute {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { kind: 'off-site' };
  }
  if (url.origin !== SIM_ORIGIN) return { kind: 'off-site' };
  const hash = url.hash;
  const query = new URLSearchParams(hash.split('?')[1] ?? '');
  const domain = normalizeDomain(query.get('key'));
  const keywords = KEYWORDS_ROUTE.exec(hash);
  if (keywords) return { kind: 'keywords', duration: keywords[1].toLowerCase(), domain };
  if (SERP_ROUTE.test(hash)) return { kind: 'serp', keyword: query.get('keyword') };
  const backlinks = BACKLINKS_ROUTE.exec(hash);
  if (backlinks) {
    const view = backlinks[1].toLowerCase();
    return { kind: 'backlinks', view: view === 'domains' || view === 'overview' ? view : 'table', domain };
  }
  return { kind: 'other' };
}

/** 当前路由下可以直接打开的工具,按优先级排列。 */
export function availableTools(route: SimRoute): SimTool[] {
  switch (route.kind) {
    case 'keywords':
      return route.duration === '28d' ? ['keywords'] : [];
    case 'serp':
      return ['whois'];
    case 'backlinks':
      return route.view === 'table' && route.domain ? ['backlinks'] : [];
    default:
      return [];
  }
}
