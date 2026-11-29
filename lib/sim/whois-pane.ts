/**
 * WHOIS 子面板:自动后台查询当前 SERP 分页的域名注册日期(移植自 similarweb-toolkit/whois-panel.js)。
 * root 为工具箱 shadow root;DOM 查询针对 sim.3ue.co 页面本身。
 */

import { currentWhoisSettings, loadWhoisSettings, saveWhoisSettings } from './whois-settings';
import { normalizeDomain, isWithinMonths, isSerpReport } from './whois-rules';
import { appendShadowTemplate } from './shadow-template';
import { openAnchorInBackground } from '../open-tab';

const cellSelector = '[data-automation-column-key="Domain"][data-table-row]';
const matchAttribute = 'data-sim-whois-match';
const dateAttribute = 'data-sim-whois-date';

const TEMPLATE = `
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

interface DomainCell {
  cell: Element;
  link: Element;
  domain: string;
}

type WhoisFinding = { state: 'ok'; date: string }
  | { state: 'invalid' | 'not-found' | 'no-date' | 'unsupported' | 'limited' | 'error' };

interface WhoisSession {
  hash: string;
  signature: string;
  domains: string[];
  months: number;
  findings: Map<string, WhoisFinding>;
  running: boolean;
  stopped: boolean;
}

export interface WhoisPane {
  reset(): void;
  refresh(): void;
}

function readDomains(): DomainCell[] {
  return [...document.querySelectorAll(cellSelector)].flatMap(cell => {
    const link = cell.querySelector('.domain-cell a.text');
    const domain = normalizeDomain(link?.querySelector('.swTable-content')?.textContent);
    return domain ? [{ cell, link: link!, domain }] : [];
  });
}

function todayInBrowser(): string {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
}

/** ok 结果取注册日期,其余状态返回 null。 */
function findingDate(record: WhoisFinding): string | null {
  return record.state === 'ok' ? record.date : null;
}

const monthLabel = (date: string) => date.slice(0, 7).replace('-', '.');

export function mountWhois(
  root: ShadowRoot,
  copyText: (text: string) => Promise<boolean>,
  revealRow: (cell: Element) => void,
): WhoisPane {
  appendShadowTemplate(root, TEMPLATE);
  const get = (id: string) => root.getElementById(id)!;
  const getButton = (id: string) => root.getElementById(id) as HTMLButtonElement;
  const settingsBackdrop = get('whois-settings-backdrop');
  const settingsToggle = getButton('whois-settings-toggle');
  const settingsClose = getButton('whois-settings-close');
  const query = getButton('whois-query');
  const copy = getButton('whois-copy');
  const stop = getButton('whois-stop');
  const months = get('whois-months') as HTMLInputElement;
  const progress = get('whois-progress');
  const progressText = get('whois-progress-text');
  const meter = get('whois-meter') as HTMLProgressElement;
  const status = get('whois-status');
  const results = get('whois-results');
  let active: WhoisSession | null = null;
  let pending: { hash: string; signature: string; timer: number } | null = null;

  function cleanMarks() {
    for (const badge of document.querySelectorAll(`[${dateAttribute}]`)) badge.remove();
    for (const row of document.querySelectorAll(`[${matchAttribute}]`)) row.removeAttribute(matchAttribute);
  }

  function markRows(rows: DomainCell[], session: WhoisSession) {
    const now = todayInBrowser();
    for (const { cell, link, domain } of rows) {
      const date = findingDate(session.findings.get(domain) ?? { state: 'error' });
      if (!date) continue;
      const badge = cell.querySelector(`[${dateAttribute}]`);
      cell.toggleAttribute(matchAttribute, isWithinMonths(date, session.months, now));
      // 所有查到日期的域名都标在页面上;设置月份内的另外框出(matchAttribute)
      if (!badge) {
        const label = document.createElement('span');
        label.setAttribute(dateAttribute, '');
        label.title = '域名注册日期 ' + date;
        label.textContent = `(${monthLabel(date)})`;
        link.before(label);
      }
    }
  }

  function refresh() {
    if (!isSerpReport(location.hash)) return;
    const rows = readDomains();
    if (!rows.length) return;
    const signature = rows.map(row => row.domain).join('\n');
    const hash = location.hash;
    if (active && (active.hash !== hash || active.signature !== signature)) {
      reset();
    }
    if (active) {
      if (!active.running) markRows(rows, active);
      return;
    }
    if (pending?.hash === hash && pending.signature === signature) return;
    clearTimeout(pending?.timer);
    const candidate = { hash, signature, timer: 0 };
    pending = candidate;
    // The table can briefly show the previous rows during a pagination update.
    candidate.timer = window.setTimeout(() => {
      if (pending !== candidate) return;
      pending = null;
      if (location.hash !== hash) return;
      const currentRows = readDomains();
      if (currentRows.map(row => row.domain).join('\n') === signature) {
        void scan(currentRows, signature);
      } else {
        refresh();
      }
    }, 250);
  }

  function reset() {
    clearTimeout(pending?.timer);
    pending = null;
    active = null;
    cleanMarks();
    results!.replaceChildren();
    progress!.hidden = true;
    query.hidden = true;
    stop.hidden = true;
    copy.disabled = true;
    status!.textContent = '等待当前分页加载，随后自动后台查询。';
  }

  function renderMatches(matches: { domain: string; date: string }[]) {
    results!.replaceChildren();
    for (const { domain, date } of matches) {
      const row = document.createElement('li');
      const badge = document.createElement('time');
      badge.dateTime = date;
      badge.title = date;
      badge.textContent = date.replaceAll('-', '.');
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'domain-link';
      link.textContent = domain;
      link.addEventListener('click', () => {
        const source = readDomains().find(row => row.domain === domain);
        if (source) revealRow(source.cell);
      });
      // 新标签页打开域名;保留 <a> 让中键 / Ctrl+点击走原生行为;普通左键改为后台打开,焦点不跳走
      const open = document.createElement('a');
      open.className = 'open-one';
      open.href = `https://${domain}`;
      open.target = '_blank';
      open.rel = 'noreferrer noopener';
      open.title = `在新标签页打开 ${domain}`;
      open.setAttribute('aria-label', `在新标签页打开 ${domain}`);
      open.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';
      openAnchorInBackground(open);
      const single = document.createElement('button');
      single.type = 'button';
      single.className = 'copy-one';
      single.textContent = '复制';
      single.setAttribute('aria-label', '复制 ' + domain);
      single.addEventListener('click', () => {
        void copyText(domain).then(ok => {
          single.textContent = ok ? '已复制' : '重试';
        });
      });
      row.append(badge, link, open, single);
      results!.append(row);
    }
  }

  function canRetry(session: WhoisSession): boolean {
    return session.stopped || [...session.findings.values()].some(record =>
      record.state === 'limited' || record.state === 'error');
  }

  function render(session: WhoisSession) {
    const found = [...session.findings.entries()];
    progress!.hidden = false;
    meter.max = session.domains.length;
    meter.value = found.length;
    progressText!.textContent = `${found.length}/${session.domains.length}（${Math.floor(found.length / session.domains.length * 100)}%）`;
    copy.disabled = false;
    // 结果自动显示;按钮只负责重试,有失败或已停止时才出现
    query.hidden = session.running || !canRetry(session);
    query.textContent = '重新查询 WHOIS';
    // 日期一到就标上页面:所有查到日期的域名都显示,设置月份内的另外框出
    markRows(readDomains(), session);
    if (session.running) {
      status!.textContent = '正在后台查询当前页域名…';
      return;
    }

    const dated = found
      .map(([domain, record]) => ({ domain, date: findingDate(record) }))
      .filter((item): item is { domain: string; date: string } => item.date !== null);
    const matches = dated.filter(({ date }) => isWithinMonths(date, session.months, todayInBrowser()))
      .sort((a, b) => b.date.localeCompare(a.date) || a.domain.localeCompare(b.domain));
    const unknown = found.filter(([, record]) => record.state !== 'ok').length;
    const limited = found.filter(([, record]) => record.state === 'limited').length;
    renderMatches(matches);
    status!.textContent = `查到日期 ${dated.length} 个 · ${session.months} 个月内命中 ${matches.length} 个`
      + (unknown ? ` · ${unknown} 个未取得日期` : '')
      + (limited ? `（${limited} 个限流）` : '')
      + (session.stopped ? ' · 已停止' : '');
  }

  /** 输入框的合法月数;编辑到一半的非法值回退到已保存的设置。 */
  function effectiveMonths(): number {
    const value = months.valueAsNumber;
    return Number.isInteger(value) && value >= 1 && value <= 24 ? value : currentWhoisSettings().months;
  }

  function updateMonths(): boolean {
    const value = months.valueAsNumber;
    if (!Number.isInteger(value) || value < 1 || value > 24) return false;
    saveWhoisSettings({ months: value }).catch((error: unknown) => {
      status!.textContent = '设置保存失败，请重试。';
      console.warn('QuickSEO: 保存 WHOIS 设置失败。', error);
    });
    if (active) {
      active.months = value;
      render(active);
    }
    return true;
  }

  /** 展开或收起新站查找设置弹窗;齿轮的 aria-expanded 跟随。 */
  function showSettingsModal(visible: boolean) {
    settingsBackdrop.hidden = !visible;
    settingsToggle.setAttribute('aria-expanded', String(visible));
  }

  async function scan(rows: DomainCell[], signature: string) {
    const domains = [...new Set(rows.map(row => row.domain))];
    cleanMarks();
    results!.replaceChildren();
    const session: WhoisSession = {
      hash: location.hash, signature, domains,
      months: effectiveMonths(), findings: new Map(), running: true, stopped: false,
    };
    active = session;
    stop.hidden = false;
    stop.disabled = false;
    render(session);

    let cursor = 0;
    async function fetchNext() {
      while (active === session && !session.stopped && cursor < domains.length) {
        const domain = domains[cursor++];
        let finding: WhoisFinding;
        try {
          finding = await chrome.runtime.sendMessage({ type: 'domain-whois-lookup', domain }) as WhoisFinding;
        } catch {
          finding = { state: 'error' };
        }
        refresh();
        if (active !== session) return;
        session.findings.set(domain, finding ?? { state: 'error' });
        render(session);
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, domains.length) }, fetchNext));
    if (active === session) {
      session.running = false;
      stop.hidden = true;
      render(session);
    }
  }

  get('whois-presets').addEventListener('click', event => {
    const value = (event.target as HTMLElement).dataset.months;
    if (value) {
      months.value = value;
      updateMonths();
    }
  });
  settingsToggle.addEventListener('click', () => showSettingsModal(settingsBackdrop.hidden));
  settingsClose.addEventListener('click', () => showSettingsModal(false));
  // 点弹窗外的暗色背景也关闭
  settingsBackdrop.addEventListener('click', (event) => {
    if (event.target === settingsBackdrop) showSettingsModal(false);
  });
  months.addEventListener('input', updateMonths);
  query.addEventListener('click', () => {
    // 按钮只在有失败需要重试时可见
    if (active && !active.running && canRetry(active)) {
      const rows = readDomains();
      if (rows.map(row => row.domain).join('\n') === active.signature) void scan(rows, active.signature);
      else refresh();
    }
  });
  stop.addEventListener('click', () => {
    if (active?.running) {
      active.stopped = true;
      stop.disabled = true;
    }
  });
  copy.addEventListener('click', () => {
    if (active) {
      const count = active.domains.length;
      void copyText(active.domains.join('\n')).then(ok => {
        status!.textContent = ok ? `已复制当前页 ${count} 个域名。` : '复制失败，请重试。';
      });
    }
  });
  // 月数设置保存在扩展本地:打开时读入,修改时落盘,所有标签页共用。
  loadWhoisSettings()
    .then((settings) => { months.value = String(settings.months); })
    .catch((error: unknown) => console.warn('QuickSEO: 读取 WHOIS 设置失败，使用默认月数。', error));
  reset();
  return { reset, refresh };
}
