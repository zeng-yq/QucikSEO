/**
 * Background service worker。
 *
 * 职责：
 *  - 点击工具栏图标 → 翻转当前标签页的面板折叠状态(各标签页独立记忆)。
 *    当前页没有面板时先补注入;页面不允许注入(chrome://、Web Store、新标签页等)时打开独立窗口承载面板。
 *    处理逻辑见 lib/float-panel/toolbar.ts;每标签页的折叠与位置状态见 lib/float-panel/tab-state.ts。
 *  - 扩展安装/更新/重新加载后,给已打开的标签页补注入悬浮面板。
 *  - Similarweb 工具箱：RDAP 域名注册日期查询 + 外链 Excel 导出（本地组件）。
 *  - Google 搜索地理位置伪装：启动/安装时按 storage 重建 sessionRules；
 *    UI 切换（写 'kw-tools:geo'）→ storage.onChanged → 实时增删规则 + 清 UULE。
 *    默认 storage 为空 → getGeoPref 返回 'US' → 即默认开启美国。
 *    设计：docs/superpowers/specs/2026-07-04-google-search-geo-design.md
 */

import { getGeoPref, applyGeo, resolveGeo, GEO_STORAGE_KEY, DEFAULT_GEO_CODE, type GeoCode } from '../lib/quicksearch/geo';
import { handleToolbarClick, injectPanelIntoOpenTabs } from '../lib/float-panel/toolbar';
import { registerTabPanelStateKeeper } from '../lib/float-panel/tab-state';
import { registerWhoisLookup } from '../lib/sim/rdap';
import { registerBacklinksExport } from '../lib/sim/backlinks-export';
import { registerBackgroundTabOpener } from '../lib/open-tab';

export default defineBackground(() => {
  chrome.action.onClicked.addListener((tab) => {
    if (tab.id == null) return;
    void handleToolbarClick(tab.id);
  });

  chrome.runtime.onInstalled.addListener(() => {
    void injectPanelIntoOpenTabs();
  });

  registerWhoisLookup();
  registerBacklinksExport();
  registerBackgroundTabOpener();
  registerTabPanelStateKeeper();

  /** applyGeo 失败(规则更新/cookie 清理被拒)时的统一日志出口,避免 unhandled rejection 让伪装静默失效。 */
  function reportGeoError(context: string): (error: unknown) => void {
    return (error: unknown) => console.warn(`QuickSEO: ${context}`, error);
  }

  chrome.runtime.onStartup.addListener(() => {
    void initGeo().catch(reportGeoError('初始化 Google 地理位置伪装失败。'));
  });
  chrome.runtime.onInstalled.addListener(() => {
    void initGeo().catch(reportGeoError('初始化 Google 地理位置伪装失败。'));
  });
  async function initGeo(): Promise<void> {
    const { code } = await getGeoPref();
    await applyGeo(resolveGeo(code));
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[GEO_STORAGE_KEY]) return;
    const code = (changes[GEO_STORAGE_KEY].newValue as { code?: GeoCode } | undefined)?.code ?? DEFAULT_GEO_CODE;
    void applyGeo(resolveGeo(code)).catch(reportGeoError('更新 Google 地理位置伪装失败。'));
  });
});
