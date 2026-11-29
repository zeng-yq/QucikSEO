/**
 * 页面联动自动展开:当前标签页是插件支持的三个页面之一
 * (Google 搜索结果页、Similarweb 关键词报表、Similarweb SERP 快照)时,
 * 把本标签页的面板页签切到对应档并确保面板展开;其余页面不写任何偏好,
 * 保持用户原有的展开/折叠状态。页签是每个标签页各自的内存状态,不会影响其它标签页。
 */

import { isGoogleSearchPage } from '../google/rules';
import { parseSimRoute } from '../sim/routes';
import { loadPanelPrefs, savePanelPrefs } from './prefs';
import { setPanelTab, type PanelTab } from './tab-selection';

/** 该地址命中的面板页签;不是三个支持页面之一时返回 null。 */
export function detectAutoOpenTab(href: string): PanelTab | null {
  if (isGoogleSearchPage(href)) return 'google';
  const route = parseSimRoute(href);
  return route.kind === 'keywords' || route.kind === 'serp' ? 'sim' : null;
}

/** 内容脚本挂载前调用:命中支持页面时,本标签页页签切到对应档,并确保面板展开(位置不动)。 */
export async function applyAutoOpenPrefs(href: string): Promise<void> {
  const tab = detectAutoOpenTab(href);
  if (!tab) return;
  setPanelTab(tab);
  const prefs = await loadPanelPrefs();
  if (!prefs.collapsed) return;
  await savePanelPrefs({ collapsed: false });
}
