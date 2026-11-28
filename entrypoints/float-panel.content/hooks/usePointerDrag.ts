import { useRef } from 'react';

/** 移动超过这个距离才算拖动,否则当作点击。 */
const DRAG_THRESHOLD = 4;

type PointerHandler = (event: React.PointerEvent<HTMLElement>) => void;

export interface PointerDragHandlers {
  onPointerDown: PointerHandler;
  onPointerMove: PointerHandler;
  onPointerUp: PointerHandler;
  onPointerCancel: PointerHandler;
}

interface PointerDragOptions {
  /** 按下后第一次真正移动时调用,适合记录起始位置。 */
  onStart: () => void;
  /** 拖动过程中调用;dx、dy 是相对按下点的累计位移。 */
  onDrag: (dx: number, dy: number) => void;
  /** 松开或取消时调用;moved 为 false 表示只是点击。 */
  onEnd: (moved: boolean) => void;
}

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
}

/**
 * 给元素加上"按住拖动"能力(指针事件 + pointer capture,鼠标和触屏通用)。
 * 回调始终取最新一次渲染的值,拖动过程中不会用到过期的闭包。
 */
export default function usePointerDrag({ onStart, onDrag, onEnd }: PointerDragOptions): PointerDragHandlers {
  const dragRef = useRef<DragSession | null>(null);
  const onStartRef = useRef(onStart);
  const onDragRef = useRef(onDrag);
  const onEndRef = useRef(onEnd);
  onStartRef.current = onStart;
  onDragRef.current = onDrag;
  onEndRef.current = onEnd;

  function onPointerDown(event: React.PointerEvent<HTMLElement>) {
    if (event.button !== 0 || dragRef.current) return;
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
      onStartRef.current();
    }
    onDragRef.current(dx, dy);
  }

  function onPointerFinish(event: React.PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    onEndRef.current(drag.moved);
  }

  return { onPointerDown, onPointerMove, onPointerUp: onPointerFinish, onPointerCancel: onPointerFinish };
}
