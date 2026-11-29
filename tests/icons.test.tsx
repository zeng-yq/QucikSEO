import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { IconTrophy } from '../entrypoints/float-panel.content/components/icons';

describe('icons', () => {
  it('IconTrophy 渲染一个 svg', () => {
    const { container } = render(<IconTrophy />);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });
});
