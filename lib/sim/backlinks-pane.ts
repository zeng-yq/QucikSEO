/**
 * 外链站点子面板:触发 Similarweb 原生 Excel 下载/手动导入,交给本地导出组件检查(移植自
 * similarweb-toolkit/backlinks-panel.js)。与 background 的 'sim-backlinks-export' port 通信。
 */

import { backlinkReport } from './backlinks-rules';
import { BACKLINKS_CAPTURE_BYTES_EVENT, BACKLINKS_CAPTURE_READ_EVENT, BACKLINKS_CAPTURE_START_EVENT, BACKLINKS_CAPTURE_STOP_EVENT } from './events';

const sleep = () => new Promise(resolve => setTimeout(resolve, 200));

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

export interface BacklinksPane {
  onRoute(hash: string): void;
  destroy(): void;
}

export function mountBacklinks(root: ShadowRoot, copyText: (text: string) => boolean): BacklinksPane {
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

  function checkAndExport(job: BacklinksJob): chrome.runtime.Port {
    const port = chrome.runtime.connect({ name: 'sim-backlinks-export' });
    job.port = port;
    port.onMessage.addListener(message => {
      if (active !== job) return;
      if (message.type === 'workbook') {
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
      const reportUrl = location.href;
      const port = checkAndExport(job);
      port.onMessage.addListener(message => {
        if (active === job && message.type === 'ready') {
          if (location.href !== reportUrl || findExcelButton() !== button) {
            reset('Similarweb 报表或导出按钮已变化，请重试。');
            return;
          }
          status!.textContent = '正在等待 Similarweb 原生 Excel 下载…';
          document.dispatchEvent(new CustomEvent(BACKLINKS_CAPTURE_START_EVENT, { detail: job.captureId }));
          button.click();
        } else if (active === job && message.type === 'downloaded') {
          status!.textContent = '原生 Excel 已下载，正在读取来源 URL 并检查 HTTP 状态…';
          if (message.url) {
            job.downloadUrl = message.url;
          document.dispatchEvent(new CustomEvent(BACKLINKS_CAPTURE_READ_EVENT, {
            detail: { id: job.captureId, url: message.url },
          }));
          }
        }
      });
      port.postMessage({ type: 'watch-download', reportUrl });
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
      const bytes = new Uint8Array(await workbook.arrayBuffer());
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 16384) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
      }
      if (active === job) {
        checkAndExport(job).postMessage({ type: 'import-workbook', xlsx: btoa(binary), workbookName: workbook.name });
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
    if (exportPath) copy.textContent = copyText(exportPath) ? '已复制文件路径' : '重试复制路径';
  });
  copyImport.addEventListener('click', () => {
    if (importPath) copyImport.textContent = copyText(importPath) ? '已复制 JSON 路径' : '重试复制路径';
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
