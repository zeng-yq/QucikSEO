/**
 * 外链站点子面板:触发 Similarweb 原生 Excel 下载/手动导入,交给本地导出组件检查(移植自
 * similarweb-toolkit/backlinks-panel.js)。与 background 的 'sim-backlinks-export' port 通信。
 */

import { backlinkReport } from './backlinks-rules';
import { BACKLINKS_CAPTURE_BYTES_EVENT, BACKLINKS_CAPTURE_READ_EVENT, BACKLINKS_CAPTURE_START_EVENT, BACKLINKS_CAPTURE_STOP_EVENT } from './events';
import { appendShadowTemplate } from './shadow-template';

const sleep = () => new Promise(resolve => setTimeout(resolve, 200));

const TEMPLATE = `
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
  </div>`;

function findExcelButton(): HTMLElement | null {
  const exportControls = document.querySelectorAll(
    '[data-automation-icon-name="excel"], button[aria-label], button[title], a[download]'
  );
  const matches = new Set<HTMLElement>();
  for (const element of exportControls) {
    const label = element.getAttribute('aria-label') || (element as HTMLElement).title || '';
    if ((element as HTMLElement).dataset.automationIconName !== 'excel'
        && !/^(?:download|export)(?: (?:to|as))? excel$|^(?:导出|下载)\s*(?:为\s*)?excel$/i.test(label.trim())
        && !/\.xlsx$/i.test(element.getAttribute('download') || '')) continue;
    const control = element.closest<HTMLElement>('button, a, [role="button"]');
    if (control?.getClientRects().length && !control.matches(':disabled,[aria-disabled="true"],[data-automation-button-disabled="true"],[data-automation-button-loading="true"]')) {
      matches.add(control);
    }
  }
  if (matches.size === 1) return [...matches][0];
  const tableControls = [...matches].filter(control => control.closest('.table-container'));
  return tableControls.length === 1 ? tableControls[0] : null;
}

async function waitForExcel(check: () => void): Promise<HTMLElement> {
  const deadline = Date.now() + 14000;
  while (Date.now() < deadline) {
    check();
    const button = findExcelButton();
    if (button) return button;
    await sleep();
  }
  throw new Error('Similarweb 当前报表未提供可用的 Excel 导出按钮。请确认报表有数据，或导入已下载的原生 Excel。');
}

interface BacklinksJob {
  hash: string;
  source?: string;
  opening?: boolean;
  port?: chrome.runtime.Port | null;
  captureId?: string;
  downloadUrl?: string;
}

/** 下载流程专属的上下文:用于「报表/按钮已变化」校验与捕获事件的派发。 */
interface BacklinksDownload {
  button: HTMLElement;
  reportUrl: string;
  captureId: string;
}

export interface BacklinksPane {
  onRoute(hash: string): void;
  destroy(): void;
}

export function mountBacklinks(root: ShadowRoot, copyText: (text: string) => Promise<boolean>): BacklinksPane {
  appendShadowTemplate(root, TEMPLATE);
  const get = (id: string) => root.getElementById(id)!;
  const getButton = (id: string) => root.getElementById(id) as HTMLButtonElement;
  const run = getButton('backlinks-run');
  const stop = getButton('backlinks-stop');
  const status = get('backlinks-status');
  const copy = getButton('backlinks-copy');
  const copyImport = getButton('backlinks-copy-import');
  const choose = getButton('backlinks-import');
  const file = get('backlinks-file') as HTMLInputElement;
  let active: BacklinksJob | null = null;
  let exportPath = '';
  let importPath = '';

  function reset(output = '') {
    const job = active;
    active = null;
    if (job?.captureId) document.dispatchEvent(new CustomEvent(BACKLINKS_CAPTURE_STOP_EVENT, { detail: job.captureId }));
    job?.port?.disconnect();
    run.disabled = false;
    choose.disabled = false;
    stop.hidden = true;
    exportPath = '';
    importPath = '';
    copyImport.hidden = true;
    copyImport.textContent = '复制 JSON 路径';
    copy.hidden = true;
    copy.textContent = '复制文件路径';
    status!.textContent = output || '下载 Similarweb 原始 Excel，逐条检测来源页并导出 CSV 和 JSON。';
  }

  /** 连接本地导出组件;全部消息走同一个监听器,download 上下文只在下载流程传入。 */
  function connectExportPort(job: BacklinksJob, download?: BacklinksDownload): chrome.runtime.Port {
    const port = chrome.runtime.connect({ name: 'sim-backlinks-export' });
    job.port = port;
    port.onMessage.addListener(message => {
      if (active !== job) return;
      if (message.type === 'ready') {
        if (!download) return;
        if (location.href !== download.reportUrl || findExcelButton() !== download.button) {
          reset('Similarweb 报表或导出按钮已变化，请重试。');
          return;
        }
        status!.textContent = '正在等待 Similarweb 原生 Excel 下载…';
        document.dispatchEvent(new CustomEvent(BACKLINKS_CAPTURE_START_EVENT, { detail: download.captureId }));
        download.button.click();
      } else if (message.type === 'downloaded') {
        if (!download || !message.url) return;
        status!.textContent = '原生 Excel 已下载，正在读取来源 URL 并检查 HTTP 状态…';
        job.downloadUrl = message.url;
        document.dispatchEvent(new CustomEvent(BACKLINKS_CAPTURE_READ_EVENT, {
          detail: { id: download.captureId, url: message.url },
        }));
      } else if (message.type === 'workbook') {
        status!.textContent = `原始 Excel ${message.rows} 条 · 去重后 ${message.total} 个来源 URL，正在检查 HTTP 状态…`;
      } else if (message.type === 'progress') {
        status!.textContent = `已检查 ${message.checked}/${message.total} 个来源 URL，${message.passed} 个返回 200。`;
      } else if (message.type === 'done') {
        const summary = `原始 Excel ${message.rows} 条 · 去重后 ${message.total} 个来源 URL · ${message.passed} 个 HTTP 200。`;
        reset(summary + '\n' + '已导出到「下载 / Similarweb Backlinks」。');
        exportPath = message.path;
        copy.hidden = false;
        if (message.importPath) {
          importPath = message.importPath;
          copyImport.hidden = false;
        }
      } else if (message.type === 'error') {
        reset(message.message);
      }
    });
    port.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError?.message;
      if (active === job) reset(error || '本地导出连接已断开，请重试。');
    });
    return port;
  }

  async function start() {
    if (active) return;
    let scope = backlinkReport(location.hash);
    if (!scope) return;
    reset();
    const job: BacklinksJob = { hash: scope.href, source: scope.source, opening: !scope.ready, port: null };
    active = job;
    run.disabled = true;
    choose.disabled = true;
    stop.hidden = false;
    status!.textContent = '正在查找 Similarweb 的 Excel 导出按钮…';
    const check = () => {
      if (active !== job || location.hash !== job.hash) throw new Error('报表已切换。');
    };
    try {
      if (!scope.ready) {
        location.hash = scope.href;
        await sleep();
        if (active !== job) return;
        scope = backlinkReport(location.hash);
        if (!scope?.ready) throw new Error('无法打开反向链接报表。');
        job.hash = scope.href;
      }
      const button = await waitForExcel(check);
      job.opening = false;
      job.captureId = crypto.randomUUID();
      const download: BacklinksDownload = { button, reportUrl: location.href, captureId: job.captureId };
      connectExportPort(job, download).postMessage({ type: 'watch-download', reportUrl: download.reportUrl });
    } catch (error) {
      if (active === job) reset((error as Error).message);
    }
  }

  choose.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const workbook = file.files?.[0];
    file.value = '';
    const scope = backlinkReport(location.hash);
    if (!workbook || !scope || active) return;
    if (workbook.size > 2_000_000) {
      reset('Excel 文件超过 2 MB。请缩小报表范围再导出。');
      return;
    }
    reset();
    const job: BacklinksJob = { hash: location.hash, port: null };
    active = job;
    run.disabled = true;
    choose.disabled = true;
    stop.hidden = false;
    status!.textContent = '正在读取 Similarweb Excel 报表…';
    try {
      // 与 sim-capture.content.ts 同型:readAsDataURL 得到 base64,免手写字节循环
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.addEventListener('load', () => resolve(reader.result as string));
        reader.addEventListener('error', () => reject(reader.error ?? new Error('读取 Excel 文件失败。')));
        reader.readAsDataURL(workbook);
      });
      if (active === job) {
        connectExportPort(job).postMessage({
          type: 'import-workbook', xlsx: dataUrl.split(',', 2)[1], workbookName: workbook.name,
        });
      }
    } catch (error) {
      if (active === job) reset((error as Error).message);
    }
  });

  run.addEventListener('click', start);
  const onCaptureBytes = (event: Event) => {
    const { id, url, xlsx } = (event as CustomEvent<{ id?: string; url?: string; xlsx?: string }>).detail ?? {};
    if (active?.captureId && active.captureId === id && active.downloadUrl === url && typeof xlsx === 'string') {
      active.port?.postMessage({ type: 'captured-workbook', url, xlsx });
    }
  };
  document.addEventListener(BACKLINKS_CAPTURE_BYTES_EVENT, onCaptureBytes);
  stop.addEventListener('click', () => reset('已停止本次提取。'));
  copy.addEventListener('click', () => {
    if (exportPath) void copyText(exportPath).then(ok => {
      copy.textContent = ok ? '已复制文件路径' : '重试复制路径';
    });
  });
  copyImport.addEventListener('click', () => {
    if (importPath) void copyText(importPath).then(ok => {
      copyImport.textContent = ok ? '已复制 JSON 路径' : '重试复制路径';
    });
  });
  reset();
  return {
    onRoute(hash: string) {
      const target = backlinkReport(hash);
      if (active?.opening && target?.ready && target.source === active.source) {
        active.hash = hash;
        return;
      }
      if (active?.hash !== hash) reset();
    },
    destroy() {
      document.removeEventListener(BACKLINKS_CAPTURE_BYTES_EVENT, onCaptureBytes);
      reset();
    },
  };
}
