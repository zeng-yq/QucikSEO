/**
 * Similarweb 报表 DOM 读取与翻页(移植自 similarweb-toolkit/report.js)。
 * 运行在 sim.3ue.co 页面的 isolated world content script 中。
 */

import { PRELOAD_CANCEL_EVENT, PRELOAD_DONE_EVENT, PRELOAD_PROGRESS_EVENT, PRELOAD_START_EVENT } from './events';

/** 报表表格中的一行(带 DOM 引用,用于定位/高亮)。 */
export interface KeywordRowElement {
  element: HTMLTableRowElement;
  index: string;
  keyword: string;
  kd: string;
  recent: string;
  average: string;
  change: string;
  serpHref: string | null;
}

export interface ReportState {
  current: number;
  total: number;
  input: HTMLInputElement | null;
  loading: boolean;
  missingColumns: boolean;
  rows: KeywordRowElement[];
  signature: string;
}

/** 纯数据行(MAIN world 预读结果也用这个结构,不带 DOM)。 */
export interface KeywordRow {
  keyword: string;
  kd: string;
  recent: string;
  average: string;
  change: string;
  page: number;
}

const fields: Record<'keyword' | 'kd' | 'recent' | 'average' | 'change', string> = {
  keyword: 'keyword',
  kd: 'difficulty',
  recent: 'kwWindowVolume',
  average: 'kwVolumeAverage',
  change: 'volumeChange',
};

/** 读取当前页面上的关键词报表;找不到表格返回 null。 */
export function readReport(): ReportState | null {
  const table = [...document.querySelectorAll('table')].find(candidate =>
    candidate.querySelector('tbody [data-automation-field="keyword"]'));
  if (!table) return null;

  const wrapper = table.closest('.ant-spin-container');
  const pager = wrapper?.querySelector('.ant-pagination-simple-pager') as HTMLElement | null;
  const pages = /^(\d+)\/(\d+)$/.exec(pager?.title ?? '');
  const loading = Boolean(wrapper?.parentElement?.querySelector('.ant-spin-spinning')
    || wrapper?.classList.contains('ant-spin-blur'));
  const rows: KeywordRowElement[] = [];
  let missingColumns = false;

  for (const body of table.tBodies) {
    for (const element of body.rows) {
      const cells = Object.fromEntries([...element.cells].map((cell): [string, HTMLTableCellElement] => [
        cell.dataset.automationField ?? '', cell,
      ]));
      if (!cells.keyword) continue;
      if (!cells.difficulty || !cells.kwWindowVolume || !cells.kwVolumeAverage) {
        missingColumns = true;
        continue;
      }
      const row: KeywordRowElement = { element, index: cells.index?.innerText.trim() ?? '', keyword: '', kd: '', recent: '', average: '', change: '', serpHref: null };
      for (const name of Object.keys(fields) as (keyof typeof fields)[]) {
        const cell = cells[fields[name]];
        const keywordLink = name === 'keyword'
          ? cell?.querySelector('.search-keyword a') as HTMLElement | null : null;
        row[name] = (keywordLink || cell)?.innerText.trim() ?? '';
      }
      row.serpHref = cells.keyword.querySelector('.search-keyword a')?.getAttribute('href') ?? null;
      rows.push(row);
    }
  }

  const first = rows[0];
  return {
    current: pages ? Number(pages[1]) : 1,
    total: pages ? Number(pages[2]) : 1,
    input: pager?.querySelector('input') ?? null,
    loading, missingColumns, rows,
    signature: first ? JSON.stringify([first.index, first.keyword, rows.at(-1)!.keyword]) : '',
  };
}

/** 通过 ant-design 简单分页器跳到指定页,等待加载完成。checkActive 抛错表示上下文已失效。 */
export async function goToPage(target: number, previous: ReportState, checkActive: () => void): Promise<ReportState> {
  if (target === previous.current && !previous.loading) return previous;
  if (!previous.input || target < 1 || target > previous.total) {
    throw new Error('无法定位报表分页控件。');
  }

  const input = previous.input;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set;
  setValue!.call(input, String(target));
  input.dispatchEvent(new Event('input', { bubbles: true }));
  for (const type of ['keydown', 'keyup']) {
    input.dispatchEvent(new KeyboardEvent(type, {
      key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true,
    }));
  }

  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    checkActive();
    const report = readReport();
    if (report && !report.loading && report.current === target
        && report.signature && (target === previous.current || report.signature !== previous.signature)) {
      return report;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`第 ${target} 页加载超时。`);
}

/** 提取纯数据行(用于筛选与预读结果比对)。 */
export function keywordRows(report: ReportState): (KeywordRow & { serpHref: string | null })[] {
  return report.rows.map(({ keyword, kd, recent, average, change, serpHref }) =>
    ({ keyword, kd, recent, average, change, serpHref, page: report.current }));
}

/**
 * 请求 MAIN world 捕获脚本后台预读分页(走页面自身的 fetch 会话)。
 * maximumPages 限制预读的页数,null 表示全部页;进度里的 total 是实际要读的页数。
 * 与 sim-capture.content.ts 通过 document CustomEvent 通信。
 */
export function preloadKeywordPages(
  href: string,
  signal: AbortSignal,
  maximumPages: number | null,
  onProgress: (page: number, total: number) => void,
): Promise<KeywordRow[][]> {
  const id = crypto.randomUUID();
  const hash = new URL(href).hash;
  return new Promise((resolve, reject) => {
    function cleanUp() {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      document.removeEventListener(PRELOAD_PROGRESS_EVENT, progress);
      document.removeEventListener(PRELOAD_DONE_EVENT, done);
    }

    function abort() {
      cleanUp();
      document.dispatchEvent(new CustomEvent(PRELOAD_CANCEL_EVENT, { detail: id }));
      reject(new Error('关键词预读已取消。'));
    }

    function progress(event: Event) {
      const detail = (event as CustomEvent<{ id?: string; page?: number; total?: number }>).detail;
      if (detail?.id === id) onProgress(detail.page ?? 0, detail.total ?? 0);
    }

    function done(event: Event) {
      const detail = (event as CustomEvent<{ id?: string; pages?: KeywordRow[][] | null; error?: string }>).detail;
      if (detail?.id !== id) return;
      cleanUp();
      if (Array.isArray(detail.pages)) resolve(detail.pages);
      else reject(new Error(detail.error || '关键词预读暂不可用。'));
    }

    const timer = setTimeout(abort, 90000);
    signal.addEventListener('abort', abort, { once: true });
    document.addEventListener(PRELOAD_PROGRESS_EVENT, progress);
    document.addEventListener(PRELOAD_DONE_EVENT, done);
    document.dispatchEvent(new CustomEvent(PRELOAD_START_EVENT, { detail: { id, hash, maximumPages } }));
  });
}
