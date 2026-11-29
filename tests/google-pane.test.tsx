import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import GooglePane from '../entrypoints/float-panel.content/pages/GooglePane';

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('GooglePane', () => {
  it('非 Google 搜索结果页:渲染提示与「打开 Google 搜索」链接,不挂载原生面板', () => {
    // jsdom 默认地址不是 Google 搜索页
    render(<GooglePane />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('当前页面不是 Google 搜索结果页');
    const link = screen.getByRole('link', { name: '打开 Google 搜索' });
    expect(link).toHaveAttribute('href', 'https://www.google.com/');
    expect(link).toHaveAttribute('target', '_blank');
    // 原生面板未挂载:没有嵌套 shadow 宿主
    expect(screen.queryByTestId('google-pane-host')).not.toBeInTheDocument();
  });

  it('站内导航到搜索结果页后自动挂载原生面板', async () => {
    // 从 Google 首页出发,面板只显示提示
    vi.stubGlobal('location', new URL('https://www.google.com/'));
    render(<GooglePane />);
    expect(screen.queryByTestId('google-pane-host')).not.toBeInTheDocument();
    // 搜索后进入 /search(SPA 站内导航):地址变化应驱动重渲染并挂载原生面板
    vi.stubGlobal('location', new URL('https://www.google.com/search?q=seo'));
    window.dispatchEvent(new PopStateEvent('popstate'));
    await waitFor(() => expect(screen.getByTestId('google-pane-host')).toBeInTheDocument());
  });
});
