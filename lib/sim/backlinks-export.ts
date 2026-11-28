/**
 * 外链导出的 background 端口处理(移植自 similarweb-toolkit/background.js 后半部分)。
 * 职责:监听 'sim-backlinks-export' 端口;确认 Similarweb 原生 Excel 下载(chrome.downloads),
 * 优先使用 MAIN world 捕获的 Blob base64,回退到读取下载文件;转发给本地 Native Messaging
 * 组件(macOS Python,native/backlinks_host.py)检查 HTTP 状态并导出 CSV/JSON。
 */

import { backlinkReport, nativeExcelDownload } from './backlinks-rules';

const NATIVE_HOST_NAME = 'org.quickseo.backlinks';

let watchingDownload = false;

async function waitForNativeExcel(
  reportUrl: string,
  port: chrome.runtime.Port,
  cancelled: () => boolean,
): Promise<chrome.downloads.DownloadItem | null> {
  const started = Date.now();
  const startedAfter = new Date(started - 1).toISOString();
  const deadline = started + 120000;
  port.postMessage({ type: 'ready' });
  while (!cancelled() && Date.now() < deadline) {
    const downloads = await chrome.downloads.search({ startedAfter });
    if (cancelled()) return null;
    const workbooks = downloads.filter(item => nativeExcelDownload(item, reportUrl));
    if (workbooks.length > 1) {
      throw new Error('同时检测到多个 Similarweb Excel 下载。请单独运行一次，或手动导入对应文件。');
    }
    const item = workbooks[0];
    if (item?.state === 'interrupted') throw new Error('Similarweb 原生 Excel 下载中断，请重试。');
    if (item?.state === 'complete' && item.exists) return item;
    await new Promise(resolve => setTimeout(resolve, 750));
  }
  if (cancelled()) return null;
  throw new Error('未收到已完成的原生 Excel 下载。请检查 Similarweb 是否允许导出，以及浏览器是否在等待保存确认。');
}

interface NativeInput {
  xlsx?: string;
  workbookPath?: string;
  requireSource?: boolean;
  workbookName?: string;
}

/** 注册外链导出端口处理(仅信任 sim.3ue.co 报表页的主 frame)。 */
export function registerBacklinksExport(): void {
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== 'sim-backlinks-export' || !port.sender?.url || port.sender.frameId !== 0) return;
    const origin = new URL(port.sender.url);
    const scope = backlinkReport(origin.hash);
    if (origin.origin !== 'https://sim.3ue.co' || !scope) return;

    let nativePort: chrome.runtime.Port | null = null;
    let started = false;
    let completed = false;
    let captureTimer: ReturnType<typeof setTimeout> | undefined;
    let downloaded: { url: string; workbookName: string } | null = null;

    function fail(message: string) {
      if (completed) return;
      completed = true;
      port.postMessage({ type: 'error', message });
    }

    function processWorkbook(input: NativeInput) {
      clearTimeout(captureTimer);
      downloaded = null;
      nativePort = chrome.runtime.connectNative(NATIVE_HOST_NAME);
      nativePort.onMessage.addListener(result => {
        if (completed) return;
        if ((result as { type?: string }).type === 'done'
            || (result as { type?: string }).type === 'error') completed = true;
        port.postMessage(result);
      });
      nativePort.onDisconnect.addListener(() => {
        const error = chrome.runtime.lastError?.message;
        fail(error?.includes('not found')
          ? '本地导出组件尚未注册。请按使用说明运行安装命令后重试。'
          : `本地导出连接中断${error ? '：' + error : '，请重试。'}`);
      });
      nativePort.postMessage({ source: scope!.source, ...input });
    }

    async function accept(message: { type?: string; [key: string]: unknown }) {
      if (message?.type === 'import-workbook') {
        processWorkbook({ xlsx: message.xlsx as string, workbookName: message.workbookName as string });
        return;
      }
      if (message?.type !== 'watch-download' || !scope!.ready || message.reportUrl !== origin.href) {
        throw new Error('无法确认当前 Similarweb 外链报表，请刷新后重试。');
      }
      if (watchingDownload) throw new Error('另一个原生外链导出正在下载，请等它完成。');
      watchingDownload = true;
      let item: chrome.downloads.DownloadItem | null;
      try {
        item = await waitForNativeExcel(origin.href, port, () => completed);
      } finally {
        watchingDownload = false;
      }
      if (completed || !item) return;
      const url = [item.url, item.finalUrl].find(address => address?.startsWith('blob:'));
      port.postMessage({ type: 'downloaded', url });
      if (!url) {
        processWorkbook({ workbookPath: item.filename });
        return;
      }
      downloaded = { url, workbookName: item.filename.split('/').at(-1) ?? '' };
      captureTimer = setTimeout(() => {
        if (!completed) processWorkbook({ workbookPath: item!.filename });
      }, 7000);
    }

    port.onMessage.addListener(message => {
      const msg = message as { type?: string; url?: string; xlsx?: string };
      if (!completed && downloaded && msg?.type === 'captured-workbook'
          && msg.url === downloaded.url && typeof msg.xlsx === 'string') {
        processWorkbook({ xlsx: msg.xlsx, requireSource: true, workbookName: downloaded.workbookName });
        return;
      }
      if (started || completed) return;
      started = true;
      accept(message as { type?: string }).catch(error => fail((error as Error).message));
    });
    port.onDisconnect.addListener(() => {
      completed = true;
      clearTimeout(captureTimer);
      nativePort?.disconnect();
    });
  });
}
