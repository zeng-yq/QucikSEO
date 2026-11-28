import { describe, it, expect } from 'vitest';
import { normalizeDomain, registrationDate, isWithinMonths, isSerpReport } from '../lib/sim/whois-rules';

describe('normalizeDomain', () => {
  it.each([
    ['Example.COM', 'example.com'],
    ['  example.com. ', 'example.com'],
    ['sub.example.co.uk', 'sub.example.co.uk'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeDomain(input)).toBe(expected);
  });

  it.each([
    [''], ['example'], ['example .com'], ['http://example.com'], ['-bad.com'], ['a'.repeat(64) + '.com'], [123], [null],
  ])('%p → null', (input) => {
    expect(normalizeDomain(input)).toBeNull();
  });
});

describe('registrationDate', () => {
  const domain = 'example.com';

  it('取最早的 registration 事件日期', () => {
    const record = {
      ldhName: 'example.com',
      events: [
        { eventAction: 'registration', eventDate: '2024-03-05T10:00:00Z' },
        { eventAction: 'registration', eventDate: '2023-11-02T00:00:00Z' },
        { eventAction: 'last changed', eventDate: '2020-01-01T00:00:00Z' },
      ],
    };
    expect(registrationDate(record, domain)).toBe('2023-11-02');
  });

  it('记录域名不匹配 / 无事件 / 无注册事件 → null', () => {
    expect(registrationDate({ ldhName: 'other.com', events: [] }, domain)).toBeNull();
    expect(registrationDate({ ldhName: 'example.com' }, domain)).toBeNull();
    expect(registrationDate({ ldhName: 'example.com', events: [{ eventAction: 'expiration' }] }, domain)).toBeNull();
    expect(registrationDate(null, domain)).toBeNull();
  });
});

describe('isWithinMonths', () => {
  it('2026-11-28 往前 12 个月的边界', () => {
    expect(isWithinMonths('2025-11-28', 12, '2026-11-28')).toBe(true);
    expect(isWithinMonths('2025-11-27', 12, '2026-11-28')).toBe(false);
    expect(isWithinMonths('2026-11-28', 12, '2026-11-28')).toBe(true);
    // 未来日期不算
    expect(isWithinMonths('2026-12-01', 12, '2026-11-28')).toBe(false);
  });

  it('按自然月推算(1 个月:2026-10-28 之后)', () => {
    expect(isWithinMonths('2026-10-28', 1, '2026-11-28')).toBe(true);
    expect(isWithinMonths('2026-10-27', 1, '2026-11-28')).toBe(false);
  });

  it('非法日期 → false', () => {
    expect(isWithinMonths('2026-02-30', 12, '2026-11-28')).toBe(false);
    expect(isWithinMonths('bad', 12, '2026-11-28')).toBe(false);
  });
});

describe('isSerpReport', () => {
  it('识别 SERP 市场参与者报表路由', () => {
    expect(isSerpReport('#/digitalsuite/acquisition/keyword/organic/search/united-states/example.com/keywordAnalysis_2?x=1')).toBe(true);
    expect(isSerpReport('#/digitalsuite/acquisition/keyword/organic/search/united-states/example.com/otherReport')).toBe(false);
  });
});
