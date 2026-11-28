/** 悬浮面板与悬浮球的尺寸和定位计算(纯函数)。 */

/** 默认停靠在右下角时,面板距视口边缘的距离。 */
export const PANEL_GAP = 22;
/** 拖动时面板/悬浮球与视口边缘保持的最小距离。 */
export const VIEWPORT_MARGIN = 8;
export const BALL_SIZE = 44;

export interface Point {
  left: number;
  top: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Point, Size {}

/** 面板尺寸:最大 390×640;小窗口下两侧各留 PANEL_GAP。 */
export function panelSize(viewportWidth: number, viewportHeight: number): Size {
  return {
    width: Math.min(390, viewportWidth - PANEL_GAP * 2),
    height: Math.min(640, viewportHeight - PANEL_GAP * 2),
  };
}

/** 把矩形限制在视口内(四周留 margin);视口放不下时贴左上角。 */
export function clampRect(rect: Rect, viewport: Size, margin: number = VIEWPORT_MARGIN): Rect {
  const maxLeft = Math.max(margin, viewport.width - rect.width - margin);
  const maxTop = Math.max(margin, viewport.height - rect.height - margin);
  return {
    ...rect,
    left: Math.min(Math.max(rect.left, margin), maxLeft),
    top: Math.min(Math.max(rect.top, margin), maxTop),
  };
}

/** 默认停靠位置:右下角,四周留 PANEL_GAP。 */
export function defaultPanelRect(viewportWidth: number, viewportHeight: number): Rect {
  const size = panelSize(viewportWidth, viewportHeight);
  return { ...size, left: viewportWidth - size.width - PANEL_GAP, top: viewportHeight - size.height - PANEL_GAP };
}

/** 折叠时悬浮球的位置:右上角与面板右上角重合,也就是折叠按钮所在的地方。 */
export function ballAtPanelCorner(panel: Rect): Rect {
  return { left: panel.left + panel.width - BALL_SIZE, top: panel.top, width: BALL_SIZE, height: BALL_SIZE };
}

/** 从悬浮球展开:面板右上角对齐悬浮球右上角,并保持在视口内。 */
export function panelAtBall(ball: Rect, viewportWidth: number, viewportHeight: number): Rect {
  const size = panelSize(viewportWidth, viewportHeight);
  const target = { ...size, left: ball.left + ball.width - size.width, top: ball.top };
  return clampRect(target, { width: viewportWidth, height: viewportHeight });
}

/** 从 rect 原点整体平移 (dx, dy)。 */
export function offsetRect(rect: Rect, dx: number, dy: number): Rect {
  return { ...rect, left: rect.left + dx, top: rect.top + dy };
}
