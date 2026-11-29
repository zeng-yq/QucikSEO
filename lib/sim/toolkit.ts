/**
 * Similarweb 工具箱的操作区(移植自 similarweb-toolkit/panel.js 中工具部分)。
 *
 * 外壳、工具列表和"当前能不能用"的判断由 QuickSEO 悬浮面板(React)负责;本模块只在给定容器里
 * 创建自己的 shadow root,渲染 关键词/域名 WHOIS/外链站点 三个工具的操作区,并按 sim.3ue.co
 * 的报表路由做重置与后台准备(关键词预读、注册日期查询)。哪个操作区可见由外部通过 showTool 指定。
 */

import { copyTextViaShadow } from '../copy-text';
import { matchKeyword, rankKeywords, isKeywordReport, type KeywordMatch } from './rules';
import { isSerpReport } from './whois-rules';
import { readReport, goToPage, keywordRows, preloadKeywordPages, type KeywordRow, type ReportState } from './report';
import { loadExtractionSettings, saveExtractionSettings } from './extraction-settings';
import { mountWhois } from './whois-pane';
import { mountBacklinks } from './backlinks-pane';
import type { SimTool } from './routes';

const matchAttribute = 'data-sim-new-keyword-match';
const selectedAttribute = 'data-sim-new-keyword-selected';
const DEFAULT_STATUS = '读取报表页,找出 28 天搜索量远超月均的新词。';
const PANES: Record<SimTool, string> = { keywords: 'keywords-pane', whois: 'whois-pane', backlinks: 'backlinks-pane' };

interface ScanOperation {
  type: 'scan' | 'locate';
  hash: string;
  stopped: boolean;
  interrupted: boolean;
}

interface Preparation {
  controller: AbortController;
  pages: KeywordRow[][] | null;
  requested: boolean;
  promise: Promise<void>;
}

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
    </style>
    <div class="pane" id="keywords-pane" hidden>
      <div class="controls">
        <div class="actions">
          <button type="button" id="extract">提取新词</button>
          <button type="button" id="cancel" hidden>停止</button>
          <button type="button" id="copy" disabled>复制关键词</button>
          <button type="button" id="clear" disabled>清除高亮</button>
          <button type="button" id="settings-toggle" class="settings-toggle" aria-label="提取设置" aria-expanded="false" title="提取设置">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
        </div>
        <p class="status" role="status" id="status"></p>
      </div>
      <div class="results" id="results" hidden>
        <table aria-label="新词候选">
          <thead><tr><th>关键词</th><th>28 天</th><th>月均</th><th>倍率</th><th>变化</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>
    </div>
    <div class="pane" id="whois-pane" hidden>
      <div class="controls">
        <div class="actions actions--whois">
          <button type="button" id="whois-query">WHOIS 显示新站</button>
          <button type="button" id="whois-stop" hidden>停止查询</button>
          <button type="button" id="whois-copy" disabled>复制域名</button>
          <button type="button" id="whois-settings-toggle" class="settings-toggle" aria-label="查找设置" aria-expanded="false" title="查找设置">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
        </div>
        <div id="whois-progress" hidden>
          <progress id="whois-meter" aria-label="域名注册日期查询进度"></progress>
          <span id="whois-progress-text"></span>
        </div>
        <p class="status" id="whois-status" role="status"></p>
      </div>
      <ul id="whois-results" aria-label="新注册域名"></ul>
    </div>
    <div class="pane" id="backlinks-pane" hidden>
      <div class="controls">
        <div class="actions">
          <button type="button" id="backlinks-run">下载并检查外链</button>
          <button type="button" id="backlinks-import">导入已下载的 Excel</button>
          <input type="file" id="backlinks-file" accept=".xlsx" hidden>
          <button type="button" id="backlinks-stop" hidden>停止</button>
          <button type="button" id="backlinks-copy" hidden>复制 CSV 路径</button>
          <button type="button" id="backlinks-copy-import" hidden>复制 JSON 路径</button>
        </div>
        <p class="status" id="backlinks-status" role="status"></p>
      </div>
    </div>
    <div class="settings-backdrop" id="settings-backdrop" hidden>
      <div class="settings-modal" role="dialog" aria-modal="true" aria-label="提取设置">
        <div class="settings-modal__head">
          <span>提取设置</span>
          <button type="button" id="settings-close" aria-label="关闭设置" title="关闭">×</button>
        </div>
        <div class="settings">
          <label for="threshold" title="28 天搜索量至少是月均的这个倍数，才算新词">暴涨倍数
            <input id="threshold" type="number" min="1" step="any" value="3">
          </label>
          <label for="minimum-recent" title="低于这个量的词直接跳过，留空表示不限">28 天搜索量不低于
            <input id="minimum-recent" type="number" min="0" step="1" placeholder="不限">
          </label>
          <label for="maximum-pages" title="只提取报表的前几页，留空提取全部">提取页数
            <input id="maximum-pages" type="number" min="1" step="1" placeholder="全部">
          </label>
        </div>
        <p class="settings-modal__note">设置保存在插件本地,对所有标签页生效。</p>
      </div>
    </div>
    <div class="settings-backdrop" id="whois-settings-backdrop" hidden>
      <div class="settings-modal" role="dialog" aria-modal="true" aria-label="新站查找设置">
        <div class="settings-modal__head">
          <span>新站查找设置</span>
          <button type="button" id="whois-settings-close" aria-label="关闭设置" title="关闭">×</button>
        </div>
        <div class="settings-row">
          <label for="whois-months" title="查找今天往前几个月内注册的域名">查找最近几个月
            <input id="whois-months" type="number" min="1" max="24" step="1" value="12">
          </label>
          <div class="presets" id="whois-presets">
            <button type="button" data-months="3">3 个月</button>
            <button type="button" data-months="8">8 个月</button>
            <button type="button" data-months="12">12 个月</button>
          </div>
        </div>
        <p class="settings-modal__note">设置保存在插件本地,对所有标签页生效。</p>
      </div>
    </div>`;

  const get = (id: string) => shadow.getElementById(id)!;
  const getButton = (id: string) => shadow.getElementById(id) as HTMLButtonElement;
  const settingsBackdrop = get('settings-backdrop');
  const whoisSettingsBackdrop = get('whois-settings-backdrop');
  const settingsToggle = getButton('settings-toggle');
  const whoisSettingsToggle = getButton('whois-settings-toggle');
  const settingsClose = getButton('settings-close');
  const whoisSettingsClose = getButton('whois-settings-close');
  const thresholdInput = get('threshold') as HTMLInputElement;
  const minimumRecentInput = get('minimum-recent') as HTMLInputElement;
  const maximumPagesInput = get('maximum-pages') as HTMLInputElement;
  const extract = getButton('extract');
  const extractionControls = [extract, thresholdInput, minimumRecentInput, maximumPagesInput];
  const cancel = getButton('cancel');
  const copy = getButton('copy');
  const clear = getButton('clear');
  const results = get('results');
  const status = get('status');
  const body = shadow.querySelector('tbody')!;
  const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

  function copyText(text: string): boolean {
    return copyTextViaShadow(shadow, text);
  }

  const whois = mountWhois(shadow, copyText, cell => {
    options.onCollapse();
    cell.scrollIntoView({ block: 'center', inline: 'nearest' });
  });
  const backlinks = mountBacklinks(shadow, copyText);
  const routeListeners = new Set<(href: string) => void>();

  function showTool(tool: SimTool | null) {
    for (const name of Object.keys(PANES) as SimTool[]) get(PANES[name]).hidden = name !== tool;
  }

  /** 展开或收起各自的设置弹窗;齿轮的 aria-expanded 跟随。 */
  function showSettingsModal(visible: boolean) {
    settingsBackdrop.hidden = !visible;
    settingsToggle.setAttribute('aria-expanded', String(visible));
  }

  function showWhoisSettingsModal(visible: boolean) {
    whoisSettingsBackdrop.hidden = !visible;
    whoisSettingsToggle.setAttribute('aria-expanded', String(visible));
  }

  // 设置保存在扩展本地:打开时读入,修改时落盘,所有标签页共用。
  // 预读要等这份设置读入后再启动,才能按「提取页数」预读。
  const settingsLoaded = loadExtractionSettings().then((settings) => {
    thresholdInput.value = String(settings.threshold);
    minimumRecentInput.value = settings.minimumRecent === null ? '' : String(settings.minimumRecent);
    maximumPagesInput.value = settings.maximumPages === null ? '' : String(settings.maximumPages);
  });

  function persistSettings() {
    saveExtractionSettings({
      threshold: thresholdInput.valueAsNumber,
      minimumRecent: minimumRecentInput.value === '' ? null : minimumRecentInput.valueAsNumber,
      maximumPages: maximumPagesInput.value === '' ? null : maximumPagesInput.valueAsNumber,
    }).catch((error: unknown) => console.warn('QuickSEO: 保存提取设置失败。', error));
  }
  for (const control of [thresholdInput, minimumRecentInput, maximumPagesInput]) {
    control.addEventListener('change', persistSettings);
  }

  /** 读取「提取页数」:留空或填了非法值都按全部页处理(预读用;提取入口另有严格的校验提示)。 */
  function readPageLimit(): number | null {
    const value = maximumPagesInput.valueAsNumber;
    return maximumPagesInput.validity.valid && Number.isSafeInteger(value) && value >= 1 ? value : null;
  }

  /** 报表的总页数是「提取页数」的上限;读到总数后写进输入框的 max。 */
  function setReportPageLimit(total: number): void {
    if (Number.isSafeInteger(total) && total > 0) maximumPagesInput.max = String(total);
  }

  function onRouteChange(listener: (href: string) => void): () => void {
    routeListeners.add(listener);
    return () => {
      routeListeners.delete(listener);
    };
  }

  // null 表示尚未初始化:首次 syncRoute 必须执行,即使当前 hash 为空字符串(如站点首页)。
  let reportHash: string | null = null;
  let matches: KeywordMatch[] = [];
  let operation: ScanOperation | null = null;
  let preparation: Preparation | null = null;

  function clearHighlights() {
    for (const row of document.querySelectorAll(`[${matchAttribute}], [${selectedAttribute}]`)) {
      row.removeAttribute(matchAttribute);
      row.removeAttribute(selectedAttribute);
    }
    clear.disabled = true;
  }

  function highlightRows(report: ReportState) {
    clearHighlights();
    const names = new Set(matches.filter(match => match.page === report.current).map(match => match.keyword));
    for (const { element, keyword } of report.rows) {
      if (names.has(keyword)) {
        element.setAttribute(matchAttribute, '');
        clear.disabled = false;
      }
    }
  }

  function setBusy(next: ScanOperation | null) {
    operation = next;
    // 扫描时「停止」顶替「提取新词」的位置,三个按钮始终并排
    extract.hidden = next?.type === 'scan';
    cancel.hidden = next?.type !== 'scan';
    cancel.disabled = false;
    for (const control of extractionControls) control.disabled = Boolean(next);
    copy.disabled = Boolean(next) || !matches.length;
    results.inert = Boolean(next);
  }

  function render(next: KeywordMatch[]) {
    matches = next;
    body.replaceChildren();
    for (const match of matches) {
      const tr = body.insertRow();
      const keyword = document.createElement('button');
      keyword.type = 'button';
      keyword.className = 'keyword';
      keyword.textContent = match.keyword;
      keyword.addEventListener('click', () => void locate(match));
      const page = document.createElement('span');
      page.className = 'page';
      page.textContent = `第 ${match.page} 页`;
      if (match.serpHref) {
        const destination = new URL(match.serpHref, location.href);
        if (destination.origin === location.origin && isSerpReport(destination.hash)) {
          const serp = document.createElement('a');
          serp.className = 'serp-link';
          serp.href = destination.href;
          serp.target = '_blank';
          serp.rel = 'noopener';
          serp.textContent = '看 SERP';
          serp.setAttribute('aria-label', `查看 ${match.keyword} 的 SERP 市场参与者`);
          page.append(serp);
        }
      }
      tr.insertCell().append(keyword, page);
      const shownMultiple = match.lowerBound ? Math.floor(match.multiple * 100) / 100 : match.multiple;
      const multiple = match.multiple === Infinity ? '月均为 0'
        : `${match.lowerBound ? '≥' : ''}${format.format(shownMultiple)}×`;
      for (const value of [match.recent, match.average, multiple, match.change || '—']) {
        tr.insertCell().textContent = value;
      }
    }
    results.hidden = !matches.length;
    copy.disabled = Boolean(operation) || !matches.length;
  }

  function checkContext(job: ScanOperation) {
    if (operation !== job || job.hash !== location.hash || job.interrupted) {
      throw new Error('报表已切换。');
    }
  }

  function requireReport(): ReportState {
    const report = readReport();
    if (!report || report.loading) throw new Error('请等关键词表加载完成再试。');
    if (report.missingColumns) throw new Error('请在报表中显示 KD、28 天流量和平均体量列。');
    return report;
  }

  function prepareKeywords() {
    const job: Preparation = { controller: new AbortController(), pages: null, requested: false, promise: Promise.resolve() };
    preparation = job;
    status.textContent = '正在后台准备关键词…';
    job.promise = settingsLoaded.then(() => {
      if (preparation !== job) return;
      return preloadKeywordPages(location.href, job.controller.signal, readPageLimit(), (page, total) => {
        setReportPageLimit(total);
        if (preparation === job) status.textContent = `正在后台读取第 ${page} / ${total} 页${job.requested ? '，完成后自动显示新词' : '…'}`;
      }).then(pages => {
        if (preparation !== job) return;
        job.pages = pages;
        if (!job.requested) status.textContent = `已预读 ${pages.length} 页，点击「提取新词」查看。`;
      });
    }).catch(() => {
      if (preparation === job && !job.requested) status.textContent = '后台预读暂未完成，可点击「提取新词」读取报表。';
    });
  }

  function cachedPagesFor(report: ReportState | null): KeywordRow[][] | null {
    const pages = preparation?.pages;
    // 缓存里预读的页数和「提取页数」对应得上才算命中
    const maximumPages = readPageLimit();
    const expectedPages = !report || maximumPages === null
      ? report?.total ?? 0
      : Math.min(report.total, maximumPages);
    const prepared = pages?.[report?.current ? report.current - 1 : 0];
    if (!report || report.loading || report.missingColumns || pages?.length !== expectedPages || !prepared) return null;
    const live = keywordRows(report);
    // A filter applied outside the URL can make the background report differ from this tab.
    const fields = ['keyword', 'kd', 'recent', 'average'] as const;
    if (prepared.length !== live.length || !live.every((row, i) => fields.every(key => row[key] === prepared[i][key]))) return null;
    return pages;
  }

  async function extractKeywords(): Promise<void> {
    if (operation || preparation?.requested) return;
    const threshold = thresholdInput.valueAsNumber;
    if (!Number.isFinite(threshold) || threshold <= 1) {
      status.textContent = '暴涨倍数需要大于 1。';
      thresholdInput.focus();
      return;
    }
    const minimumRecent = minimumRecentInput.value === '' ? 0 : minimumRecentInput.valueAsNumber;
    if (!minimumRecentInput.validity.valid || !Number.isSafeInteger(minimumRecent)) {
      status.textContent = '28 天搜索量请填非负整数，或留空表示不限。';
      minimumRecentInput.focus();
      return;
    }
    const maximumPages = maximumPagesInput.value === '' ? null : maximumPagesInput.valueAsNumber;
    if (maximumPages !== null && (!maximumPagesInput.validity.valid || !Number.isSafeInteger(maximumPages) || maximumPages < 1)) {
      status.textContent = '提取页数请填正整数，或留空提取全部。';
      maximumPagesInput.focus();
      return;
    }

    const job = preparation;
    if (job && !job.pages) {
      job.requested = true;
      for (const control of extractionControls) control.disabled = true;
      status.textContent = '正在后台准备，完成后自动显示新词…';
      await job.promise;
      if (preparation !== job) return;
      job.requested = false;
      for (const control of extractionControls) control.disabled = false;
    }

    const report = readReport();
    const pages = cachedPagesFor(report);
    if (!pages) {
      await scan(threshold, minimumRecent, maximumPages);
      return;
    }

    setReportPageLimit(pages.length);
    const usedPages = maximumPages === null ? pages : pages.slice(0, maximumPages);
    const rows = usedPages.flat();
    const link = report!.rows.find(row => row.serpHref)?.serpHref;
    const serpUrl = link ? new URL(link, location.href) : null;
    render(rankKeywords(rows.map(row => {
      if (!serpUrl || serpUrl.origin !== location.origin || !isSerpReport(serpUrl.hash)) {
        return matchKeyword(row, threshold, minimumRecent);
      }
      const [path, query] = serpUrl.hash.split('?');
      const params = new URLSearchParams(query);
      params.set('keyword', row.keyword);
      return matchKeyword({ ...row, serpHref: `${path}?${params}` }, threshold, minimumRecent);
    }).filter(Boolean) as KeywordMatch[]));
    highlightRows(report!);
    status.textContent = `已读取 ${usedPages.length} 页、${rows.length} 条，命中 ${matches.length} 个新词候选。`;
  }

  async function scan(threshold: number, minimumRecent: number, maximumPages: number | null): Promise<void> {
    let report: ReportState;
    try {
      report = requireReport();
    } catch (error) {
      status.textContent = (error as Error).message;
      return;
    }
    const lastPage = maximumPages === null ? report.total : Math.min(report.total, maximumPages);
    setReportPageLimit(report.total);
    const job: ScanOperation = { type: 'scan', hash: location.hash, stopped: false, interrupted: false };
    const startPage = report.current;
    const candidateRows: KeywordMatch[] = [];
    let scannedPages = 0;
    let scannedRows = 0;
    let scanError = '';
    let restoreError = '';
    setBusy(job);
    clearHighlights();
    render([]);
    try {
      for (let page = 1; page <= lastPage && !job.stopped; page++) {
        status.textContent = `正在读取第 ${page} / ${lastPage} 页…`;
        report = await goToPage(page, report, () => checkContext(job));
        checkContext(job);
        if (report.missingColumns) throw new Error('报表缺少筛选所需的列。');
        for (const row of keywordRows(report)) {
          const match = matchKeyword(row, threshold, minimumRecent);
          if (match) candidateRows.push(match);
        }
        scannedPages++;
        scannedRows += report.rows.length;
      }
    } catch (error) {
      scanError = (error as Error).message;
    }

    if (operation !== job) return;
    if (job.hash !== location.hash || job.interrupted) {
      setBusy(null);
      status.textContent = '报表操作打断了提取，请重新提取。';
      return;
    }
    try {
      report = readReport() ?? report;
      if (report.current !== startPage) {
        status.textContent = `正在返回第 ${startPage} 页…`;
        report = await goToPage(startPage, report, () => checkContext(job));
      }
    } catch (error) {
      restoreError = (error as Error).message;
    }
    if (operation !== job) return;
    setBusy(null);
    if (job.hash !== location.hash || job.interrupted) {
      status.textContent = '报表操作打断了提取，请重新提取。';
      return;
    }
    render(rankKeywords(candidateRows));
    if (!restoreError) highlightRows(report);
    const prefix = scanError ? `${scanError} 以下是已读取页的结果。 `
      : job.stopped ? '已停止，以下是已读取页的结果。 ' : '';
    status.textContent = `${prefix}已读取 ${scannedPages} 页、${scannedRows} 条，命中 ${matches.length} 个新词候选。`
      + (restoreError ? ` 返回原页失败。 ${restoreError}` : '');
  }

  async function locate(match: KeywordMatch): Promise<void> {
    if (operation || reportHash !== location.hash) return;
    if (!match.page) return; // 报表行必然带页码;缺页码的数据无法定位
    const job: ScanOperation = { type: 'locate', hash: reportHash, interrupted: false, stopped: false };
    setBusy(job);
    status.textContent = `正在定位到第 ${match.page} 页…`;
    try {
      const report = await goToPage(match.page, requireReport(), () => checkContext(job));
      checkContext(job);
      const selected = report.rows.find(row => row.keyword === match.keyword
        && row.recent === match.recent && row.average === match.average);
      if (!selected) throw new Error('原行的数据或位置已改变，请重新提取。');
      options.onCollapse();
      highlightRows(report);
      selected.element.setAttribute(selectedAttribute, '');
      selected.element.scrollIntoView({ block: 'center', inline: 'nearest' });
      clear.disabled = false;
      status.textContent = `已定位「${match.keyword}」，第 ${match.page} 页。`;
    } catch (error) {
      if (operation === job) status.textContent = (error as Error).message;
    } finally {
      if (operation === job) setBusy(null);
    }
  }

  function copyKeywords() {
    const copied = copyText(matches.map(match => match.keyword).join('\n'));
    status.textContent = copied ? `已复制 ${matches.length} 个关键词。` : '复制失败，请重试。';
    copy.focus();
  }

  function syncRoute() {
    if (reportHash === location.hash) return;
    reportHash = location.hash;
    preparation?.controller.abort();
    preparation = null;
    setBusy(null);
    clearHighlights();
    render([]);
    status.textContent = DEFAULT_STATUS;
    whois.reset();
    backlinks.onRoute(reportHash);
    // 路由对应的准备工作:关键词报表后台预读各页;SERP 报表后台查询注册日期。
    if (isKeywordReport(reportHash)) prepareKeywords();
    if (isSerpReport(reportHash)) whois.refresh();
    for (const listener of routeListeners) listener(location.href);
  }

  extract.addEventListener('click', () => void extractKeywords());
  copy.addEventListener('click', copyKeywords);
  clear.addEventListener('click', clearHighlights);
  // 「提取页数」改了就按新上限重新预读
  maximumPagesInput.addEventListener('change', () => {
    if (reportHash !== null && isKeywordReport(reportHash)) {
      preparation?.controller.abort();
      prepareKeywords();
    }
  });
  cancel.addEventListener('click', () => {
    if (operation?.type === 'scan') {
      operation.stopped = true;
      cancel.disabled = true;
    }
  });
  settingsToggle.addEventListener('click', () => showSettingsModal(settingsBackdrop.hidden));
  whoisSettingsToggle.addEventListener('click', () => showWhoisSettingsModal(whoisSettingsBackdrop.hidden));
  settingsClose.addEventListener('click', () => showSettingsModal(false));
  whoisSettingsClose.addEventListener('click', () => showWhoisSettingsModal(false));
  // 点弹窗外的暗色背景也关闭
  settingsBackdrop.addEventListener('click', (event) => {
    if (event.target === settingsBackdrop) showSettingsModal(false);
  });
  whoisSettingsBackdrop.addEventListener('click', (event) => {
    if (event.target === whoisSettingsBackdrop) showWhoisSettingsModal(false);
  });
  const onInterruptClick = (event: Event) => {
    if (operation && event.isTrusted && !event.composedPath().includes(container)) operation.interrupted = true;
  };
  document.addEventListener('click', onInterruptClick, true);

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
    status.textContent = DEFAULT_STATUS;
    return {
      showTool,
      onRouteChange,
      destroy() {
        preparation?.controller.abort();
        routeObserver.disconnect();
        routeListeners.clear();
        document.removeEventListener('click', onInterruptClick, true);
        window.removeEventListener('hashchange', syncRoute);
        window.removeEventListener('popstate', syncRoute);
        whois.reset();
        backlinks.destroy();
        clearHighlights();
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
      document.removeEventListener('click', onInterruptClick, true);
      whois.reset();
      backlinks.destroy();
    },
  };
}
