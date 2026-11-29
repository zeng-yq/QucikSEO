import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import quickseoLogo from './assets/quickseo-logo.png';
import SideNav from './components/SideNav';
import { IconClose, IconMinus } from './components/icons';
import FavoriteSites from './pages/FavoriteSites';
import GooglePane from './pages/GooglePane';
import SimToolkit from './pages/SimToolkit';
import usePointerDrag from '@hooks/usePointerDrag';
import {
  BALL_SIZE, ballAtPanelCorner, clampRect, defaultPanelRect, offsetRect, panelAtBall, panelSize, type Rect,
} from '@lib/float-panel/geometry';
import {
  DEFAULT_PANEL_PREFS, loadPanelPrefs, onPanelPrefsChange, savePanelPrefs, type PanelPrefs,
} from '@lib/float-panel/prefs';
import { getPanelTab, onPanelTabChange, setPanelTab } from '@lib/float-panel/tab-selection';
/** floating:注入网页的悬浮面板;page:受限页面(chrome:// 等)打不开面板时使用的独立窗口。 */
export type PanelMode = 'floating' | 'page';

export default function PanelRoot({ mode = 'floating' }: { mode?: PanelMode }) {
  const floating = mode === 'floating';
  // null 表示偏好还没读完;读完之前不渲染,避免"先展开再折叠"的闪烁。
  const [prefs, setPrefs] = useState<PanelPrefs | null>(null);
  // 页签是本标签页自己的状态(其它标签页互不影响)。
  const tab = useSyncExternalStore(onPanelTabChange, getPanelTab);
  // 拖动过程中的实时位置,显示时优先于偏好里的位置;松手后写入偏好。
  const [draggedPanel, setDraggedPanel] = useState<Rect | null>(null);
  const [draggedBall, setDraggedBall] = useState<Rect | null>(null);
  // 工具定位到报表某一行时,只在当前标签页临时收起面板;不写入全局偏好,不影响其它标签页。
  const [peeking, setPeeking] = useState(false);
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  // 拖动的起点与落点:拖动过程和收尾要读最新值,state 闭包会过期,用 ref 同步。
  const panelDragStartRef = useRef<Rect | null>(null);
  const ballDragStartRef = useRef<Rect | null>(null);
  const settledPanelRef = useRef<Rect | null>(null);
  const settledBallRef = useRef<Rect | null>(null);
  // 拖动结束也会触发 click;用它吞掉"拖完那一下点击",避免悬浮球被拖动后立刻展开。
  const ballDragMovedRef = useRef(false);
  const lastCollapsedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    loadPanelPrefs()
      .then((loaded) => {
        lastCollapsedRef.current = loaded.collapsed;
        if (!cancelled) setPrefs(loaded);
      })
      .catch((error: unknown) => {
        console.warn('QuickSEO: 读取面板偏好失败,使用默认值。', error);
        if (!cancelled) setPrefs({ ...DEFAULT_PANEL_PREFS });
      });
    const unsubscribe = onPanelPrefsChange((next) => {
      // 折叠状态被别处改变(例如点了工具栏图标)时,解除当前标签页的临时收起。
      if (lastCollapsedRef.current !== next.collapsed) setPeeking(false);
      lastCollapsedRef.current = next.collapsed;
      setPrefs(next);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    // 窗口缩放后重新计算位置,面板和悬浮球都会被收回视口内。
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const panelShape = panelSize(viewport.width, viewport.height);
  const panelRect = clampRect(
    draggedPanel ?? (prefs?.panel ? { ...panelShape, ...prefs.panel } : defaultPanelRect(viewport.width, viewport.height)),
    viewport,
  );
  const ballRect = clampRect(
    draggedBall ?? (prefs?.ball ? { width: BALL_SIZE, height: BALL_SIZE, ...prefs.ball } : ballAtPanelCorner(panelRect)),
    viewport,
  );
  const hidden = floating && Boolean(prefs?.collapsed || peeking);

  function persist(patch: Partial<PanelPrefs>) {
    setPrefs((previous) => (previous ? { ...previous, ...patch } : previous));
    savePanelPrefs(patch).catch((error: unknown) => console.warn('QuickSEO: 保存面板偏好失败。', error));
  }

  const panelDrag = usePointerDrag({
    onStart: () => {
      panelDragStartRef.current = panelRect;
    },
    onDrag: (dx, dy) => {
      const start = panelDragStartRef.current;
      if (!start) return;
      const next = clampRect(offsetRect(start, dx, dy), viewport);
      settledPanelRef.current = next;
      setDraggedPanel(next);
    },
    onEnd: (moved) => {
      setDraggedPanel(null);
      const settled = settledPanelRef.current;
      settledPanelRef.current = null;
      if (moved && settled) persist({ panel: { left: settled.left, top: settled.top } });
    },
  });

  const ballDrag = usePointerDrag({
    onStart: () => {
      ballDragStartRef.current = ballRect;
      // pointercancel 不产生 click,上一次拖动的标志不能留到这次按下之后,否则首次点击被误吞
      ballDragMovedRef.current = false;
    },
    onDrag: (dx, dy) => {
      const start = ballDragStartRef.current;
      if (!start) return;
      const next = clampRect(offsetRect(start, dx, dy), viewport);
      settledBallRef.current = next;
      setDraggedBall(next);
    },
    onEnd: (moved) => {
      ballDragMovedRef.current = moved;
      setDraggedBall(null);
      const settled = settledBallRef.current;
      settledBallRef.current = null;
      if (moved && settled) persist({ ball: { left: settled.left, top: settled.top } });
    },
  });

  // 标题栏里的按钮不触发拖动。
  function handleHeaderPointerDown(event: React.PointerEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest('button')) return;
    panelDrag.onPointerDown(event);
  }

  function expandFromBall() {
    setPeeking(false);
    if (!prefs?.collapsed) return;
    // 悬浮球没被拖走时面板回到原位;拖过则让面板右上角对齐悬浮球。球的位置保留,下次折叠还在原地。
    const patch: Partial<PanelPrefs> = { collapsed: false };
    if (prefs.ball) {
      const target = panelAtBall(ballRect, viewport.width, viewport.height);
      patch.panel = { left: target.left, top: target.top };
    }
    persist(patch);
  }

  if (!prefs) return null;

  // 玻璃、圆角、投影在 global.css 的 .qs-shell 上;这里只管定位与尺寸。
  const shellStyle: React.CSSProperties = floating
    ? {
        position: 'fixed',
        zIndex: 2147483647,
        left: panelRect.left,
        top: panelRect.top,
        width: panelRect.width,
        height: panelRect.height,
      }
    : { position: 'fixed', left: 0, top: 0, width: '100%', height: '100%' };

  return (
    <>
      {floating && hidden && (
        <button
          type="button"
          className="qs-ball"
          aria-label="展开 QuickSEO"
          title="展开 QuickSEO（按住可拖动）"
          data-dragging={draggedBall ? 'true' : undefined}
          style={{ left: ballRect.left, top: ballRect.top }}
          onClick={() => {
            if (ballDragMovedRef.current) {
              ballDragMovedRef.current = false;
              return;
            }
            expandFromBall();
          }}
          {...ballDrag}
        >
          <img className="qs-ball__logo" src={quickseoLogo} alt="" />
        </button>
      )}
      <div className={floating ? 'qs-shell' : 'qs-shell qs-shell--page'} style={{ ...shellStyle, display: hidden ? 'none' : 'flex' }} aria-hidden={hidden}>
        <header
          className="qs-shell__header"
          data-draggable={floating ? 'true' : undefined}
          data-dragging={draggedPanel ? 'true' : undefined}
          {...(floating ? { ...panelDrag, onPointerDown: handleHeaderPointerDown } : {})}
        >
          <SideNav tab={tab} onChange={setPanelTab} />
          {floating ? (
            <button type="button" className="qs-shell__button" aria-label="折叠面板" title="折叠成悬浮球" onClick={() => persist({ collapsed: true })}>
              <IconMinus />
            </button>
          ) : (
            <button type="button" className="qs-shell__button" aria-label="关闭窗口" title="关闭窗口" onClick={() => window.close()}>
              <IconClose />
            </button>
          )}
        </header>
        <main className="qs-shell__body">
          {/* display 切换而非卸载,保留各页内部状态;三个页面各自撑满同一块内容区。 */}
          <div style={{ display: tab === 'sites' ? undefined : 'none', flex: 1, minHeight: 0, overflowY: 'auto' }}>
            <FavoriteSites />
          </div>
          <div style={{ display: tab === 'google' ? undefined : 'none', flex: 1, minHeight: 0 }}>
            <GooglePane />
          </div>
          <div style={{ display: tab === 'sim' ? undefined : 'none', flex: 1, minHeight: 0 }}>
            <SimToolkit onPeek={() => setPeeking(true)} />
          </div>
        </main>
      </div>
    </>
  );
}
