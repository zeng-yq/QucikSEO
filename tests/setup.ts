import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// jsdom 不实现 innerText(渲染后的可见文本)。lib/sim 在真实浏览器里靠它读报表单元格,
// 测试里退化为 textContent。
if (typeof HTMLElement !== 'undefined' && !('innerText' in HTMLElement.prototype)) {
  Object.defineProperty(HTMLElement.prototype, 'innerText', {
    configurable: true,
    get(this: HTMLElement) { return this.textContent; },
    set(this: HTMLElement, value: string) { this.textContent = value; },
  });
}

// jsdom 不实现 Element.prototype.scrollIntoView，LogPanel 等自动滚动组件的 useEffect 会调用它。
// polyfill 为 no-op，保证渲染不抛错。
if (typeof Element !== 'undefined' && typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = function scrollIntoView() { /* no-op for jsdom */ };
}

// chrome.storage.local 内存实现（兼容 callback 与 Promise 两种调用风格）
const memStore = new Map<string, unknown>();

// storage.onChanged 监听器（与 memStore 同作用域，便于 resetChromeMock 清理）
const onChangedListeners: Array<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void> = [];

const fireOnChanged = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => {
  for (const cb of onChangedListeners) {
    try { cb(changes as never, area); } catch { /* listener 容错 */ }
  }
};

const storageArea = {
  get(keys: string | string[] | null | object, cb?: (items: Record<string, unknown>) => void) {
    const out: Record<string, unknown> = {};
    const keyList = keys == null ? [...memStore.keys()] : Array.isArray(keys) ? keys : typeof keys === 'object' ? Object.keys(keys) : [keys];
    for (const k of keyList) if (memStore.has(k)) out[k] = memStore.get(k);
    const result = out;
    cb?.(result);
    return Promise.resolve(result);
  },
  set(items: Record<string, unknown>, cb?: () => void) {
    const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
    for (const [k, v] of Object.entries(items)) {
      changes[k] = { oldValue: memStore.get(k), newValue: v };
      memStore.set(k, v);
    }
    cb?.();
    fireOnChanged(changes, 'local');
    return Promise.resolve();
  },
  remove(keys: string | string[], cb?: () => void) {
    const keyList = Array.isArray(keys) ? keys : [keys];
    const changes: Record<string, { oldValue?: unknown; newValue: undefined }> = {};
    for (const k of keyList) { changes[k] = { oldValue: memStore.get(k), newValue: undefined }; memStore.delete(k); }
    cb?.();
    fireOnChanged(changes, 'local');
    return Promise.resolve();
  },
  clear(cb?: () => void) { memStore.clear(); cb?.(); return Promise.resolve(); },
};

// 可配置的 chrome API mock。默认值模拟"页面里面板未挂载且不允许注入";
// 各用例通过导出的 chromeMocks 覆盖行为(见 resetChromeMock)。
export const chromeMocks = {
  tabsSendMessage: vi.fn<(tabId: number, message: unknown) => Promise<unknown>>(),
  tabsQuery: vi.fn<() => Promise<chrome.tabs.Tab[]>>(),
  tabsCreate: vi.fn<(createData: chrome.tabs.CreateProperties) => Promise<chrome.tabs.Tab>>(),
  executeScript: vi.fn<(injection: chrome.scripting.ScriptInjection<unknown[], unknown>) => Promise<unknown>>(),
  windowsCreate: vi.fn<(createData: chrome.windows.CreateData) => Promise<chrome.windows.Window>>(),
  runtimeSendMessage: vi.fn<(message: unknown) => Promise<unknown>>(),
};

// 每个测试前重置 storage、监听器与可配置的 mock，避免用例间污染
function resetChromeMock() {
  memStore.clear();
  onChangedListeners.length = 0;
  runtimeMessageListeners.length = 0;
  tabsOnRemovedListeners.length = 0;
  chromeMocks.tabsSendMessage.mockReset().mockImplementation(() => Promise.reject(new Error('Receiving end does not exist.')));
  chromeMocks.tabsQuery.mockReset().mockResolvedValue([]);
  chromeMocks.tabsCreate.mockReset().mockResolvedValue({ id: 99 } as chrome.tabs.Tab);
  chromeMocks.executeScript.mockReset().mockRejectedValue(new Error('Cannot access a chrome:// URL'));
  chromeMocks.windowsCreate.mockReset().mockResolvedValue({ id: 1 } as chrome.windows.Window);
  chromeMocks.runtimeSendMessage.mockReset().mockResolvedValue({ ok: true });
}

// runtime.onMessage 监听器（内容脚本在挂载后注册，测试需真实派发并收集回应）
type RuntimeMessageListener = (message: unknown, sender: unknown, sendResponse: (response?: unknown) => void) => void;
const runtimeMessageListeners: RuntimeMessageListener[] = [];

// tabs.onRemoved 监听器（background 注册；测试里手动触发，模拟标签页关闭）
type TabsOnRemovedListener = (tabId: number, removeInfo: unknown) => void;
const tabsOnRemovedListeners: TabsOnRemovedListener[] = [];

/** 模拟向内容脚本发送运行时消息；监听器同步或异步回应都接受,无人回应时像真实 API 一样拒绝。 */
export function sendRuntimeMessage(message: unknown, sender: unknown = {}): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let responded = false;
    for (const cb of [...runtimeMessageListeners]) {
      cb(message, sender, (response) => {
        responded = true;
        resolve(response);
      });
    }
    // 异步回应(监听器返回 true 稍后 respond)发生在微任务里,等一拍再判定无人回应
    setTimeout(() => {
      if (!responded) reject(new Error('Receiving end does not exist.'));
    }, 0);
  });
}

/** 模拟 background 用 tabs.sendMessage 定向发给本标签页内容脚本的消息(无需回应)。 */
export function sendTabMessage(message: unknown): void {
  for (const cb of [...runtimeMessageListeners]) {
    cb(message, { tab: { id: 1 } }, () => {});
  }
}

/** 模拟指定标签页被关闭,触发 background 的 onRemoved 监听器。 */
export function fireTabsOnRemoved(tabId: number): void {
  for (const cb of [...tabsOnRemovedListeners]) cb(tabId, { windowId: 1, isWindowClosing: false });
}

const chromeMock = {
  storage: {
    local: storageArea,
    session: storageArea,
    onChanged: {
      addListener: (cb: (changes: Record<string, chrome.storage.StorageChange>, area: string) => void) => { onChangedListeners.push(cb); },
      removeListener: (cb: (changes: Record<string, chrome.storage.StorageChange>, area: string) => void) => {
        const i = onChangedListeners.indexOf(cb);
        if (i >= 0) onChangedListeners.splice(i, 1);
      },
      hasListener: () => false,
    },
  },
  runtime: {
    id: 'test-extension-id',
    onMessage: {
      addListener: (cb: RuntimeMessageListener) => { runtimeMessageListeners.push(cb); },
      removeListener: (cb: RuntimeMessageListener) => {
        const i = runtimeMessageListeners.indexOf(cb);
        if (i >= 0) runtimeMessageListeners.splice(i, 1);
      },
      hasListener: () => false,
    },
    connect: () => ({ postMessage: () => {}, onMessage: { addListener: () => {} }, onDisconnect: { addListener: () => {} }, disconnect: () => {} }),
    sendMessage: chromeMocks.runtimeSendMessage,
    getURL: (path: string) => 'chrome-extension://test-extension-id' + path,
  },
  tabs: {
    create: chromeMocks.tabsCreate,
    query: chromeMocks.tabsQuery,
    remove: () => Promise.resolve(),
    sendMessage: chromeMocks.tabsSendMessage,
    onRemoved: {
      addListener: (cb: TabsOnRemovedListener) => { tabsOnRemovedListeners.push(cb); },
      removeListener: (cb: TabsOnRemovedListener) => {
        const i = tabsOnRemovedListeners.indexOf(cb);
        if (i >= 0) tabsOnRemovedListeners.splice(i, 1);
      },
      hasListener: () => false,
    },
  },
  scripting: { executeScript: chromeMocks.executeScript },
  windows: { create: chromeMocks.windowsCreate },
  debugger: { attach: () => Promise.resolve(), detach: () => Promise.resolve(), sendCommand: () => Promise.resolve({}) },
  sidePanel: { setPanelBehavior: () => Promise.resolve() },
};

Object.defineProperty(globalThis, 'chrome', { value: chromeMock, writable: true, configurable: true });

// 每个测试前重置 storage，避免用例间污染
beforeEach(() => { resetChromeMock(); });

export { resetChromeMock };
