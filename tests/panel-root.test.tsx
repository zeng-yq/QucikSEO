import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import PanelRoot from '../entrypoints/float-panel.content/PanelRoot';
import { DEFAULT_PANEL_PREFS, PANEL_PREFS_STORAGE_KEY } from '../lib/float-panel/prefs';
import { setPanelTab } from '../lib/float-panel/tab-selection';
import { chromeMocks } from './setup';

// Similarweb 工具箱内部是独立的 shadow DOM,另有测试覆盖;这里只关心它对"临时收起面板"的调用。
vi.mock('../entrypoints/float-panel.content/pages/SimToolkit', () => ({
  default: ({ onPeek }: { onPeek: () => void }) => (
    <button type="button" onClick={onPeek}>模拟工具定位</button>
  ),
}));

beforeAll(() => {
  // jsdom 未实现 Pointer Capture,拖动测试前补 no-op mock。
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

afterAll(() => {
  vi.restoreAllMocks();
});

/** 偏好保存是「读最新值→合并→写回」的异步串行链;断言前先等一拍让写入落地。 */
const storedPrefs = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  return (await chrome.storage.local.get(PANEL_PREFS_STORAGE_KEY))[PANEL_PREFS_STORAGE_KEY];
};
const shell = (container: HTMLElement) => container.querySelector<HTMLElement>('.qs-shell')!;
const ball = () => screen.getByLabelText('展开 QuickSEO');

/** jsdom 默认视口 1024×768:默认停靠的面板左上角在 (612,106),悬浮球贴在它的右上角 (958,106)。 */
const DEFAULT_PANEL_LEFT = 1024 - 390 - 22;
const DEFAULT_PANEL_TOP = 768 - 640 - 22;

function drag(element: Element, from: { x: number; y: number }, to: { x: number; y: number }) {
  fireEvent.pointerDown(element, { button: 0, pointerId: 7, clientX: from.x, clientY: from.y });
  fireEvent.pointerMove(element, { pointerId: 7, clientX: to.x, clientY: to.y });
  fireEvent.pointerUp(element, { pointerId: 7, clientX: to.x, clientY: to.y });
}

describe('PanelRoot(悬浮面板)', () => {
  it('默认展开:面板可见,没有悬浮球', async () => {
    const { container } = render(<PanelRoot />);
    expect(await screen.findByRole('button', { name: '常用网站' })).toBeInTheDocument();
    expect(shell(container).style.display).toBe('flex');
    expect(screen.queryByLabelText('展开 QuickSEO')).not.toBeInTheDocument();
  });

  it('点击折叠:收成悬浮球,并写入全局偏好', async () => {
    const { container } = render(<PanelRoot />);
    await screen.findByRole('button', { name: '常用网站' });
    fireEvent.click(screen.getByLabelText('折叠面板'));
    expect(shell(container).style.display).toBe('none');
    expect(ball()).toBeInTheDocument();
    expect(await storedPrefs()).toMatchObject({ collapsed: true });
  });

  it('点击悬浮球重新展开', async () => {
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true } });
    render(<PanelRoot />);
    fireEvent.click(await screen.findByLabelText('展开 QuickSEO'));
    await waitFor(() => expect(shell(document.body).style.display).toBe('flex'));
    expect(await storedPrefs()).toMatchObject({ collapsed: false });
  });

  it('其它标签页折叠或展开,本页同步变化', async () => {
    const { container } = render(<PanelRoot />);
    await screen.findByRole('button', { name: '常用网站' });
    await act(async () => {
      await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true } });
    });
    expect(await screen.findByLabelText('展开 QuickSEO')).toBeInTheDocument();
    await act(async () => {
      await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS } });
    });
    await waitFor(() => expect(shell(container).style.display).toBe('flex'));
  });

  it('拖动悬浮球:保存新位置,拖完的那一下点击不会误展开', async () => {
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true } });
    render(<PanelRoot />);
    const button = await screen.findByLabelText('展开 QuickSEO');
    expect(button.style.left).toBe(`${DEFAULT_PANEL_LEFT + 390 - 44}px`);
    expect(button.style.top).toBe(`${DEFAULT_PANEL_TOP}px`);

    drag(button, { x: 980, y: 120 }, { x: 780, y: 160 });
    fireEvent.click(button);
    await waitFor(() => expect(ball().style.left).toBe(`${DEFAULT_PANEL_LEFT + 390 - 44 - 200}px`));
    expect(ball().style.top).toBe(`${DEFAULT_PANEL_TOP + 40}px`);
    expect(await storedPrefs()).toMatchObject({ collapsed: true, ball: { left: 758, top: 146 } });
  });

  it('悬浮球只轻微移动:仍当作点击,正常展开', async () => {
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true } });
    render(<PanelRoot />);
    const button = await screen.findByLabelText('展开 QuickSEO');
    drag(button, { x: 980, y: 120 }, { x: 982, y: 121 });
    fireEvent.click(button);
    await waitFor(() => expect(shell(document.body).style.display).toBe('flex'));
    expect(await storedPrefs()).toMatchObject({ collapsed: false });
  });

  it('拖走悬浮球再展开:面板右上角对齐悬浮球,球的位置保留', async () => {
    await chrome.storage.local.set({
      [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true, ball: { left: 758, top: 146 } },
    });
    render(<PanelRoot />);
    fireEvent.click(await screen.findByLabelText('展开 QuickSEO'));
    // 面板高 640,在 768 高的视口里最多到 top=120(留 8px 边距),所以 146 被收回
    expect(await storedPrefs()).toMatchObject({ collapsed: false, ball: { left: 758, top: 146 }, panel: { left: 758 + 44 - 390, top: 120 } });
    await waitFor(() => expect(shell(document.body).style.display).toBe('flex'));
    expect(shell(document.body).style.left).toBe('412px');
  });

  it('拖走悬浮球,展开再折叠:球回到拖动后的位置,而不是面板角上', async () => {
    await chrome.storage.local.set({
      [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true, ball: { left: 758, top: 146 } },
    });
    render(<PanelRoot />);
    fireEvent.click(await screen.findByLabelText('展开 QuickSEO'));
    await waitFor(() => expect(shell(document.body).style.display).toBe('flex'));
    fireEvent.click(screen.getByLabelText('折叠面板'));
    await waitFor(() => expect(ball()).toBeInTheDocument());
    expect(ball().style.left).toBe('758px');
    expect(ball().style.top).toBe('146px');
    expect(await storedPrefs()).toMatchObject({ collapsed: true, ball: { left: 758, top: 146 } });
  });

  it('拖动面板:保存位置;折叠后悬浮球贴在面板右上角', async () => {
    const { container } = render(<PanelRoot />);
    await screen.findByRole('button', { name: '常用网站' });
    drag(container.querySelector('.qs-shell__header')!, { x: 700, y: 120 }, { x: 600, y: 70 });
    expect(await storedPrefs()).toMatchObject({ panel: { left: DEFAULT_PANEL_LEFT - 100, top: DEFAULT_PANEL_TOP - 50 } });
    expect(shell(container).style.left).toBe(`${DEFAULT_PANEL_LEFT - 100}px`);

    fireEvent.click(screen.getByLabelText('折叠面板'));
    await waitFor(() => expect(ball()).toBeInTheDocument());
    expect(ball().style.left).toBe(`${DEFAULT_PANEL_LEFT - 100 + 390 - 44}px`);
    expect(ball().style.top).toBe(`${DEFAULT_PANEL_TOP - 50}px`);
  });

  it('窗口缩放后位置被收回视口内', async () => {
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, panel: { left: 612, top: 106 } } });
    const { container } = render(<PanelRoot />);
    await screen.findByRole('button', { name: '常用网站' });
    Object.defineProperty(window, 'innerWidth', { value: 600, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true });
    fireEvent(window, new Event('resize'));
    // 视口 600×500:面板 390×456,贴右下角并留 8px 边距
    await waitFor(() => expect(shell(container).style.left).toBe('202px'));
    expect(shell(container).style.top).toBe('36px');
    expect(shell(container).style.height).toBe('456px');
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true });
  });

  it('工具需要看到报表行时:只在本标签页临时收起,不写入全局偏好', async () => {
    const { container } = render(<PanelRoot />);
    await screen.findByRole('button', { name: '常用网站' });
    fireEvent.click(screen.getByText('模拟工具定位'));
    expect(await screen.findByLabelText('展开 QuickSEO')).toBeInTheDocument();
    expect(shell(container).style.display).toBe('none');
    // 从没写过全局偏好(展开是默认值),说明临时收起没有落盘
    expect(await storedPrefs()).toBeUndefined();
    fireEvent.click(screen.getByLabelText('展开 QuickSEO'));
    await waitFor(() => expect(shell(container).style.display).toBe('flex'));
  });

  it('页签由本标签页各自记忆:切换不写全局偏好', async () => {
    setPanelTab('sim');
    render(<PanelRoot />);
    await screen.findByRole('button', { name: '常用网站' });
    expect(screen.getByRole('button', { name: 'Similarweb' })).toHaveClass('is-active');
    fireEvent.click(screen.getByRole('button', { name: '常用网站' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '常用网站' })).toHaveClass('is-active'));
    // 页签选择只在本标签页内存里,不落盘
    expect(await storedPrefs()).toBeUndefined();
    setPanelTab('sites');
  });
});

describe('PanelRoot(受限页面时的独立窗口)', () => {
  it('铺满窗口、始终展开,关闭按钮调用 window.close', async () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => {});
    await chrome.storage.local.set({ [PANEL_PREFS_STORAGE_KEY]: { ...DEFAULT_PANEL_PREFS, collapsed: true } });
    const { container } = render(<PanelRoot mode="page" />);
    await screen.findByRole('button', { name: '常用网站' });
    expect(shell(container).style.display).toBe('flex');
    expect(shell(container).style.width).toBe('100%');
    expect(screen.queryByLabelText('展开 QuickSEO')).not.toBeInTheDocument();
    expect(container.querySelector('.qs-shell__header')).not.toHaveAttribute('data-draggable');
    fireEvent.click(screen.getByLabelText('关闭窗口'));
    expect(close).toHaveBeenCalledTimes(1);
    close.mockRestore();
  });
});
