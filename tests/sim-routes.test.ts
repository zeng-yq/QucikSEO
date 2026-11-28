import { describe, it, expect } from 'vitest';
import { availableTools, formatDuration, parseSimRoute, SIM_ORIGIN } from '../lib/sim/routes';

// 以下地址取自 sim.3ue.co 的真实报表。
const KEYWORD_REPORT_28D = `${SIM_ORIGIN}/#/organicsearch/pageAnalysis/website-keyword-v2/*/999/28d?key=ahrefs.com&pageFilter=%5B%7B%22url%22%3A%22ahrefs.com%22%2C%22searchType%22%3A%22domain%22%7D%5D&webSource=Total&selectedPageTab=Total&comparedDuration=`;
const KEYWORD_REPORT_12M = `${SIM_ORIGIN}/#/organicsearch/pageAnalysis/website-keyword-v2/united-states/999/12m?key=ahrefs.com`;
const SERP_REPORT = `${SIM_ORIGIN}/#/digitalsuite/acquisition/keyword/organic/search/999/28d/keywordAnalysis_2?keyword=ahrefs&mtd=false&webSource=Total&selectedPageTab=Total`;
const BACKLINKS_TABLE = `${SIM_ORIGIN}/#/digitalsuite/acquisition/backlinks/table/999/?duration=365d&key=ahrefs.com&sort=DomainScore`;

describe('parseSimRoute', () => {
  it('不在 sim.3ue.co,或地址无法解析 → off-site', () => {
    expect(parseSimRoute('https://example.com/#/organicsearch/pageAnalysis/website-keyword-v2/a/b/28d')).toEqual({ kind: 'off-site' });
    expect(parseSimRoute('about:blank')).toEqual({ kind: 'off-site' });
    expect(parseSimRoute('not a url')).toEqual({ kind: 'off-site' });
  });

  it('关键词报表:识别周期和 key 里的域名;入口地址没有 key 也能识别', () => {
    expect(parseSimRoute(KEYWORD_REPORT_28D)).toEqual({ kind: 'keywords', duration: '28d', domain: 'ahrefs.com' });
    expect(parseSimRoute(KEYWORD_REPORT_12M)).toEqual({ kind: 'keywords', duration: '12m', domain: 'ahrefs.com' });
    // 手动打开的入口地址没有 key 也能识别
    expect(parseSimRoute(`${SIM_ORIGIN}/#/organicsearch/pageAnalysis/website-keyword-v2/*/999/28d`))
      .toEqual({ kind: 'keywords', duration: '28d', domain: null });
  });

  it('SERP 报表:识别关键词', () => {
    expect(parseSimRoute(SERP_REPORT)).toEqual({ kind: 'serp', keyword: 'ahrefs' });
  });

  it('反向链接报表:识别视图;入口地址没有 key', () => {
    expect(parseSimRoute(BACKLINKS_TABLE)).toEqual({ kind: 'backlinks', view: 'table', domain: 'ahrefs.com' });
    expect(parseSimRoute(`${SIM_ORIGIN}/#/digitalsuite/acquisition/backlinks/table/999/?sort=DomainScore`))
      .toEqual({ kind: 'backlinks', view: 'table', domain: null });
    expect(parseSimRoute(`${SIM_ORIGIN}/#/digitalsuite/acquisition/backlinks/overview/999/?duration=365d`))
      .toEqual({ kind: 'backlinks', view: 'overview', domain: null });
    expect(parseSimRoute(`${SIM_ORIGIN}/#/digitalsuite/acquisition/backlinks/domains/999/?sort=BacklinksCount`))
      .toEqual({ kind: 'backlinks', view: 'domains', domain: null });
  });

  it('站内其它页面 → other', () => {
    expect(parseSimRoute(`${SIM_ORIGIN}/#/activation/home`)).toEqual({ kind: 'other' });
  });
});

describe('availableTools', () => {
  it('只有 28 天的关键词报表才能直接提取', () => {
    expect(availableTools(parseSimRoute(KEYWORD_REPORT_28D))).toEqual(['keywords']);
    expect(availableTools(parseSimRoute(KEYWORD_REPORT_12M))).toEqual([]);
  });
  it('SERP 报表 → 新站 WHOIS', () => {
    expect(availableTools(parseSimRoute(SERP_REPORT))).toEqual(['whois']);
  });
  it('带 key 的反向链接明细 → 外链检查;不带 key 或非明细视图 → 不可用', () => {
    expect(availableTools(parseSimRoute(BACKLINKS_TABLE))).toEqual(['backlinks']);
    expect(availableTools(parseSimRoute(`${SIM_ORIGIN}/#/digitalsuite/acquisition/backlinks/table/999/?sort=DomainScore`))).toEqual([]);
    expect(availableTools(parseSimRoute(`${SIM_ORIGIN}/#/digitalsuite/acquisition/backlinks/overview/999/`))).toEqual([]);
  });
});

describe('formatDuration', () => {
  it('周期代码转中文,未知代码原样返回', () => {
    expect(formatDuration('12m')).toBe('12 个月');
    expect(formatDuration('28D')).toBe('28 天');
    expect(formatDuration('2026.10-2026.10')).toBe('2026.10-2026.10');
  });
});
