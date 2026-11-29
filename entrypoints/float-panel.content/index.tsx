import { createRoot } from 'react-dom/client';
import { defineContentScript } from 'wxt/utils/define-content-script';
import PanelRoot from './PanelRoot';
import { applyAutoOpenPrefs } from '@lib/float-panel/auto-open';
import { registerPanelPingResponder } from '@lib/float-panel/messages';
// ?inline 取编译后的 CSS 字符串,注入 shadow root,实现样式与页面完全隔离。
import panelCss from './styles/global.css?inline';

/**
 * 全站注入的悬浮面板(content script + Shadow DOM)。
 * 折叠状态与面板/悬浮球位置都按标签页独立记忆(见 lib/float-panel/tab-state.ts):
 * 新标签页与普通网页默认折叠成悬浮球,不打扰用户;面板在这些页面上有实际效果时才自动展开。
 * 当前页面是 Google 搜索结果页或 Similarweb 关键词/SERP 快照报表时,自动切到对应页签并展开。
 * background 在补注入前后会用 ping 消息探测面板是否已挂载。
 */
export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  main() {
    if (document.getElementById('quickseo-float-panel')) return; // 防重复注入
    const host = document.createElement('div');
    host.id = 'quickseo-float-panel';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = panelCss;
    shadow.append(style);
    document.documentElement.append(host);
    // 先按当前页面设好页签、需要时自动展开,再挂载;面板第一次渲染就是目标状态,避免先折叠再弹开。
    applyAutoOpenPrefs(location.href)
      .catch((error: unknown) => console.warn('QuickSEO: 设置面板初始状态失败,保持默认折叠。', error))
      .finally(() => {
        createRoot(shadow).render(<PanelRoot />);
        registerPanelPingResponder();
      });
  },
});
