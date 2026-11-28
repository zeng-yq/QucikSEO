/**
 * 三个 Similarweb 工具在当前页面下的状态(纯函数)。
 * 每个工具都是一个按钮:当前页面能用就打开工具,不能用就打开需要的报表;
 * 报表里缺网站或关键词时,由用户在报表顶栏自己填写。
 */

import { availableTools, formatDuration, type SimRoute, type SimTool } from './routes';

export type ToolAction =
  | 'open-tool'
  | 'switch-duration'
  | 'open-keyword-report'
  | 'open-serp-report'
  | 'open-backlinks-report';

/** ready:可以直接用;todo:点按钮去需要的报表。 */
export type ToolTone = 'ready' | 'todo';

export interface ToolView {
  badge: string;
  tone: ToolTone;
  /** 说明现在的处境;显示在按钮的悬浮提示里,需要用户先操作时也显示在提示行里。 */
  status: string;
  /** 按钮上的文字:能用时是动作,不能用时是「打开 XX 报表」。 */
  actionLabel: string;
  /** null 表示要等用户在报表里补齐网站信息,按钮置灰。 */
  action: ToolAction | null;
}

export const TOOL_TITLES: Record<SimTool, string> = {
  keywords: '新词提取',
  whois: '新站 WHOIS',
  backlinks: '外链检查',
};

function describeKeywords(route: SimRoute): ToolView {
  if (availableTools(route).includes('keywords')) {
    return { badge: '可用', tone: 'ready', status: '正在 28 天关键词报表，可直接提取新词。', actionLabel: '提取新词', action: 'open-tool' };
  }
  if (route.kind === 'keywords') {
    return {
      badge: '需切换视图',
      tone: 'todo',
      status: `当前报表是「${formatDuration(route.duration ?? '')}」视图，需要「最后 28 天数」。`,
      actionLabel: '切换 28 天视图',
      action: 'switch-duration',
    };
  }
  return { badge: '需打开报表', tone: 'todo', status: '打开 28 天关键词报表，网站域名在报表里填写。', actionLabel: '打开关键字页面', action: 'open-keyword-report' };
}

function describeWhois(route: SimRoute): ToolView {
  if (route.kind === 'serp') {
    return { badge: '可用', tone: 'ready', status: '正在 SERP 报表，可直接查看各网站的注册日期。', actionLabel: '查看新站', action: 'open-tool' };
  }
  return { badge: '需打开报表', tone: 'todo', status: '打开关键词的 SERP 报表，关键词在报表里填写。', actionLabel: '打开 SERP 快照', action: 'open-serp-report' };
}

function describeBacklinks(route: SimRoute): ToolView {
  if (route.kind === 'backlinks' && route.view === 'table') {
    if (route.domain) {
      return { badge: '可用', tone: 'ready', status: '正在反向链接明细报表，可导出并检查外链。', actionLabel: '检查外链', action: 'open-tool' };
    }
    return { badge: '待选网站', tone: 'todo', status: '在报表顶栏填写网站域名后即可检查。', actionLabel: '检查外链', action: null };
  }
  return { badge: '需打开报表', tone: 'todo', status: '打开反向链接明细报表，网站域名在报表里填写。', actionLabel: '打开外链报表', action: 'open-backlinks-report' };
}

/** 当前路由下三个工具各自的按钮状态。 */
export function describeTools(route: SimRoute): Record<SimTool, ToolView> {
  return {
    keywords: describeKeywords(route),
    whois: describeWhois(route),
    backlinks: describeBacklinks(route),
  };
}
