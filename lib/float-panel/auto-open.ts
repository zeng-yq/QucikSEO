/**
 * 页面联动:当前标签页是插件支持的三个页面之一
 * (Google 搜索结果页、Similarweb 关键词报表、Similarweb SERP 快照)时,
 * 把本标签页的面板页签切到对应档,并自动展开面板(这些页面上插件有实际效果)。
 * 其它页面一律不动:新标签页与普通网页保持默认折叠,不打扰用户。
 * 折叠与位置按标签页独立记忆(tab-state.ts);用户显式折叠过的标签页
 * 导航到支持页面时保持折叠,不反复弹开。页签是每个标签页各自的内存状态。
 */

import { isGoogleSearchPage } from '../google/rules';
import { parseSimRoute } from '../sim/routes';
import { setPanelTab, type PanelTab } from './tab-selection';
import { loadTabPanelState, saveTabPanelState } from './tab-state';

/** 该地址命中的面板页签;不是三个支持页面之一时返回 null。 */
export function detectAutoOpenTab(href: string): PanelTab | null {
  if (isGoogleSearchPage(href)) return 'google';
  const route = parseSimRoute(href);
  return route.kind === 'keywords' || route.kind === 'serp' ? 'sim' : null;
}

/** 内容脚本挂载前调用:命中支持页面时,本标签页页签切到对应档并自动展开。 */
export async function applyAutoOpenPrefs(href: string): Promise<void> {
  const tab = detectAutoOpenTab(href);
  if (!tab) return;
  setPanelTab(tab);
  // 只在折叠状态从未被显式设置过时自动展开;用户折叠过(无论在哪个页面)就不再打扰
  const { collapsedExplicit } = await loadTabPanelState();
  if (!collapsedExplicit) await saveTabPanelState({ collapsed: false });
}
