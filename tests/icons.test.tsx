import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { Logo, IconSettings, IconChevron, IconTrophy } from '../entrypoints/sidepanel/components/icons';

describe('icons', () => {
  const all = { Logo, IconSettings, IconChevron, IconTrophy };
  for (const [name, Comp] of Object.entries(all)) {
    it(`${name} 渲染一个 svg`, () => {
      const { container } = render(<Comp />);
      expect(container.querySelector('svg')).toBeInTheDocument();
    });
  }
  it('Logo 接受 size', () => {
    const { container } = render(<Logo size={24} />);
    expect(container.querySelector('svg')?.getAttribute('width')).toBe('24');
  });
});
