/**
 * 每个浏览器标签页独立的面板状态(折叠 + 面板/悬浮球位置),由 background 持有。
 * 各标签页互不影响;没记过的新标签页默认折叠成悬浮球,不打扰用户,
 * 只有内容脚本挂载时识别出支持页面才自动展开(见 auto-open.ts)。
 * 映射落在 chrome.storage.session(MV3 service worker 会被杀,纯内存不可靠),会话结束自动清空。
 * 条目里只存显式设置过的字段:collapsed 是三态(没设置过 = 跟随页面识别),位置只记拖过的。
 * content script 不能直接访问 session 区域,读写统一走消息;标签页归属以浏览器提供的 sender.tab.id 为准。
 * 关闭标签页即时清理;写入时顺带对账,清掉 service worker 死亡窗口期漏掉 onRemoved 的残留。
 */

import type { Point } from './geometry';

export interface TabPanelState {
  /** true 表示折叠成悬浮球;没记录过的标签页读取时回退为 true(默认折叠)。 */
  collapsed: boolean;
  /** 面板左上角;null 表示停在默认位置(右下角)。 */
  panel: Point | null;
  /** 悬浮球最近一次拖到的左上角;null 表示没拖过,折叠时贴在面板右上角。 */
  ball: Point | null;
}

export const DEFAULT_TAB_PANEL_STATE: TabPanelState = { collapsed: true, panel: null, ball: null };

export const TAB_PANEL_STATE_STORAGE_KEY = 'quickseo:tab-panel-state';

const GET_MESSAGE = 'quickseo:tab-state-get';
const SET_MESSAGE = 'quickseo:tab-state-set';
const CHANGED_MESSAGE = 'quickseo:tab-state-changed';

/** storage 里的条目:只存显式设置过的字段,全空条目删除。 */
type StateEntry = { collapsed?: boolean; panel?: Point; ball?: Point };
type StateMap = Record<string, StateEntry>;

function readPoint(value: unknown): Point | null {
  if (typeof value !== 'object' || value === null) return null;
  const { left, top } = value as Record<string, unknown>;
  return Number.isFinite(left) && Number.isFinite(top) ? { left: left as number, top: top as number } : null;
}

function normalizeEntry(value: unknown): StateEntry {
  if (typeof value !== 'object' || value === null) return {};
  const raw = value as Record<string, unknown>;
  const entry: StateEntry = {};
  if (raw.collapsed === true || raw.collapsed === false) entry.collapsed = raw.collapsed;
  const panel = readPoint(raw.panel);
  if (panel) entry.panel = panel;
  const ball = readPoint(raw.ball);
  if (ball) entry.ball = ball;
  return entry;
}

async function readStateMap(): Promise<StateMap> {
  const stored = await chrome.storage.session.get(TAB_PANEL_STATE_STORAGE_KEY);
  const value = stored[TAB_PANEL_STATE_STORAGE_KEY];
  if (typeof value !== 'object' || value === null) return {};
  const map: StateMap = {};
  for (const [tabId, entry] of Object.entries(value as Record<string, unknown>)) {
    if (/^\d+$/.test(tabId)) map[tabId] = normalizeEntry(entry);
  }
  return map;
}

async function writeStateMap(map: StateMap): Promise<void> {
  await chrome.storage.session.set({ [TAB_PANEL_STATE_STORAGE_KEY]: map });
}

/** 没设置过的字段回默认:折叠默认 true(新标签页不打扰),位置默认停靠位。 */
function stateFromEntry(entry: StateEntry): TabPanelState {
  return {
    collapsed: entry.collapsed ?? true,
    panel: entry.panel ?? null,
    ball: entry.ball ?? null,
  };
}

/** 读指定标签页的面板状态;没记过就是默认值(折叠 + 默认位置)。 */
export async function loadTabPanelStateOf(tabId: number): Promise<TabPanelState> {
  return stateFromEntry((await readStateMap())[String(tabId)] ?? {});
}

/** 读指定标签页是否折叠。 */
export async function isTabCollapsed(tabId: number): Promise<boolean> {
  return (await loadTabPanelStateOf(tabId)).collapsed;
}

/** 按补丁更新指定标签页的状态;顺带对账,清掉已不存在标签页的残留条目。 */
async function writeTabState(tabId: number, patch: Partial<TabPanelState>): Promise<void> {
  const [map, tabs] = await Promise.all([readStateMap(), chrome.tabs.query({})]);
  const liveTabIds = new Set(tabs.map(tab => tab.id).filter((id): id is number => id != null));
  for (const key of Object.keys(map)) {
    if (!liveTabIds.has(Number(key))) delete map[key];
  }
  const entry = normalizeEntry({ ...map[String(tabId)] });
  if (patch.collapsed === true || patch.collapsed === false) entry.collapsed = patch.collapsed;
  if (patch.panel) entry.panel = patch.panel;
  if (patch.ball) entry.ball = patch.ball;
  if (Object.keys(entry).length > 0) map[String(tabId)] = entry;
  else delete map[String(tabId)];
  await writeStateMap(map);
}

/** 把新状态定向通知到标签页里的面板(工具栏翻转时,面板自己不发起,不会乐观更新)。 */
async function notifyTab(tabId: number, state: TabPanelState): Promise<void> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: CHANGED_MESSAGE, state });
  } catch {
    // 面板不在(受限页面、正被注入)时无需通知
  }
}

/** 翻转指定标签页的折叠状态(工具栏图标点击用),并定向通知该标签页的面板。 */
export async function toggleTabCollapse(tabId: number): Promise<void> {
  const current = await loadTabPanelStateOf(tabId);
  const next: Partial<TabPanelState> = { collapsed: !current.collapsed };
  await writeTabState(tabId, next);
  await notifyTab(tabId, { ...current, ...next });
}

/** 确保指定标签页展开(工具栏补注入面板后用);已展开时不动。 */
export async function ensureTabExpanded(tabId: number): Promise<void> {
  const current = await loadTabPanelStateOf(tabId);
  if (!current.collapsed) return;
  await writeTabState(tabId, { collapsed: false });
}

/** background 侧:注册面板的 get/set 消息处理,以及标签页关闭时的即时清理。 */
export function registerTabPanelStateKeeper(): void {
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    const type = (message as { type?: string } | undefined)?.type;
    if (type !== GET_MESSAGE && type !== SET_MESSAGE) return;
    const tabId = sender.tab?.id;
    if (tabId == null) {
      // 独立窗口(panel.html)等没有标签页归属的发送方:始终按默认状态处理
      respond(type === GET_MESSAGE
        ? { state: DEFAULT_TAB_PANEL_STATE, collapsedExplicit: false }
        : { ok: true });
      return;
    }
    if (type === GET_MESSAGE) {
      void readStateMap().then((map) => {
        const entry = map[String(tabId)] ?? {};
        respond({ state: stateFromEntry(entry), collapsedExplicit: entry.collapsed !== undefined });
      });
      return true;
    }
    const raw = (message as { patch?: unknown }).patch;
    const patch: Partial<TabPanelState> = {};
    if (typeof raw === 'object' && raw !== null) {
      const { collapsed, panel, ball } = raw as Record<string, unknown>;
      if (collapsed === true || collapsed === false) patch.collapsed = collapsed;
      const panelPoint = readPoint(panel);
      if (panelPoint) patch.panel = panelPoint;
      const ballPoint = readPoint(ball);
      if (ballPoint) patch.ball = ballPoint;
    }
    void writeTabState(tabId, patch)
      .then(() => respond({ ok: true }))
      .catch((error: unknown) => respond({ ok: false, error: String(error) }));
    return true;
  });
  chrome.tabs.onRemoved.addListener(tabId => {
    void readStateMap().then((map) => {
      if (!(String(tabId) in map)) return;
      delete map[String(tabId)];
      return writeStateMap(map);
    }).catch((error: unknown) => console.warn('QuickSEO: 清理已关闭标签页的面板状态失败。', error));
  });
}

/**
 * 面板挂载时读取本标签页的状态。
 * collapsedExplicit 表示用户(或自动展开)是否显式设置过折叠:
 * 没设置过的标签页在支持页面由 auto-open 决定是否展开,显式折叠过则不再自动弹开。
 */
export async function loadTabPanelState(): Promise<{ state: TabPanelState; collapsedExplicit: boolean }> {
  const reply = await chrome.runtime.sendMessage({ type: GET_MESSAGE }) as
    { state?: unknown; collapsedExplicit?: unknown } | undefined;
  const state = reply?.state;
  if (typeof state !== 'object' || state === null) throw new Error('读取本标签页面板状态失败。');
  return {
    state: {
      collapsed: (state as Record<string, unknown>).collapsed === true,
      panel: readPoint((state as Record<string, unknown>).panel),
      ball: readPoint((state as Record<string, unknown>).ball),
    },
    collapsedExplicit: reply?.collapsedExplicit === true,
  };
}

/** 面板折叠/展开或拖动结束时,按补丁写入本标签页的状态。 */
export async function saveTabPanelState(patch: Partial<TabPanelState>): Promise<void> {
  const reply = await chrome.runtime.sendMessage({ type: SET_MESSAGE, patch }) as { ok?: unknown } | undefined;
  if (!reply?.ok) throw new Error('保存本标签页面板状态失败。');
}

/** 订阅本标签页面板状态的外部变化(工具栏图标翻转),返回取消订阅函数。 */
export function onTabPanelStateChanged(listener: (state: TabPanelState) => void): () => void {
  const handler = (message: unknown) => {
    if ((message as { type?: string } | undefined)?.type !== CHANGED_MESSAGE) return;
    const state = (message as { state?: unknown }).state;
    if (typeof state !== 'object' || state === null) return;
    listener({
      collapsed: (state as Record<string, unknown>).collapsed === true,
      panel: readPoint((state as Record<string, unknown>).panel),
      ball: readPoint((state as Record<string, unknown>).ball),
    });
  };
  chrome.runtime.onMessage.addListener(handler);
  return () => {
    chrome.runtime.onMessage.removeListener(handler);
  };
}
