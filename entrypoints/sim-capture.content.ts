/**
 * sim.3ue.co 页面的 MAIN world 捕获脚本(移植自 similarweb-toolkit 的
 * keyword-capture.js + excel-capture.js),必须在页面上下文运行:
 *  - hook window.fetch,捕获关键词报表 API 响应,支持按页重放做后台预读;
 *  - hook URL.createObjectURL,保住 Similarweb 原生 Excel 下载的 Blob。
 * 与 isolated world(lib/sim)通过 document CustomEvent 通信,协议见 lib/sim/events.ts。
 */

import { defineContentScript } from 'wxt/utils/define-content-script';
import {
  BACKLINKS_CAPTURE_BYTES_EVENT, BACKLINKS_CAPTURE_READ_EVENT, BACKLINKS_CAPTURE_START_EVENT, BACKLINKS_CAPTURE_STOP_EVENT,
  PRELOAD_CANCEL_EVENT, PRELOAD_DONE_EVENT, PRELOAD_PROGRESS_EVENT, PRELOAD_START_EVENT,
} from '../lib/sim/events';
import { keywordReportPattern } from '../lib/sim/rules';
// 页面级高亮样式:WXT 默认 cssInjectionMode='manifest',会自动写入 manifest 的 css 注入。
import './sim-rows.css';

interface KeywordRecord {
  Keyword?: unknown;
  Difficulty?: unknown;
  KwWindowVolume?: unknown;
  KwVolumeAverage?: unknown;
  VolumeChangeState?: unknown;
  VolumeChangePresentation?: unknown;
}

interface TablePayload {
  TotalCount?: unknown;
  Data?: { Records?: unknown };
}

const tablePath = '/widgetApi/WebsiteAnalysisV2/WebsiteAnalysis/Table';
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

function hookKeywordFetch(): void {
  const prefetchSignals = new WeakSet<AbortSignal>();
  let installed: ((input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) | null = null;
  let captured: {
    hash: string;
    url: URL;
    body: Promise<TablePayload | null>;
    fetchPage: (next: string | URL, signal: AbortSignal) => Promise<Response>;
  } | undefined;

  function observeFetch() {
    if (window.fetch === (installed as unknown as typeof window.fetch)) return;
    const fetchPage = window.fetch;
    installed = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
      const signal = init?.signal;
      const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
      const method = String(init?.method ?? (input instanceof Request ? input.method : '')).toUpperCase();
      const candidate = Boolean(href?.includes(tablePath)) && !(signal && prefetchSignals.has(signal))
        && keywordReportPattern.test(location.hash) && method === 'POST';
      // Request 形式的 body 会在下方原调用中被消费;想之后按页重放,必须先克隆。
      let replayRequest: Request | null = null;
      if (candidate && input instanceof Request) {
        try {
          replayRequest = input.clone();
        } catch {
          // body 不可克隆(已消费)时放弃重放,原调用照常进行
        }
      }
      const response = fetchPage.call(this, input as RequestInfo, init);
      if (candidate) {
        let url: URL;
        try {
          url = new URL(href, location.href);
        } catch {
          return response;
        }
        if (url.pathname === tablePath && ['https://sim.3ue.co', 'https://pro.similarweb.com'].includes(url.origin)) {
          const body = response.then(result => result.ok ? result.clone().json() as Promise<TablePayload> : null).catch(() => null);
          const originInit = init;
          captured = {
            hash: location.hash, url, body,
            fetchPage: (next, signal2) => {
              prefetchSignals.add(signal2);
              // 重放只改 URL,method/headers/body 从未消费的克隆取;每次重放再克隆一份,支持翻多页。
              const request = replayRequest ? new Request(next, replayRequest.clone()) : next;
              return fetchPage.call(window, request, { ...originInit, signal: signal2 });
            },
          };
        }
      }
      return response;
    };
    window.fetch = installed as typeof window.fetch;
  }

  function volume(value: unknown): string {
    if (!Number.isFinite(value as number)) return '-';
    return (value as number) < 50 ? '< 50' : compact.format(value as number);
  }

  function rowsFrom(data: TablePayload, page: number) {
    const records = data?.Data?.Records;
    if (!Array.isArray(records)) throw new Error('关键词报表格式无法识别。');
    return records.map(record => {
      const row = record as KeywordRecord;
      if (typeof row.Keyword !== 'string') throw new Error('关键词报表缺少关键词。');
      return {
        keyword: row.Keyword,
        kd: Number.isFinite(row.Difficulty as number) ? String(row.Difficulty) : '-',
        recent: volume(row.KwWindowVolume),
        average: volume(row.KwVolumeAverage),
        change: row.VolumeChangeState === 'New' ? 'NEW' : (row.VolumeChangePresentation || '—'),
        page,
      };
    });
  }

  function reportEvent(name: string, detail: unknown) {
    document.dispatchEvent(new CustomEvent(name, { detail }));
  }

  async function preload(job: { id: string; hash: string; maximumPages: number | null; controller: AbortController }) {
    const { id, hash, maximumPages, controller } = job;
    const signal = controller.signal;
    const check = () => {
      signal.throwIfAborted();
      if (location.hash !== hash) throw new Error('关键词报表已切换。');
    };
    const deadline = Date.now() + 15000;
    while (captured?.hash !== hash) {
      check();
      if (Date.now() >= deadline) throw new Error('尚未收到当前关键词报表。');
      await new Promise(resolve => setTimeout(resolve, 150));
    }

    const source = captured;
    const pageSize = Number(source.url.searchParams.get('pageSize'));
    const originalPage = Number(source.url.searchParams.get('page'));
    const initial = await source.body;
    check();
    if (!Number.isInteger(pageSize) || pageSize < 1 || !Number.isInteger(originalPage) || originalPage < 1
        || !Number.isInteger(initial?.TotalCount as number) || (initial!.TotalCount as number) < 1) {
      throw new Error('关键词报表暂无可预读的数据。');
    }
    // maximumPages 是面板设置里的「提取页数」;null 表示全部页
    const total = Math.ceil((initial!.TotalCount as number) / pageSize);
    const lastPage = maximumPages === null ? total : Math.min(total, maximumPages);
    const pages: ReturnType<typeof rowsFrom>[] = [];
    for (let page = 1; page <= lastPage; page++) {
      check();
      reportEvent(PRELOAD_PROGRESS_EVENT, { id, page, total: lastPage });
      let data = initial!;
      if (page !== originalPage) {
        const url = new URL(source.url.href);
        url.searchParams.set('page', String(page));
        const response = await source.fetchPage(url.href, signal);
        if (!response.ok) throw new Error(`关键词第 ${page} 页暂不可用。`);
        data = await response.json() as TablePayload;
      }
      if (data.TotalCount !== initial!.TotalCount) throw new Error('关键词报表在准备过程中发生变化。');
      pages.push(rowsFrom(data, page));
    }
    check();
    reportEvent(PRELOAD_DONE_EVENT, { id, pages });
  }

  let active: { id: string; controller: AbortController } | null = null;

  document.addEventListener(PRELOAD_START_EVENT, event => {
    const detail = (event as CustomEvent<{ id?: string; hash?: string; maximumPages?: unknown }>).detail ?? {};
    const { id, hash } = detail;
    if (typeof id !== 'string' || hash !== location.hash || !keywordReportPattern.test(hash)) return;
    const maximumPages = typeof detail.maximumPages === 'number' && Number.isSafeInteger(detail.maximumPages)
      && detail.maximumPages >= 1
      ? detail.maximumPages
      : null;
    active?.controller.abort();
    observeFetch();
    const job = { id, hash, maximumPages, controller: new AbortController() };
    active = job;
    preload(job).catch((error: unknown) => {
      // 失败原因随 DONE 事件带回 isolated world,展示在面板状态区
      if (!job.controller.signal.aborted) {
        reportEvent(PRELOAD_DONE_EVENT, {
          id, pages: null,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }).finally(() => {
      if (active === job) active = null;
    });
  });

  document.addEventListener(PRELOAD_CANCEL_EVENT, event => {
    const current = active;
    if (current && current.id === (event as CustomEvent).detail) current.controller.abort();
  });

  observeFetch();
  document.addEventListener('DOMContentLoaded', observeFetch, { once: true });
}

function hookExcelCapture(): void {
  // Keep the original Blob available even if the site's downloader revokes its URL.
  const files = new Map<string, Blob>();
  let activeUntil = 0;
  let job = '';
  const original = URL.createObjectURL;
  URL.createObjectURL = function (object: Blob | MediaSource) {
    const url = original.call(this, object);
    if (Date.now() < activeUntil && object instanceof Blob
        && object.size <= 32_000_000) {
      if (files.size >= 4) files.delete(files.keys().next().value as string);
      files.set(url, object);
    }
    return url;
  };

  document.addEventListener(BACKLINKS_CAPTURE_START_EVENT, event => {
    if (typeof (event as CustomEvent).detail !== 'string') return;
    files.clear();
    job = (event as CustomEvent).detail as string;
    activeUntil = Date.now() + 125000;
    const thisJob = job;
    setTimeout(() => {
      if (job === thisJob) {
        files.clear();
        activeUntil = 0;
      }
    }, 125000);
  });

  document.addEventListener(BACKLINKS_CAPTURE_READ_EVENT, async event => {
    const { id, url } = (event as CustomEvent<{ id?: string; url?: string }>).detail ?? {};
    if (id !== job || typeof url !== 'string' || Date.now() >= activeUntil) return;
    const workbook = files.get(url);
    files.clear();
    activeUntil = 0;
    if (!workbook) return;
    // Similarweb may label an XLSX download as text/csv. Verify the ZIP header.
    const bytes = await workbook.slice(0, 4).arrayBuffer();
    if (job !== id || bytes.byteLength !== 4 || new DataView(bytes).getUint32(0) !== 0x504b0304) return;
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      document.dispatchEvent(new CustomEvent(BACKLINKS_CAPTURE_BYTES_EVENT, {
        detail: { id, url, xlsx: (reader.result as string).split(',', 2)[1] },
      }));
    });
    reader.readAsDataURL(workbook);
  });

  document.addEventListener(BACKLINKS_CAPTURE_STOP_EVENT, event => {
    if ((event as CustomEvent).detail !== job) return;
    files.clear();
    activeUntil = 0;
  });
}

export default defineContentScript({
  matches: ['https://sim.3ue.co/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    hookKeywordFetch();
    hookExcelCapture();
  },
});
