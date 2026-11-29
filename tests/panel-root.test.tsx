import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import PanelRoot from '../entrypoints/float-panel.content/PanelRoot';
import type { TabPanelState } from '../lib/float-panel/tab-state';
import { setPanelTab } from '../lib/float-panel/tab-selection';
import { chromeMocks, sendTabMessage } from './setup';

beforeAll(() => {
  // jsdom 未实现 Pointer Capture,拖动测试前补 no-op mock。
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

afterAll(() => {
  vi.restoreAllMocks();
});

const shell = (container: HTMLElement) => container.querySelector<HTMLElement>('.qs-shell')!;
const ball = () => screen.getByLabelText('展开 QuickSEO');

/** 模拟 background 对本标签页面板状态 get 消息的回应;面板的 set 消息一律回 ok。 */
function mockTabState(state: Partial<TabPanelState>): void {
  const full: TabPanelState = { collapsed: false, panel: null, ball: null, ...state };
  chromeMocks.runtimeSendMessage.mockImplementation((message: unknown) => {
    const type = (message as { type?: string })?.type;
    if (type === 'quickseo:tab-state-get') return Promise.resolve({ state: full, collapsedExplicit: true });
    return Promise.resolve({ ok: true });
  });
}

/** 面板发送过的「写本标签页面板状态」补丁。 */
const sentPatches = () =>
  chromeMocks.runtimeSendMessage.mock.calls
    .filter(([message]) => (message as { type?: string })?.type === 'quickseo:tab-state-set')
    .map(([message]) => (message as { patch?: Partial<TabPanelState> }).patch);

/** jsdom 默认视口 1024×768:默认停靠的面板左上角在 (612,106),悬浮球贴在它的右上角 (958,106)。 */
const DEFAULT_PANEL_LEFT = 1024 - 390 - 22;
const DEFAULT_PANEL_TOP = 768 - 640 - 22;

function drag(element: Element, from: { x: number; y: number }, to: { x: number; y: number }) {
  fireEvent.pointerDown(element, { button: 0, pointerId: 7, clientX: from.x, clientY: from.y });
  fireEvent.pointerMove(element, { pointerId: 7, clientX: to.x, clientY: to.y });
  fireEvent.pointerUp(element, { pointerId: 7, clientX: to.x, clientY: to.y });
}

describe('PanelRoot(悬浮面板)', () => {
  it('折叠状态(expanded):面板可见,没有悬浮球', async () => {
    mockTabState({ collapsed: false });
    const { container } = render(<PanelRoot />);
    expect(await screen.findByRole('button', { name: '常用网站' })).toBeInTheDocument();
    expect(shell(container).style.display).toBe('flex');
    expect(screen.queryByLabelText('展开 QuickSEO')).not.toBeInTheDocument();
  });

  it('未记录的新标签页:默认折叠成悬浮球,不打扰用户', async () => {
    chromeMocks.runtimeSendMessage.mockResolvedValue({
      state: { collapsed: true, panel: null, ball: null },
      collapsedExplicit: false,
    });
    const { container } = render(<PanelRoot />);
    expect(await screen.findByLabelText('展开 QuickSEO')).toBeInTheDocument();
    expect(shell(container).style.display).toBe('none');
  });

  it('点击折叠:收成悬浮球,折叠状态只写进本标签页', async () => {
    mockTabState({});
    const { container } = render(<PanelRoot />);
    await screen.findByRole('button', { name: '常用网站' });
    fireEvent.click(screen.getByLabelText('折叠面板'));
    expect(shell(container).style.display).toBe('none');
    expect(ball()).toBeInTheDocument();
    expect(sentPatches()).toContainEqual({ collapsed: true });
  });

  it('点击悬浮球重新展开,写入本标签页状态', async () => {
    mockTabState({ collapsed: true });
    render(<PanelRoot />);
    fireEvent.click(await screen.findByLabelText('展开 QuickSEO'));
    await waitFor(() => expect(shell(document.body).style.display).toBe('flex'));
    expect(sentPatches()).toContainEqual({ collapsed: false });
  });

  it('工具栏图标翻转(background 定向通知):本页面板跟随变化', async () => {
    mockTabState({});
    const { container } = render(<PanelRoot />);
    await screen.findByRole('button', { name: '常用网站' });
    act(() => {
      sendTabMessage({ type: 'quickseo:tab-state-changed', state: { collapsed: true, panel: null, ball: null } });
    });
    expect(await screen.findByLabelText('展开 QuickSEO')).toBeInTheDocument();
    expect(shell(container).style.display).toBe('none');
    act(() => {
      sendTabMessage({ type: 'quickseo:tab-state-changed', state: { collapsed: false, panel: null, ball: null } });
    });
    await waitFor(() => expect(shell(container).style.display).toBe('flex'));
  });

  it('拖动悬浮球:保存本标签页位置,拖完的那一下点击不会误展开', async () => {
    mockTabState({ collapsed: true });
    render(<PanelRoot />);
    const button = await screen.findByLabelText('展开 QuickSEO');
    expect(button.style.left).toBe(`${DEFAULT_PANEL_LEFT + 390 - 44}px`);
    expect(button.style.top).toBe(`${DEFAULT_PANEL_TOP}px`);

    drag(button, { x: 980, y: 120 }, { x: 780, y: 160 });
    fireEvent.click(button);
    await waitFor(() => expect(ball().style.left).toBe(`${DEFAULT_PANEL_LEFT + 390 - 44 - 200}px`));
    expect(ball().style.top).toBe(`${DEFAULT_PANEL_TOP + 40}px`);
    expect(sentPatches()).toContainEqual({ ball: { left: 758, top: 146 } });
  });

  it('悬浮球只轻微移动:仍当作点击,正常展开', async () => {
    mockTabState({ collapsed: true });
    render(<PanelRoot />);
    const button = await screen.findByLabelText('展开 QuickSEO');
    drag(button, { x: 980, y: 120 }, { x: 982, y: 121 });
    fireEvent.click(button);
    await waitFor(() => expect(shell(document.body).style.display).toBe('flex'));
  });

  it('拖走悬浮球再展开:面板右上角对齐悬浮球,球的位置保留', async () => {
    mockTabState({ collapsed: true, ball: { left: 758, top: 146 } });
    render(<PanelRoot />);
    fireEvent.click(await screen.findByLabelText('展开 QuickSEO'));
    await waitFor(() => expect(shell(document.body).style.display).toBe('flex'));
    // 面板高 640,在 768 高的视口里最多到 top=120(留 8px 边距),所以 146 被收回
    expect(shell(document.body).style.left).toBe('412px');
    expect(sentPatches()).toContainEqual({ collapsed: false, panel: { left: 758 + 44 - 390, top: 120 } });
  });

  it('拖走悬浮球,展开再折叠:球回到拖动后的位置,而不是面板角上', async () => {
    mockTabState({ collapsed: true, ball: { left: 758, top: 146 } });
    render(<PanelRoot />);
    fireEvent.click(await screen.findByLabelText('展开 QuickSEO'));
    await waitFor(() => expect(shell(document.body).style.display).toBe('flex'));
    fireEvent.click(screen.getByLabelText('折叠面板'));
    await waitFor(() => expect(ball()).toBeInTheDocument());
    expect(ball().style.left).toBe('758px');
    expect(ball().style.top).toBe('146px');
  });

  it('拖动面板:保存本标签页位置;折叠后悬浮球贴在面板右上角', async () => {
    mockTabState({});
    const { container } = render(<PanelRoot />);
    await screen.findByRole('button', { name: '常用网站' });
    drag(container.querySelector('.qs-shell__header')!, { x: 700, y: 120 }, { x: 600, y: 70 });
    expect(sentPatches()).toContainEqual({ panel: { left: DEFAULT_PANEL_LEFT - 100, top: DEFAULT_PANEL_TOP - 50 } });
    expect(shell(container).style.left).toBe(`${DEFAULT_PANEL_LEFT - 100}px`);

    fireEvent.click(screen.getByLabelText('折叠面板'));
    await waitFor(() => expect(ball()).toBeInTheDocument());
    expect(ball().style.left).toBe(`${DEFAULT_PANEL_LEFT - 100 + 390 - 44}px`);
    expect(ball().style.top).toBe(`${DEFAULT_PANEL_TOP - 50}px`);
  });

  it('窗口缩放后位置被收回视口内', async () => {
    mockTabState({ panel: { left: 612, top: 106 } });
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

  it('页签由本标签页各自记忆:切换不写面板状态', async () => {
    mockTabState({});
    setPanelTab('sim');
    render(<PanelRoot />);
    await screen.findByRole('button', { name: '常用网站' });
    expect(screen.getByRole('button', { name: 'Similarweb' })).toHaveClass('is-active');
    fireEvent.click(screen.getByRole('button', { name: '常用网站' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '常用网站' })).toHaveClass('is-active'));
    // 页签选择只在本标签页内存里,没有触发任何状态写入
    expect(sentPatches()).toHaveLength(0);
    setPanelTab('sites');
  });
});

describe('PanelRoot(受限页面时的独立窗口)', () => {
  it('铺满窗口、始终展开,关闭按钮调用 window.close', async () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => {});
    render(<PanelRoot mode="page" />);
    await screen.findByRole('button', { name: '常用网站' });
    expect(shell(document.body).style.display).toBe('flex');
    expect(shell(document.body).style.width).toBe('100%');
    expect(screen.queryByLabelText('展开 QuickSEO')).not.toBeInTheDocument();
    expect(document.body.querySelector('.qs-shell__header')).not.toHaveAttribute('data-draggable');
    fireEvent.click(screen.getByLabelText('关闭窗口'));
    expect(close).toHaveBeenCalledTimes(1);
    close.mockRestore();
  });
});
