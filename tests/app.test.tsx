import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import App from '../entrypoints/sidepanel/App';

describe('App', () => {
  it('默认显示常用网站板块：三个分组与各入口按钮都在', () => {
    render(<App />);
    expect(screen.getByText('哥飞工具箱')).toBeInTheDocument();
    expect(screen.getByText('开发引擎')).toBeInTheDocument();
    expect(screen.getByText('搜索与趋势')).toBeInTheDocument();
    expect(screen.getByText('站长工具')).toBeInTheDocument();
    expect(screen.getByText('常用榜单')).toBeInTheDocument();
    expect(screen.getByText('关键词难度')).toBeInTheDocument();
    expect(screen.getByText('Bing 搜索')).toBeInTheDocument();
    expect(screen.getByText('Wayback Machine')).toBeInTheDocument();
    expect(screen.getByText('Similarweb / Semrush')).toBeInTheDocument();
    expect(screen.getByText('Starter Story')).toBeInTheDocument();
  });

  it('切到 tmp tab 显示预留面板', () => {
    render(<App />);
    fireEvent.click(screen.getByText('tmp'));
    expect(screen.getByText('预留面板，功能开发中')).toBeInTheDocument();
  });
});
