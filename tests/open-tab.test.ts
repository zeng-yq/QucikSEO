import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OPEN_BACKGROUND_TAB_MESSAGE,
  openAnchorInBackground,
  openInBackgroundTab,
  registerBackgroundTabOpener,
} from '../lib/open-tab';
import { chromeMocks, sendRuntimeMessage } from './setup';

/** jsdom 的 MouseEvent 不参与默认行为判定;preventDefault 有没有被调用要靠 companion 监听器观察。 */
function clickAnchor(anchor: HTMLAnchorElement, modifiers: Partial<MouseEventInit> = {}): { defaultPrevented: boolean } {
  let defaultPrevented = false;
  anchor.addEventListener('click', (event) => { defaultPrevented = event.defaultPrevented; }, { capture: false });
  anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...modifiers }));
  return { defaultPrevented };
}

function mountAnchor(href: string): HTMLAnchorElement {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.target = '_blank';
  openAnchorInBackground(anchor);
  document.body.append(anchor);
  return anchor;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('openAnchorInBackground(面板打开链接)', () => {
  it('普通左键点击:阻止默认跳转,让 background 后台开新标签页', async () => {
    const anchor = mountAnchor('https://example.com/');
    const { defaultPrevented } = clickAnchor(anchor);
    expect(defaultPrevented).toBe(true);
    expect(chromeMocks.runtimeSendMessage).toHaveBeenCalledWith({ type: OPEN_BACKGROUND_TAB_MESSAGE, url: 'https://example.com/' });
  });

  it('修饰键点击(Ctrl/Cmd/Shift):不拦截,保留 <a> 原生行为', () => {
    for (const modifiers of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
      const anchor = mountAnchor('https://example.com/');
      const { defaultPrevented } = clickAnchor(anchor, modifiers);
      expect(defaultPrevented).toBe(false);
    }
    expect(chromeMocks.runtimeSendMessage).not.toHaveBeenCalled();
  });

  it('background 回应失败:回退为前台 window.open', async () => {
    chromeMocks.runtimeSendMessage.mockResolvedValue({ ok: false, error: '仅支持 http/https 链接' });
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const anchor = mountAnchor('javascript:alert(1)');
    clickAnchor(anchor);
    // 等一个宏任务,让后台失败回退的微任务链全部跑完
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(open).toHaveBeenCalledWith('javascript:alert(1)', '_blank', 'noopener,noreferrer');
    open.mockRestore();
  });
});

describe('openInBackgroundTab(消息发送方)', () => {
  it('background 回应 ok → 正常返回', async () => {
    chromeMocks.runtimeSendMessage.mockResolvedValue({ ok: true });
    await expect(openInBackgroundTab('https://example.com/')).resolves.toBeUndefined();
  });

  it('background 回应失败 → 抛出带原因的错误', async () => {
    chromeMocks.runtimeSendMessage.mockResolvedValue({ ok: false, error: '无效链接' });
    await expect(openInBackgroundTab('not a url')).rejects.toThrow('无效链接');
  });
});

describe('registerBackgroundTabOpener(background 侧)', () => {
  it('http/https 链接:tabs.create 且 active:false,焦点留在当前页', async () => {
    registerBackgroundTabOpener();
    expect(await sendRuntimeMessage({ type: OPEN_BACKGROUND_TAB_MESSAGE, url: 'https://example.com/path' }))
      .toEqual({ ok: true });
    expect(chromeMocks.tabsCreate).toHaveBeenCalledWith({ url: 'https://example.com/path', active: false });
  });

  it('非 http/https 链接:拒绝创建并说明原因', async () => {
    registerBackgroundTabOpener();
    const reply = await sendRuntimeMessage({ type: OPEN_BACKGROUND_TAB_MESSAGE, url: 'file:///etc/hosts' });
    expect(reply).toMatchObject({ ok: false });
    expect(chromeMocks.tabsCreate).not.toHaveBeenCalled();
  });

  it('非法链接:拒绝创建并说明原因', async () => {
    registerBackgroundTabOpener();
    const reply = await sendRuntimeMessage({ type: OPEN_BACKGROUND_TAB_MESSAGE, url: 'not a url' });
    expect(reply).toMatchObject({ ok: false });
    expect(chromeMocks.tabsCreate).not.toHaveBeenCalled();
  });

  it('其它消息不回应', async () => {
    registerBackgroundTabOpener();
    await expect(sendRuntimeMessage({ type: 'other' })).rejects.toThrow('Receiving end does not exist.');
  });
});
