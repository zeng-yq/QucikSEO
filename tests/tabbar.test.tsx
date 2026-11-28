// tests/tabbar.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import TabBar from '../entrypoints/sidepanel/components/TabBar';

describe('TabBar', () => {
  it('渲染两个 tab（常用网站 / tmp），点击切换', () => {
    const onChange = vi.fn();
    render(<TabBar tab="sites" onChange={onChange} />);
    fireEvent.click(screen.getByText('tmp'));
    expect(onChange).toHaveBeenCalledWith('tmp');
  });
  it('当前 tab 标记 is-active，非激活 tab 不带 is-active', () => {
    const { container } = render(<TabBar tab="tmp" onChange={() => {}} />);
    const active = container.querySelector('.tab.is-active');
    expect(active?.textContent).toBe('tmp');
    // 消极断言：只有一个 tab 带 is-active，另一个（常用网站）不带
    expect(container.querySelectorAll('.tab.is-active')).toHaveLength(1);
    const inactive = container.querySelector('.tab:not(.is-active)');
    expect(inactive?.textContent).toBe('常用网站');
  });
});
