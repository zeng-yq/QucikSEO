/**
 * WHOIS 子面板:自动后台查询当前 SERP 分页的域名注册日期(移植自 similarweb-toolkit/whois-panel.js)。
 * root 为工具箱 shadow root;DOM 查询针对 sim.3ue.co 页面本身。
 */

import { normalizeDomain, isWithinMonths, isSerpReport } from './whois-rules';

const cellSelector = '[data-automation-column-key="Domain"][data-table-row]';
const matchAttribute = 'data-sim-whois-match';
const dateAttribute = 'data-sim-whois-date';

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
  copyText: (text: string) => boolean,
  revealRow: (cell: Element) => void,
): WhoisPane {
  const get = (id: string) => root.getElementById(id)!;
  const getButton = (id: string) => root.getElementById(id) as HTMLButtonElement;
  const query = getButton('whois-query');
  const copy = getButton('whois-copy');
  const stop = getButton('whois-stop');
  const months = get('whois-months') as HTMLInputElement;
  const progress = get('whois-progress');
  const progressText = get('whois-progress-text');
  const meter = get('whois-meter') as HTMLProgressElement;
  const status = get('whois-status');
  const results = get('whois-results');
  const showLabel = 'WHOIS 显示新站';
  let active: WhoisSession | null = null;
  let pending: { hash: string; signature: string; timer: number } | null = null;
  let wantsResults = false;

  function cleanMarks() {
    for (const badge of document.querySelectorAll(`[${dateAttribute}]`)) badge.remove();
    for (const row of document.querySelectorAll(`[${matchAttribute}]`)) row.removeAttribute(matchAttribute);
  }

  function markRows(rows: DomainCell[], session: WhoisSession) {
    const now = todayInBrowser();
    for (const { cell, link, domain } of rows) {
      const date = findingDate(session.findings.get(domain) ?? { state: 'error' });
      if (!date) continue;
      const visible = isWithinMonths(date, 24, now);
      const selected = isWithinMonths(date, session.months, now);
      const badge = cell.querySelector(`[${dateAttribute}]`);
      cell.toggleAttribute(matchAttribute, selected);
      if (visible && !badge) {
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
      if (wantsResults && !active.running) markRows(rows, active);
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
    wantsResults = false;
    cleanMarks();
    results!.replaceChildren();
    progress!.hidden = true;
    query.textContent = showLabel;
    query.disabled = false;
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
      badge.textContent = monthLabel(date);
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'domain-link';
      link.textContent = domain;
      link.addEventListener('click', () => {
        const source = readDomains().find(row => row.domain === domain);
        if (source) revealRow(source.cell);
      });
      const single = document.createElement('button');
      single.type = 'button';
      single.className = 'copy-one';
      single.textContent = '复制';
      single.setAttribute('aria-label', '复制 ' + domain);
      single.addEventListener('click', () => {
        single.textContent = copyText(domain) ? '已复制' : '重试';
      });
      row.append(badge, link, single);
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
    query.disabled = session.running && wantsResults;
    query.textContent = !session.running && wantsResults && canRetry(session) ? '重新查询 WHOIS' : showLabel;
    if (session.running) {
      status!.textContent = wantsResults ? '正在后台查询，完成后自动显示新站…' : '正在后台查询当前页域名…';
      return;
    }
    if (!wantsResults) {
      const action = session.stopped ? '已停止后台查询' : '已准备当前页域名';
      status!.textContent = `${action}，点击「${showLabel}」查看新站。`;
      return;
    }

    const now = todayInBrowser();
    const dated = found
      .map(([domain, record]) => ({ domain, date: findingDate(record) }))
      .filter((item): item is { domain: string; date: string } => item.date !== null);
    const labeled = dated.filter(({ date }) => isWithinMonths(date, 24, now)).length;
    const matches = dated.filter(({ date }) => isWithinMonths(date, session.months, now))
      .sort((a, b) => b.date.localeCompare(a.date) || a.domain.localeCompare(b.domain));
    const unknown = found.filter(([, record]) => record.state !== 'ok').length;
    const limited = found.filter(([, record]) => record.state === 'limited').length;
    renderMatches(matches);
    status!.textContent = `24 个月内标注 ${labeled} 个 · ${session.months} 个月内命中 ${matches.length} 个`
      + (unknown ? ` · ${unknown} 个未取得日期` : '')
      + (limited ? `（${limited} 个限流）` : '')
      + (session.stopped && !session.running ? ' · 已停止' : '');
    markRows(readDomains(), session);
  }

  function updateMonths(): boolean {
    const value = months.valueAsNumber;
    if (!Number.isInteger(value) || value < 1 || value > 24) return false;
    if (active) {
      active.months = value;
      render(active);
    }
    return true;
  }

  async function scan(rows: DomainCell[], signature: string) {
    const domains = [...new Set(rows.map(row => row.domain))];
    cleanMarks();
    results!.replaceChildren();
    const session: WhoisSession = {
      hash: location.hash, signature, domains,
      months: months.valueAsNumber, findings: new Map(), running: true, stopped: false,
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
          finding = await chrome.runtime.sendMessage({ type: 'sim-whois-lookup', domain }) as WhoisFinding;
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
  months.addEventListener('input', updateMonths);
  query.addEventListener('click', () => {
    if (!updateMonths()) {
      months.reportValidity();
      return;
    }
    refresh();
    if (wantsResults && active && !active.running && canRetry(active)) {
      const rows = readDomains();
      if (rows.map(row => row.domain).join('\n') === active.signature) void scan(rows, active.signature);
      return;
    }
    wantsResults = true;
    if (active) render(active);
    else status!.textContent = '等待当前分页加载，查询完成后自动显示新站…';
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
      status!.textContent = copyText(active.domains.join('\n')) ? `已复制当前页 ${count} 个域名。` : '复制失败，请重试。';
    }
  });
  reset();
  return { reset, refresh };
}
