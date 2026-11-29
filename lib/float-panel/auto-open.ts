/**
 * 页面联动自动展开:当前标签页是插件支持的三个页面之一
 * (Google 搜索结果页、Similarweb 关键词报表、Similarweb SERP 快照)时,
 * 面板自动展开并切到对应页签;其余页面不写任何偏好,保持用户原有的展开/折叠状态。
 */

import { isGoogleSearchPage } from '../google/rules';
import { parseSimRoute } from '../sim/routes';
import { loadPanelPrefs, savePanelPrefs, type PanelTab } from './prefs';

/** 该地址命中的顶层页签;不是三个支持页面之一时返回 null。 */
export function detectAutoOpenTab(href: string): PanelTab | null {
  if (isGoogleSearchPage(href)) return 'google';
  const route = parseSimRoute(href);
  return route.kind === 'keywords' || route.kind === 'serp' ? 'sim' : null;
}

/** 内容脚本挂载前调用:命中支持页面时把偏好改成「展开 + 对应页签」。先读后写,避免覆盖面板/悬浮球位置。 */
export async function applyAutoOpenPrefs(href: string): Promise<void> {
  const tab = detectAutoOpenTab(href);
  if (!tab) return;
  const prefs = await loadPanelPrefs();
  if (prefs.tab === tab && !prefs.collapsed) return;
  await savePanelPrefs({ tab, collapsed: false });
}
