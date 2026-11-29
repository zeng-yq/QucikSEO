import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SideNav from '../entrypoints/float-panel.content/components/SideNav';

describe('SideNav', () => {
  it('渲染常用网站、Google、Similarweb 三个导航项,点击切换', () => {
    const onChange = vi.fn();
    render(<SideNav tab="sites" onChange={onChange} />);
    fireEvent.click(screen.getByText('Google'));
    expect(onChange).toHaveBeenCalledWith('google');
    fireEvent.click(screen.getByText('Similarweb'));
    expect(onChange).toHaveBeenCalledWith('sim');
    fireEvent.click(screen.getByText('常用网站'));
    expect(onChange).toHaveBeenCalledWith('sites');
  });

  it('当前项标记 is-active,每项带专属 logo', () => {
    const { container } = render(<SideNav tab="sim" onChange={() => {}} />);
    const items = container.querySelectorAll('.side-nav__item');
    expect(items).toHaveLength(3);
    expect(items[0].textContent).toBe('常用网站');
    expect(items[0]).not.toHaveClass('is-active');
    expect(items[1].textContent).toBe('Google');
    expect(items[1]).not.toHaveClass('is-active');
    expect(items[2].textContent).toBe('Similarweb');
    expect(items[2]).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Similarweb' })).toHaveAttribute('aria-current', 'page');
    // 每项一个独特 logo:常用网站和 Google 用线条图标(svg),Similarweb 用官方 logo(img)
    expect(items[0].querySelector('svg')).not.toBeNull();
    expect(items[1].querySelector('svg')).not.toBeNull();
    expect(items[2].querySelector('img')).not.toBeNull();
  });
});
