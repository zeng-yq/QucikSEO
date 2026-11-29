import { afterEach, describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import GooglePane from '../entrypoints/float-panel.content/pages/GooglePane';

afterEach(() => {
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
});
