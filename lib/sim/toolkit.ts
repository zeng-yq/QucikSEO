/**
 * Similarweb 工具箱的外壳。
 *
 * 外壳、工具列表和"当前能不能用"的判断由 QuickSEO 悬浮面板(React)负责;本模块只在给定容器里
 * 创建自己的 shadow root,挂载 关键词/域名 WHOIS/外链站点 三个子面板(各自带标记与逻辑),并按
 * sim.3ue.co 的报表路由做联动。哪个子面板可见由外部通过 showTool 指定。
 */

import { copyTextViaShadow } from '../copy-text';
import { mountKeywordsPane } from './keywords-pane';
import { mountWhois } from './whois-pane';
import { mountBacklinks } from './backlinks-pane';
import { isSerpReport } from './whois-rules';
import type { SimTool } from './routes';

const PANES: Record<SimTool, string> = { keywords: 'keywords-pane', whois: 'whois-pane', backlinks: 'backlinks-pane' };

export interface SimToolkitOptions {
  /** 需要看到原表行时(定位/WHOIS 定位)折叠 QuickSEO 悬浮面板。 */
  onCollapse: () => void;
}

export interface SimToolkit {
  /** 显示某个工具的操作区;null 表示全部隐藏(此时只显示 React 侧的滑块开关)。 */
  showTool(tool: SimTool | null): void;
  /** 订阅报表路由变化(Similarweb 用 pushState 改地址时也会触发),返回取消订阅函数。 */
  onRouteChange(listener: (href: string) => void): () => void;
  destroy(): void;
}

export function createSimToolkit(container: HTMLElement, options: SimToolkitOptions): SimToolkit {
  const shadow = container.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      /* 沿用外层面板的设计变量:自定义属性可以穿过 shadow 边界继承 */
      :host { all: initial; position: relative; display: flex; flex-direction: column; color: var(--color-body);
        font: 13px/1.5 var(--font-sans, -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif); }
      * { box-sizing: border-box; }
      [hidden] { display: none !important; }
      button, input { font: inherit; }
      button { cursor: pointer; color: var(--color-ink); background: var(--color-surface-card);
        border: 1px solid var(--color-hairline); border-radius: 0; padding: 5px 9px;
        transition: background-color .15s ease, border-color .15s ease, color .15s ease, transform .1s ease; }
      button:not(:disabled):hover { background: var(--color-surface-cream-strong); border-color: var(--color-border-strong); }
      button:focus-visible, input:focus-visible, a:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
      button:disabled { cursor: not-allowed; opacity: .5; }
      .pane { flex: 1 1 auto; min-height: 0; overflow: auto; }
      .controls { padding: 10px 14px 0; }
      .actions { display: grid; grid-template-columns: repeat(3, 1fr) 34px; gap: 7px; margin-top: 10px; }
      .actions > button { min-height: 34px; padding: 5px 6px; }
      /* 每个工具的第一个按钮是主操作:墨底纸字 */
      .actions > button:first-child { background: var(--color-primary); border-color: var(--color-primary); color: var(--color-on-primary); font-weight: 600; }
      .actions > button:first-child:not(:disabled):hover { background: var(--color-primary-active); border-color: var(--color-primary-active); }
      .actions > button:first-child:not(:disabled):active { transform: scale(0.98); }
      /* 行尾的设置齿轮:点开工具设置弹窗 */
      .settings-toggle { display: grid; place-items: center; padding: 0; color: var(--color-muted); }
      .settings-toggle[aria-expanded="true"] { color: var(--color-accent); border-color: var(--color-accent); }
      /* SERP 档按钮行用 flex:查询/停止互换占位,隐藏的按钮不留空位,齿轮始终靠右 */
      .actions--whois { display: flex; gap: 7px; }
      .actions--whois > button { flex: 1 1 0; min-height: 34px; padding: 5px 6px; }
      .actions--whois > button:first-child { flex-grow: 1.4; }
      .actions--whois > .settings-toggle { flex: 0 0 34px; margin-left: auto; }
      label { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      /* 工具设置弹窗:盖住操作区,点暗色背景或 × 关闭 */
      .settings-backdrop { position: absolute; inset: 0; z-index: 20; display: grid; place-items: center;
        padding: 16px; background: var(--overlay); }
      .settings-modal { width: min(320px, 100%); background: var(--color-surface-card); border: 1px solid var(--color-hairline);
        border-radius: 0; box-shadow: 0 18px 40px -24px rgba(17, 17, 17, 0.25); padding: 12px 14px 10px; }
      .settings-modal__head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;
        font-weight: 600; color: var(--color-ink); }
      .settings-modal__head button { border: none; background: transparent; font-size: 15px; line-height: 1;
        padding: 2px 6px; color: var(--color-muted); }
      .settings-modal__note { margin: 10px 0 0; font-size: 11px; color: var(--color-muted-soft); }
      .settings { display: grid; grid-template-columns: 1fr 1.25fr 1fr; gap: 8px; }
      .settings label { flex-direction: column; align-items: stretch; gap: 3px; font-size: 12px; color: var(--color-muted); }
      .settings input { width: 100%; }
      .settings-row { display: flex; align-items: flex-end; gap: 10px; }
      .settings-row label { flex-direction: column; align-items: stretch; gap: 3px; font-size: 12px; color: var(--color-muted); flex: 0 0 auto; }
      .settings-row .presets { margin: 0 0 3px; }
      input { width: 61px; border: 1px solid var(--color-input); border-radius: 0; padding: 4px 6px;
        color: var(--color-ink); background: var(--color-surface-card); }
      input:focus-visible { border-color: var(--color-accent); }
      #backlinks-status { white-space: pre-line; }
      .status { margin: 8px 0 10px; color: var(--color-muted); overflow-wrap: anywhere; }
      .results { overflow: auto; border-top: 1px solid var(--color-hairline-soft); }
      table { border-collapse: collapse; table-layout: fixed; width: 100%; font-variant-numeric: tabular-nums; }
      th, td { padding: 7px 5px; text-align: right; overflow-wrap: anywhere; }
      th { position: sticky; top: 0; background: var(--color-surface-soft); font-weight: 600; color: var(--color-ink); }
      th:first-child, td:first-child { width: 39%; text-align: left; padding-left: 14px; }
      th:last-child, td:last-child { padding-right: 12px; }
      td { border-bottom: 1px solid var(--color-hairline-soft); }
      /* 关键词与域名链接用铁锈红点缀 */
      .keyword, .domain-link, .copy-one { background: transparent; border: 0; border-radius: 0;
        color: var(--color-accent); text-align: left; padding: 0; overflow-wrap: anywhere; }
      .keyword:not(:disabled):hover, .domain-link:not(:disabled):hover { background: transparent; text-decoration: underline;
        text-underline-offset: 0.2em; }
      .page, .serp-link { color: var(--color-muted); font-size: 11px; }
      .serp-link { margin-left: 6px; color: var(--color-accent); cursor: pointer; }
      .presets { display: flex; gap: 5px; margin: 9px 0; }
      .presets button { padding: 3px 8px; color: var(--color-body-strong); }
      /* 进度条:细条只做视觉,数字放条外,和按钮行留一档间距 */
      #whois-progress { display: flex; align-items: center; gap: 8px; margin: 10px 0 8px; }
      #whois-progress progress { flex: 1; width: auto; height: 8px; }
      progress { display: block; appearance: none; border: 0; overflow: hidden;
        border-radius: 0; background: var(--color-surface-soft); }
      progress::-webkit-progress-bar { background: var(--color-surface-soft); }
      progress::-webkit-progress-value { background: var(--color-accent); }
      #whois-progress-text { font-size: 11px; color: var(--color-muted); white-space: nowrap;
        font-variant-numeric: tabular-nums; }
      #whois-results { list-style: none; padding: 0 14px; margin: 0 0 12px; }
      #whois-results li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto;
        gap: 9px; align-items: center; background: var(--color-surface-soft); border-radius: 0;
        padding: 6px 8px; margin-bottom: 5px; }
      /* 行尾的新标签页跳转:平时弱化,悬停提亮成铁锈红 */
      .open-one { display: grid; place-items: center; padding: 3px 5px; color: var(--color-muted); cursor: pointer; }
      .open-one:hover { color: var(--color-accent); }
      .open-one svg { display: block; }
      time { font-variant-numeric: tabular-nums; padding: 3px 6px; border-radius: 0;
        color: var(--color-accent); background: var(--color-surface-cream-strong); font-weight: 600; }
      .copy-one { color: var(--color-muted); padding: 3px 5px; }
    </style>`;

  const copyText = (text: string) => copyTextViaShadow(shadow, text);
  const keywords = mountKeywordsPane(shadow, { onCollapse: options.onCollapse });
  const whois = mountWhois(shadow, copyText, cell => {
    options.onCollapse();
    cell.scrollIntoView({ block: 'center', inline: 'nearest' });
  });
  const backlinks = mountBacklinks(shadow, copyText);
  const routeListeners = new Set<(href: string) => void>();

  function showTool(tool: SimTool | null) {
    for (const name of Object.keys(PANES) as SimTool[]) {
      shadow.getElementById(PANES[name])!.hidden = name !== tool;
    }
  }

  function onRouteChange(listener: (href: string) => void): () => void {
    routeListeners.add(listener);
    return () => {
      routeListeners.delete(listener);
    };
  }

  // null 表示尚未初始化:首次 syncRoute 必须执行,即使当前 hash 为空字符串(如站点首页)。
  let reportHash: string | null = null;

  function syncRoute() {
    if (reportHash === location.hash) return;
    reportHash = location.hash;
    keywords.onRoute(reportHash);
    whois.reset();
    backlinks.onRoute(reportHash);
    // SERP 报表后台查询注册日期
    if (isSerpReport(reportHash)) whois.refresh();
    for (const listener of routeListeners) listener(location.href);
  }

  if (location.hostname === 'sim.3ue.co') {
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    // Some Similarweb in-app links change the hash through history.pushState.
    const routeObserver = new MutationObserver(() => {
      syncRoute();
      whois.refresh();
    });
    routeObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
    syncRoute();
    return {
      showTool,
      onRouteChange,
      destroy() {
        routeObserver.disconnect();
        routeListeners.clear();
        window.removeEventListener('hashchange', syncRoute);
        window.removeEventListener('popstate', syncRoute);
        keywords.destroy();
        whois.reset();
        backlinks.destroy();
      },
    };
  }

  // 非 sim.3ue.co 站点:不挂路由监听,没有可用的工具;由 React 侧提示需要在 sim.3ue.co 使用。
  showTool(null);
  return {
    showTool,
    onRouteChange,
    destroy() {
      routeListeners.clear();
      keywords.destroy();
      whois.reset();
      backlinks.destroy();
    },
  };
}
