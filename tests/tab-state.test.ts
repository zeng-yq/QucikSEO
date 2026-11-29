import { describe, it, expect } from 'vitest';
import {
  ensureTabExpanded, isTabCollapsed, loadTabPanelStateOf, registerTabPanelStateKeeper,
  TAB_PANEL_STATE_STORAGE_KEY, toggleTabCollapse,
} from '../lib/float-panel/tab-state';
import { chromeMocks, fireTabsOnRemoved, sendRuntimeMessage } from './setup';

const GET_MESSAGE = 'quickseo:tab-state-get';
const SET_MESSAGE = 'quickseo:tab-state-set';
const CHANGED_MESSAGE = 'quickseo:tab-state-changed';
/** 未记录的默认:折叠(不打扰),位置默认。 */
const DEFAULT_STATE = { collapsed: true, panel: null, ball: null };

const storedState = async () =>
  (await chrome.storage.session.get(TAB_PANEL_STATE_STORAGE_KEY))[TAB_PANEL_STATE_STORAGE_KEY];
/** 让对账认为这些标签页还开着。 */
const liveTabs = (...tabIds: number[]) =>
  chromeMocks.tabsQuery.mockResolvedValue(tabIds.map(id => ({ id }) as chrome.tabs.Tab));
const tab7 = { tab: { id: 7 } };

describe('registerTabPanelStateKeeper(面板消息)', () => {
  it('没记过的标签页 get 回默认状态(折叠 + 默认位置),collapsedExplicit 为 false', async () => {
    registerTabPanelStateKeeper();
    expect(await sendRuntimeMessage({ type: GET_MESSAGE }, tab7))
      .toEqual({ state: DEFAULT_STATE, collapsedExplicit: false });
  });
  it('set 补丁按字段合并:折叠、面板位置、悬浮球位置互不覆盖', async () => {
    registerTabPanelStateKeeper();
    liveTabs(7);
    await sendRuntimeMessage({ type: SET_MESSAGE, patch: { collapsed: false, panel: { left: 10, top: 20 } } }, tab7);
    await sendRuntimeMessage({ type: SET_MESSAGE, patch: { ball: { left: 30, top: 40 } } }, tab7);
    expect(await storedState()).toEqual({ '7': { collapsed: false, panel: { left: 10, top: 20 }, ball: { left: 30, top: 40 } } });
    expect(await sendRuntimeMessage({ type: GET_MESSAGE }, tab7)).toEqual({
      state: { collapsed: false, panel: { left: 10, top: 20 }, ball: { left: 30, top: 40 } },
      collapsedExplicit: true,
    });
  });
  it('只拖过位置(没动过折叠)的条目:get 回默认折叠,但 collapsedExplicit 仍为 false', async () => {
    registerTabPanelStateKeeper();
    liveTabs(7);
    await sendRuntimeMessage({ type: SET_MESSAGE, patch: { ball: { left: 30, top: 40 } } }, tab7);
    const reply = await sendRuntimeMessage({ type: GET_MESSAGE }, tab7) as { collapsedExplicit: boolean };
    expect(reply.collapsedExplicit).toBe(false);
  });
  it('再展开后折叠字段显式翻成 false,位置保留', async () => {
    registerTabPanelStateKeeper();
    liveTabs(7);
    await sendRuntimeMessage({ type: SET_MESSAGE, patch: { collapsed: true, panel: { left: 10, top: 20 } } }, tab7);
    await sendRuntimeMessage({ type: SET_MESSAGE, patch: { collapsed: false } }, tab7);
    expect(await storedState()).toEqual({ '7': { collapsed: false, panel: { left: 10, top: 20 } } });
  });
  it('非法的补丁字段被忽略', async () => {
    registerTabPanelStateKeeper();
    liveTabs(7);
    await sendRuntimeMessage({ type: SET_MESSAGE, patch: { collapsed: 'yes', panel: { left: 'x', top: 2 } } }, tab7);
    expect(await storedState()).toEqual({});
  });
  it('没有标签页归属的发送方(独立窗口等):get 回默认状态', async () => {
    registerTabPanelStateKeeper();
    expect(await sendRuntimeMessage({ type: GET_MESSAGE }))
      .toEqual({ state: DEFAULT_STATE, collapsedExplicit: false });
  });
  it('其它消息不回应', async () => {
    registerTabPanelStateKeeper();
    await expect(sendRuntimeMessage({ type: 'other' }, tab7)).rejects.toThrow('Receiving end does not exist.');
  });
});

describe('toggleTabCollapse / ensureTabExpanded(background 直调)', () => {
  it('toggle 只翻转折叠字段,并把完整新状态定向通知该标签页', async () => {
    registerTabPanelStateKeeper();
    liveTabs(7);
    await sendRuntimeMessage({ type: SET_MESSAGE, patch: { panel: { left: 10, top: 20 } } }, tab7);
    chromeMocks.tabsSendMessage.mockClear();
    await toggleTabCollapse(7);
    expect(await isTabCollapsed(7)).toBe(false);
    expect(chromeMocks.tabsSendMessage).toHaveBeenCalledWith(7, {
      type: CHANGED_MESSAGE,
      state: { collapsed: false, panel: { left: 10, top: 20 }, ball: null },
    });
    await toggleTabCollapse(7);
    expect(await isTabCollapsed(7)).toBe(true);
    expect(chromeMocks.tabsSendMessage).toHaveBeenLastCalledWith(7, {
      type: CHANGED_MESSAGE,
      state: { collapsed: true, panel: { left: 10, top: 20 }, ball: null },
    });
  });
  it('ensureTabExpanded:默认折叠的标签页翻成显式展开,位置保留', async () => {
    registerTabPanelStateKeeper();
    liveTabs(7);
    await ensureTabExpanded(7);
    expect(await storedState()).toEqual({ '7': { collapsed: false } });
    await sendRuntimeMessage({ type: SET_MESSAGE, patch: { collapsed: true, ball: { left: 1, top: 2 } } }, tab7);
    await ensureTabExpanded(7);
    expect(await loadTabPanelStateOf(7)).toEqual({ collapsed: false, panel: null, ball: { left: 1, top: 2 } });
  });
  it('各标签页互不影响:折叠与位置都只落在自己的条目里', async () => {
    registerTabPanelStateKeeper();
    liveTabs(7, 8);
    await sendRuntimeMessage({ type: SET_MESSAGE, patch: { collapsed: false, panel: { left: 10, top: 20 } } }, tab7);
    await sendRuntimeMessage({ type: SET_MESSAGE, patch: { panel: { left: 30, top: 40 } } }, { tab: { id: 8 } });
    expect(await loadTabPanelStateOf(7)).toEqual({ collapsed: false, panel: { left: 10, top: 20 }, ball: null });
    expect(await loadTabPanelStateOf(8)).toEqual({ collapsed: true, panel: { left: 30, top: 40 }, ball: null });
  });
});

describe('清理与对账', () => {
  it('标签页关闭(onRemoved):条目即时清除', async () => {
    registerTabPanelStateKeeper();
    await chrome.storage.session.set({
      [TAB_PANEL_STATE_STORAGE_KEY]: { '7': { collapsed: false, panel: { left: 10, top: 20 } } },
    });
    fireTabsOnRemoved(7);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await storedState()).toEqual({});
  });
  it('写入时惰性对账:service worker 死亡窗口漏掉的残留被清掉', async () => {
    // 映射里有 1、2 两条,但 tabs.query 只看得到 1 和 3:写 3 时顺带清掉已不存在的 2,保留 1
    await chrome.storage.session.set({
      [TAB_PANEL_STATE_STORAGE_KEY]: { '1': { collapsed: false }, '2': { panel: { left: 5, top: 6 } } },
    });
    liveTabs(1, 3);
    await ensureTabExpanded(3);
    expect(await storedState()).toEqual({ '1': { collapsed: false }, '3': { collapsed: false } });
  });
});
