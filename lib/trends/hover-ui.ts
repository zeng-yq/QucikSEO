/**
 * Google Trends 页面悬浮按钮。
 *
 * 在关键词元素右侧渲染一个固定定位的小按钮，点击后调用 onAsk。
 * 按钮放在挂在 body 上的宿主 div 的 shadow root 里,与页面全局样式互相隔离;
 * 事件冒泡出 shadow 会重定向到宿主,isHoverButton 同时认宿主与按钮本身。
 */

const HOST_ID = 'autoseo-trends-ask-host';
const BUTTON_ID = 'autoseo-trends-ask-gemini';
const GAP = 6;

function findButton(): HTMLButtonElement | null {
  const host = document.getElementById(HOST_ID);
  return (host?.shadowRoot?.getElementById(BUTTON_ID) ?? null) as HTMLButtonElement | null;
}

function createButton(): HTMLButtonElement {
  const existing = findButton();
  if (existing) return existing;

  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; }
    button { position: fixed; z-index: 2147483647; padding: 4px 10px;
      font: 600 12px/1.4 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
      color: #fff; background: #4285F4; border: none; border-radius: 6px;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.18); cursor: pointer; white-space: nowrap; display: none; }`;
  const btn = document.createElement('button');
  btn.id = BUTTON_ID;
  btn.type = 'button';
  btn.textContent = '问 Gemini';

  // 悬停在按钮上时保持显示
  btn.addEventListener('mouseenter', () => {
    btn.style.display = 'block';
  });
  btn.addEventListener('mouseleave', destroyHoverButton);

  shadow.append(style, btn);
  document.body.append(host);
  return btn;
}

export function mountHoverButton(anchor: HTMLElement, onAsk: () => void): void {
  const btn = createButton();
  btn.onclick = (e) => {
    e.stopPropagation();
    e.preventDefault();
    onAsk();
  };

  const rect = anchor.getBoundingClientRect();
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  // 先显示按钮才能拿到真实尺寸，但用 visibility:hidden 避免在错误位置闪烁。
  btn.style.display = 'block';
  btn.style.visibility = 'hidden';
  const btnWidth = btn.offsetWidth || 72;
  const btnHeight = btn.offsetHeight || 24;

  // 默认放在关键词右侧（fixed 定位使用视口坐标，不带 scroll 偏移）。
  let left = rect.right + GAP;
  let top = rect.top;

  // 如果右侧空间不足，放到左侧
  if (left + btnWidth > viewportWidth) {
    left = rect.left - btnWidth - GAP;
  }

  // 如果底部空间不足，向上微调
  if (top + btnHeight > viewportHeight) {
    top = rect.bottom - btnHeight;
  }

  btn.style.left = `${left}px`;
  btn.style.top = `${top}px`;
  btn.style.visibility = 'visible';
}

export function destroyHoverButton(): void {
  const btn = findButton();
  if (btn) {
    btn.style.display = 'none';
    btn.onclick = null;
  }
}

export function isHoverButton(el: unknown): boolean {
  if (!(el instanceof HTMLElement)) return false;
  // shadow 外的事件目标会重定向到宿主;shadow 内拿到的是按钮本身
  return el.id === HOST_ID || el === findButton();
}
