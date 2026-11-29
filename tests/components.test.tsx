import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Button from '../entrypoints/float-panel.content/components/Button';

describe('Button', () => {
  it('渲染子节点并响应点击', () => {
    let clicked = false;
    render(<Button onClick={() => (clicked = true)}>开始</Button>);
    fireEvent.click(screen.getByText('开始'));
    expect(clicked).toBe(true);
  });
});
