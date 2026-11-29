/**
 * Google 搜索快照面板:在 Google 搜索结果页自动提取结果域名,后台 RDAP 查询
 * 注册日期,并从页面里 SiteData 扩展注入的统计中读取每月访问量与 DR。
 * root 为工具箱宿主;本模块在容器里创建自己的 shadow root,查询结果随查随显。
 */

import { extractGoogleResults, isGoogleSearchPage, readSiteDataStats, type GoogleResult } from './rules';
import { isWithinMonths } from '../sim/whois-rules';
import { copyTextViaShadow } from '../copy-text';
import { openAnchorInBackground } from '../open-tab';
import type { WhoisLookupResult } from '../sim/rdap';

interface GoogleRow {
  domain: string;
  /** 结果块容器;SiteData 的统计从这里解析。 */
  container: Element | null;
  /** RDAP 查询结果;null 表示还没查到。 */
  finding: WhoisLookupResult | null;
  visits: string | null;
  dr: number | null;
  /** Google 结果里的原始顺序,同日期与无日期时用它保持排名序。 */
  index: number;
}

interface GoogleSession {
  signature: string;
  rows: GoogleRow[];
  running: boolean;
}

export interface GooglePane {
  destroy(): void;
}

/** 注册日期徽章的高亮窗口:12 个月内保留底色,更早的不加背景。 */
const MONTH_WINDOW = 12;

const dotDate = (date: string) => date.replaceAll('-', '.');

function todayInBrowser(): string {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
}

/** SiteData 的域名创建日期(2026/3/12)转成 ISO 形式,和 RDAP 日期同一口径。 */
function normalizeCreated(raw: string): string {
  const [year, month, day] = raw.split(/[/-]/);
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/** 注册日期优先用 RDAP;查不到时回退 SiteData 的域名创建日期(2026/3/12 → 2026-03-12)。 */
function resolvedDate(row: GoogleRow): string | null {
  if (row.finding?.state === 'ok') return row.finding.date;
  const created = readSiteDataStats(row.container).created;
  return created ? normalizeCreated(created) : null;
}

export function mountGooglePane(container: HTMLElement): GooglePane {
  // 同一宿主重复挂载(React 复用节点)时复用已有 shadow root,而不是抛错
  const shadow = container.shadowRoot ?? container.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; position: relative; display: flex; flex-direction: column; color: var(--color-body);
        font: 13px/1.5 var(--font-sans, -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif); }
      * { box-sizing: border-box; }
      [hidden] { display: none !important; }
      .pane { flex: 1 1 auto; min-height: 0; overflow: auto; }
      .controls { padding: 10px 14px 0; }
      .status { margin: 8px 0 10px; color: var(--color-muted); overflow-wrap: anywhere; }
      #g-progress { display: flex; align-items: center; gap: 8px; margin: 10px 0 8px; }
      #g-progress progress { flex: 1; width: auto; height: 8px; }
      progress { display: block; appearance: none; border: 0; overflow: hidden;
        border-radius: 0; background: var(--color-surface-soft); }
      progress::-webkit-progress-bar { background: var(--color-surface-soft); }
      progress::-webkit-progress-value { background: var(--color-accent); }
      #g-progress-text { font-size: 11px; color: var(--color-muted); white-space: nowrap;
        font-variant-numeric: tabular-nums; }
      #google-results { list-style: none; padding: 0 14px; margin: 0 0 12px; }
      #google-results li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto auto auto;
        gap: 6px; align-items: center; background: var(--color-surface-soft); border-radius: 0;
        padding: 6px 8px; margin-bottom: 5px; }
      button { font: inherit; cursor: pointer; }
      .copy-one { background: transparent; border: 0; border-radius: 0; color: var(--color-muted);
        padding: 3px 0; width: 44px; text-align: center; white-space: nowrap; }
      .copy-one:hover { color: var(--color-ink); }
      time { font-variant-numeric: tabular-nums; padding: 3px 4px; border-radius: 0;
        color: var(--color-muted); }
      /* 12 个月内的新站:保留底色高亮;其余日期无背景 */
      time.g-recent { color: var(--color-accent); background: var(--color-surface-cream-strong); font-weight: 600; }
      .g-domain { color: var(--color-ink); overflow-wrap: anywhere; }
      .g-stat { font-size: 12px; color: var(--color-body); text-align: right;
        font-variant-numeric: tabular-nums; }
      .g-dr { color: var(--color-accent); font-weight: 600; }
      .g-miss { color: var(--color-muted-soft); }
      .open-one { display: grid; place-items: center; padding: 3px 4px; color: var(--color-muted); cursor: pointer; }
      .open-one:hover { color: var(--color-accent); }
      .open-one svg { display: block; }
      a:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
    </style>
    <div class="pane">
      <div class="controls">
        <div id="g-progress" hidden>
          <progress id="g-meter"></progress>
          <span id="g-progress-text"></span>
        </div>
        <p class="status" id="g-status" role="status"></p>
      </div>
    </div>
    <ul id="google-results" aria-label="搜索结果域名"></ul>`;

  const get = (id: string) => shadow.getElementById(id)!;
  const progress = get('g-progress');
  const meter = get('g-meter') as HTMLProgressElement;
  const progressText = get('g-progress-text');
  const status = get('g-status');
  const results = get('google-results');
  const externalIcon = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';

  let session: GoogleSession | null = null;
  let syncTimer = 0;
  /**
   * 会话内按域名缓存查询结果:无限滚动追加结果、换关键词重搜时,已查过的域名直接复用,
   * 不再重复发起 RDAP,进度也不会归零。限流/出错的结果不缓存,下次同步自动重试。
   */
  const findingsByDomain = new Map<string, WhoisLookupResult>();

  function rememberFinding(domain: string, finding: WhoisLookupResult): void {
    if (finding.state !== 'error' && finding.state !== 'limited') findingsByDomain.set(domain, finding);
  }

  function reset() {
    session = null;
    results.replaceChildren();
    progress.hidden = true;
    status.textContent = '等待搜索结果加载，随后自动后台查询。';
  }

  function renderList() {
    if (!session) return;
    // 保持 Google 结果的真实排名顺序,不额外排序
    const now = todayInBrowser();
    results.replaceChildren();
    for (const row of session.rows) {
      const item = document.createElement('li');
      const date = resolvedDate(row);
      const badge = document.createElement('time');
      if (date) {
        badge.dateTime = date;
        badge.title = date;
        badge.textContent = dotDate(date);
        // 12 个月内的保留徽章底色,更早的去掉背景
        badge.classList.toggle('g-recent', isWithinMonths(date, MONTH_WINDOW, now));
      } else {
        badge.textContent = '—';
        badge.title = '未取得注册日期';
      }
      const domain = document.createElement('span');
      domain.className = 'g-domain';
      domain.textContent = row.domain;
      const visits = document.createElement('span');
      visits.className = row.visits ? 'g-stat' : 'g-stat g-miss';
      visits.textContent = row.visits ?? '—';
      visits.title = '每月访问量(SiteData)';
      const dr = document.createElement('span');
      dr.className = row.dr !== null ? 'g-stat g-dr' : 'g-stat g-miss';
      dr.textContent = row.dr !== null ? String(row.dr) : '—';
      dr.title = 'DR(Ahrefs Domain Rating,SiteData)';
      const open = document.createElement('a');
      open.className = 'open-one';
      open.href = `https://${row.domain}`;
      open.target = '_blank';
      open.rel = 'noreferrer noopener';
      open.title = `在新标签页打开 ${row.domain}`;
      open.setAttribute('aria-label', `在新标签页打开 ${row.domain}`);
      open.innerHTML = externalIcon;
      // 普通左键点击在后台新标签页打开,焦点留在当前页,便于连续打开多个
      openAnchorInBackground(open);
      const single = document.createElement('button');
      single.type = 'button';
      single.className = 'copy-one';
      single.textContent = '复制';
      single.setAttribute('aria-label', '复制 ' + row.domain);
      single.addEventListener('click', () => {
        void copyTextViaShadow(shadow, row.domain).then(ok => {
          single.textContent = ok ? '已复制' : '重试';
        });
      });
      item.append(badge, domain, visits, dr, open, single);
      results.append(item);
    }
  }

  function render() {
    if (!session) return;
    const rows = session.rows;
    const found = rows.filter(row => row.finding).length;
    progress.hidden = false;
    meter.max = rows.length;
    meter.value = found;
    progressText.textContent = `${found}/${rows.length}（${Math.floor(found / rows.length * 100)}%）`;
    renderList();
    if (session.running) {
      status.textContent = '正在后台查询注册日期…';
      return;
    }
    const dated = rows.filter(row => resolvedDate(row) !== null).length;
    const visits = rows.filter(row => row.visits !== null).length;
    const dr = rows.filter(row => row.dr !== null).length;
    status.textContent = `查到日期 ${dated}/${rows.length} · 访问量 ${visits} 个 · DR ${dr} 个`
      + '（访问量与 DR 来自页面上的 SiteData）';
  }

  /** 逐个查询注册日期,最多 3 个并发;结果随查随显,已有缓存的域名跳过。 */
  async function scan(resultsInPage: GoogleResult[], signature: string) {
    const rows: GoogleRow[] = resultsInPage.map(({ domain, container }, index) =>
      ({ domain, container, finding: findingsByDomain.get(domain) ?? null, visits: null, dr: null, index }));
    const current: GoogleSession = { signature, rows, running: true };
    session = current;
    render();

    let cursor = 0;
    async function fetchNext() {
      while (session === current && cursor < rows.length) {
        const row = rows[cursor++];
        if (row.finding) continue; // 命中缓存的域名不重复查询
        try {
          row.finding = await chrome.runtime.sendMessage({ type: 'domain-whois-lookup', domain: row.domain }) as WhoisLookupResult;
          if (row.finding) rememberFinding(row.domain, row.finding);
        } catch (error) {
          console.warn(`QuickSEO: 查询 ${row.domain} 注册日期失败。`, error);
          row.finding = { state: 'error' };
        }
        if (session === current) render();
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, rows.length) }, fetchNext));
    if (session === current) {
      current.running = false;
      render();
    }
  }

  /** 页面内容变化后的同步:结果集变了就重查;没变就补读 SiteData 刚注入的统计。 */
  function sync() {
    if (!isGoogleSearchPage(location.href)) return;
    const resultsInPage = extractGoogleResults();
    if (!resultsInPage.length) {
      status.textContent = '当前页没有识别到搜索结果。';
      return;
    }
    const signature = resultsInPage.map(result => result.domain).join('\n');
    if (session && session.signature === signature) {
      let changed = false;
      for (const row of session.rows) {
        if (row.visits !== null && row.dr !== null) continue;
        const stats = readSiteDataStats(row.container);
        if (stats.visits !== null && stats.visits !== row.visits) {
          row.visits = stats.visits;
          changed = true;
        }
        if (stats.dr !== null && stats.dr !== row.dr) {
          row.dr = stats.dr;
          changed = true;
        }
      }
      if (changed) render();
      return;
    }
    void scan(resultsInPage, signature);
  }

  function scheduleSync() {
    clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => {
      syncTimer = 0;
      sync();
    }, 400);
  }

  if (isGoogleSearchPage(location.href)) {
    const observer = new MutationObserver(scheduleSync);
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
    return {
      destroy() {
        clearTimeout(syncTimer);
        observer.disconnect();
        session = null;
        shadow.replaceChildren();
      },
    };
  }
  // 非 Google 搜索页:React 层渲染提示与链接,原生面板不会挂载;此处仅作防御。
  status.textContent = '在 Google 搜索结果页打开此面板即可自动提取。';
  return {
    destroy() {
      session = null;
      shadow.replaceChildren();
    },
  };
}
