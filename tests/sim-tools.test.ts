import { describe, it, expect } from 'vitest';
import { parseSimRoute, SIM_ORIGIN, type SimRoute } from '../lib/sim/routes';
import { describeTools, TOOL_TITLES } from '../lib/sim/tools';

const OFF_SITE: SimRoute = { kind: 'off-site' };
const HOME: SimRoute = { kind: 'other' };
const KEYWORDS_28D = parseSimRoute(`${SIM_ORIGIN}/#/organicsearch/pageAnalysis/website-keyword-v2/*/999/28d?key=ahrefs.com`);
const KEYWORDS_12M = parseSimRoute(`${SIM_ORIGIN}/#/organicsearch/pageAnalysis/website-keyword-v2/united-states/999/12m?key=ahrefs.com`);
const SERP = parseSimRoute(`${SIM_ORIGIN}/#/digitalsuite/acquisition/keyword/organic/search/999/28d/keywordAnalysis_2?mtd=false&webSource=Total&selectedPageTab=Total`);
const BACKLINKS_WITH_KEY = parseSimRoute(`${SIM_ORIGIN}/#/digitalsuite/acquisition/backlinks/table/999/?sort=DomainScore&key=ahrefs.com`);
const BACKLINKS_NO_KEY = parseSimRoute(`${SIM_ORIGIN}/#/digitalsuite/acquisition/backlinks/table/999/?sort=DomainScore`);

describe('新词提取', () => {
  it('在 28 天关键词报表上 → 可用,直接提取', () => {
    expect(describeTools(KEYWORDS_28D).keywords).toEqual({
      badge: '可用', tone: 'ready', status: '正在 28 天关键词报表，可直接提取新词。', actionLabel: '提取新词', action: 'open-tool',
    });
  });

  it('在 12 个月视图上 → 说明原因,一键切换到 28 天', () => {
    const view = describeTools(KEYWORDS_12M).keywords;
    expect(view.tone).toBe('todo');
    expect(view.action).toBe('switch-duration');
    expect(view.actionLabel).toBe('切换 28 天视图');
    expect(view.status).toContain('12 个月');
    expect(view.status).toContain('最后 28 天数');
  });

  it('其它页面 → 打开关键字页面入口,域名在报表里填写', () => {
    for (const route of [OFF_SITE, HOME, SERP]) {
      expect(describeTools(route).keywords).toEqual({
        badge: '需打开报表', tone: 'todo', status: '打开 28 天关键词报表，网站域名在报表里填写。',
        actionLabel: '打开关键字页面', action: 'open-keyword-report',
      });
    }
  });
});

describe('新站 WHOIS', () => {
  it('在 SERP 报表上 → 可用', () => {
    expect(describeTools(SERP).whois).toEqual({
      badge: '可用', tone: 'ready', status: '正在 SERP 报表，可直接查看各网站的注册日期。', actionLabel: '查看新站', action: 'open-tool',
    });
  });

  it('其它页面 → 打开 SERP 快照入口,关键词在报表里填写', () => {
    for (const route of [OFF_SITE, HOME, KEYWORDS_28D]) {
      expect(describeTools(route).whois).toEqual({
        badge: '需打开报表', tone: 'todo', status: '打开关键词的 SERP 报表，关键词在报表里填写。',
        actionLabel: '打开 SERP 快照', action: 'open-serp-report',
      });
    }
  });
});

describe('外链检查', () => {
  it('在带 key 的反向链接明细上 → 可用', () => {
    expect(describeTools(BACKLINKS_WITH_KEY).backlinks).toEqual({
      badge: '可用', tone: 'ready', status: '正在反向链接明细报表，可导出并检查外链。', actionLabel: '检查外链', action: 'open-tool',
    });
  });

  it('入口明细没有 key → 置灰,等用户在报表顶栏填写网站', () => {
    expect(describeTools(BACKLINKS_NO_KEY).backlinks).toEqual({
      badge: '待选网站', tone: 'todo', status: '在报表顶栏填写网站域名后即可检查。', actionLabel: '检查外链', action: null,
    });
  });

  it('其它页面 → 打开反向链接明细入口', () => {
    for (const route of [OFF_SITE, HOME, KEYWORDS_28D, SERP]) {
      expect(describeTools(route).backlinks).toEqual({
        badge: '需打开报表', tone: 'todo', status: '打开反向链接明细报表，网站域名在报表里填写。',
        actionLabel: '打开外链报表', action: 'open-backlinks-report',
      });
    }
  });
});

describe('文案', () => {
  it('每个工具都有名称,按钮文字和状态说明非空', () => {
    const views = describeTools(HOME);
    for (const tool of ['keywords', 'whois', 'backlinks'] as const) {
      expect(views[tool].actionLabel).not.toBe('');
      expect(views[tool].status.length).toBeGreaterThan(4);
      expect(TOOL_TITLES[tool]).not.toBe('');
    }
  });
});
