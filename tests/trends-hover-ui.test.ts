import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mountHoverButton, destroyHoverButton, isHoverButton } from '../lib/trends/hover-ui';

/** 按钮渲染在宿主 div 的 shadow root 里,与页面样式隔离。 */
function findButton(): HTMLButtonElement {
  const host = document.getElementById('autoseo-trends-ask-host');
  return host?.shadowRoot?.getElementById('autoseo-trends-ask-gemini') as HTMLButtonElement;
}

describe('trends hover ui', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.stubGlobal('innerWidth', 1024);
    vi.stubGlobal('innerHeight', 768);
  });

  afterEach(() => {
    destroyHoverButton();
    vi.unstubAllGlobals();
  });

  it('mountHoverButton 创建固定定位按钮并显示;按钮在 shadow root 里且 isHoverButton 认按钮与宿主', () => {
    const anchor = document.createElement('span');
    anchor.textContent = 'apple';
    document.body.appendChild(anchor);

    const onAsk = vi.fn();
    mountHoverButton(anchor, onAsk);

    const btn = findButton();
    expect(btn).toBeInTheDocument();
    expect(btn.style.display).toBe('block');
    expect(btn.textContent).toBe('问 Gemini');
    // shadow 内的真实按钮与重定向后的宿主都被 isHoverButton 识别
    expect(isHoverButton(btn)).toBe(true);
    expect(isHoverButton(document.getElementById('autoseo-trends-ask-host'))).toBe(true);
    expect(isHoverButton(anchor)).toBe(false);
  });

  it('点击按钮触发 onAsk', () => {
    const anchor = document.createElement('span');
    document.body.appendChild(anchor);
    const onAsk = vi.fn();
    mountHoverButton(anchor, onAsk);

    findButton().click();
    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  it('destroyHoverButton 隐藏按钮', () => {
    const anchor = document.createElement('span');
    document.body.appendChild(anchor);
    mountHoverButton(anchor, () => {});

    destroyHoverButton();
    expect(findButton().style.display).toBe('none');
  });

  it('按钮默认渲染在关键词右侧', () => {
    const anchor = document.createElement('span');
    anchor.textContent = 'apple';
    document.body.appendChild(anchor);

    // 给 anchor 一个确定的可视矩形。
    const rect = { top: 100, right: 150, bottom: 120, left: 100, width: 50, height: 20 } as DOMRect;
    anchor.getBoundingClientRect = () => rect;

    mountHoverButton(anchor, () => {});
    const left = parseInt(findButton().style.left ?? '0', 10);
    expect(left).toBeGreaterThanOrEqual(rect.right);
  });
});
