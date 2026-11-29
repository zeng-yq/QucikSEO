import { describe, it, expect, vi } from 'vitest';
import { PANEL_PING_MESSAGE, registerPanelPingResponder } from '../lib/float-panel/messages';
import { TAB_PANEL_STATE_STORAGE_KEY } from '../lib/float-panel/tab-state';
import { ensurePanel, handleToolbarClick, hasPanel, injectPanelIntoOpenTabs, PANEL_SCRIPT_PATH } from '../lib/float-panel/toolbar';
import { chromeMocks, sendRuntimeMessage } from './setup';

const notMounted = () => Promise.reject(new Error('Receiving end does not exist.'));
const storedState = async () => (await chrome.storage.session.get(TAB_PANEL_STATE_STORAGE_KEY))[TAB_PANEL_STATE_STORAGE_KEY];

describe('registerPanelPingResponder', () => {
  it('回应 background 的探测', async () => {
    registerPanelPingResponder();
    expect(await sendRuntimeMessage({ type: PANEL_PING_MESSAGE })).toEqual({ ok: true });
  });
  it('其它消息不回应', async () => {
    registerPanelPingResponder();
    await expect(sendRuntimeMessage({ type: 'other' })).rejects.toThrow('Receiving end does not exist.');
  });
});

describe('hasPanel', () => {
  it('面板已挂载(回复 ok) → true', async () => {
    chromeMocks.tabsSendMessage.mockImplementation(() => Promise.resolve({ ok: true }));
    expect(await hasPanel(7)).toBe(true);
    expect(chromeMocks.tabsSendMessage).toHaveBeenCalledWith(7, { type: PANEL_PING_MESSAGE });
  });
  it('没有接收方(消息被拒绝) → false', async () => {
    chromeMocks.tabsSendMessage.mockImplementation(notMounted);
    expect(await hasPanel(7)).toBe(false);
  });
});

describe('handleToolbarClick', () => {
  it('面板已存在 → 翻转本标签页的折叠状态(默认折叠的标签页翻成展开),不注入', async () => {
    chromeMocks.tabsSendMessage.mockImplementation(() => Promise.resolve({ ok: true }));
    chromeMocks.tabsQuery.mockResolvedValue([{ id: 7 }] as chrome.tabs.Tab[]);
    await handleToolbarClick(7);
    expect(await storedState()).toEqual({ '7': { collapsed: false } });
    expect(chromeMocks.executeScript).not.toHaveBeenCalled();
    expect(chromeMocks.windowsCreate).not.toHaveBeenCalled();
  });

  it('面板缺失但页面可注入 → 补注入内容脚本并确保展开(该标签页的折叠翻成显式展开)', async () => {
    let mounted = false;
    chromeMocks.tabsSendMessage.mockImplementation(() => (mounted ? Promise.resolve({ ok: true }) : notMounted()));
    chromeMocks.executeScript.mockImplementation(async () => { mounted = true; });
    chromeMocks.tabsQuery.mockResolvedValue([{ id: 7 }] as chrome.tabs.Tab[]);
    await chrome.storage.session.set({ [TAB_PANEL_STATE_STORAGE_KEY]: { '7': { collapsed: true } } });
    await handleToolbarClick(7);
    expect(chromeMocks.executeScript).toHaveBeenNthCalledWith(1, { target: { tabId: 7 }, func: expect.any(Function) });
    expect(chromeMocks.executeScript).toHaveBeenNthCalledWith(2, { target: { tabId: 7 }, files: [PANEL_SCRIPT_PATH] });
    expect(await storedState()).toEqual({ '7': { collapsed: false } });
    expect(chromeMocks.windowsCreate).not.toHaveBeenCalled();
  });

  it('页面不允许注入(新标签页等) → 打开独立窗口承载面板', async () => {
    chromeMocks.tabsSendMessage.mockImplementation(notMounted);
    await handleToolbarClick(7);
    expect(chromeMocks.windowsCreate).toHaveBeenCalledWith(expect.objectContaining({
      url: 'chrome-extension://test-extension-id/panel.html', type: 'popup',
    }));
  });
});

describe('injectPanelIntoOpenTabs', () => {
  it('给每个普通网页标签页补注入(已有面板的跳过),忽略没有 id 的标签页', async () => {
    chromeMocks.tabsQuery.mockResolvedValue([{ id: 1 }, { id: 2 }, {}] as chrome.tabs.Tab[]);
    chromeMocks.tabsSendMessage.mockImplementation((tabId: number) => (tabId === 1 ? Promise.resolve({ ok: true }) : notMounted()));
    chromeMocks.executeScript.mockResolvedValue([]);
    await injectPanelIntoOpenTabs();
    expect(chromeMocks.tabsQuery).toHaveBeenCalledWith({ url: ['http://*/*', 'https://*/*'] });
    // 只给标签页 2 补注入:先清掉可能残留的旧面板,再挂新的
    expect(chromeMocks.executeScript).toHaveBeenCalledTimes(2);
    expect(chromeMocks.executeScript).toHaveBeenNthCalledWith(1, { target: { tabId: 2 }, func: expect.any(Function) });
    expect(chromeMocks.executeScript).toHaveBeenLastCalledWith({ target: { tabId: 2 }, files: [PANEL_SCRIPT_PATH] });
  });

  it('补注入前会先清掉页面上残留的旧面板', async () => {
    chromeMocks.executeScript.mockImplementation(async () => []);
    await ensurePanel(2);
    const cleanup = chromeMocks.executeScript.mock.calls[0][0] as { func?: () => void };
    const stalePanel = document.createElement('div');
    stalePanel.id = 'quickseo-float-panel';
    document.body.append(stalePanel);
    cleanup.func?.();
    expect(document.getElementById('quickseo-float-panel')).toBeNull();
  });
});
