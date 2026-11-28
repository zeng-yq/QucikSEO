/**
 * Background service worker。
 *
 * 职责：
 *  - 点击工具栏图标打开 sidepanel（MV3 sidePanel API）。
 *  - Google 搜索地理位置伪装：启动/安装时按 storage 重建 sessionRules；
 *    UI 切换（写 'kw-tools:geo'）→ storage.onChanged → 实时增删规则 + 清 UULE。
 *    默认 storage 为空 → getGeoPref 返回 'US' → 即默认开启美国。
 *    设计：docs/superpowers/specs/2026-07-04-google-search-geo-design.md
 */

import { getGeoPref, applyGeo, resolveGeo, GEO_STORAGE_KEY, DEFAULT_GEO_CODE, type GeoCode } from '../lib/quicksearch/geo';

export default defineBackground(() => {
  // 点击工具栏图标打开 sidepanel（MV3 sidePanel API）。失败静默：旧 Chrome 无此 API。
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

  chrome.runtime.onStartup.addListener(initGeo);
  chrome.runtime.onInstalled.addListener(initGeo);
  async function initGeo(): Promise<void> {
    const { code } = await getGeoPref();
    await applyGeo(resolveGeo(code));
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[GEO_STORAGE_KEY]) return;
    const code = (changes[GEO_STORAGE_KEY].newValue as { code?: GeoCode } | undefined)?.code ?? DEFAULT_GEO_CODE;
    void applyGeo(resolveGeo(code));
  });
});
