import { describe, it, expect } from 'vitest';
import { readVolume, matchKeyword, rankKeywords, isKeywordReport } from '../lib/sim/rules';

describe('readVolume', () => {
  it.each([
    ['2K', { value: 2000, upperBound: false }],
    ['2.1K', { value: 2100, upperBound: false }],
    ['1,234', { value: 1234, upperBound: false }],
    ['3万', { value: 30000, upperBound: false }],
    ['1.5M', { value: 1500000, upperBound: false }],
    ['< 50', { value: 50, upperBound: true }],
    ['50', { value: 50, upperBound: false }],
    ['0', { value: 0, upperBound: false }],
  ])('%s → %o', (label, expected) => {
    expect(readVolume(label)).toEqual(expected);
  });

  it.each([
    ['—'], ['-'], ['N/A'], ['暂无数据'], [''], ['abc'],
  ])('%s → null', (label) => {
    expect(readVolume(label)).toBeNull();
  });
});

describe('matchKeyword', () => {
  const row = { keyword: 'ai headshot generator', kd: '-', recent: '2.1K', average: '600' };

  it('倍率达标 → 命中', () => {
    expect(matchKeyword(row, 3)).toMatchObject({ keyword: 'ai headshot generator', multiple: 3.5, lowerBound: false });
  });

  it('倍率不足 → 不命中', () => {
    expect(matchKeyword({ ...row, recent: '1K', average: '600' }, 3)).toBeNull();
  });

  it('28 天流量下限:2K 不命中 2000,2.1K 命中', () => {
    const base = { keyword: 'k', kd: '-', average: '600' };
    expect(matchKeyword({ ...base, recent: '2K' }, 3, 2000)).toBeNull();
    expect(matchKeyword({ ...base, recent: '2.1K' }, 3, 2000)).toMatchObject({ multiple: 3.5 });
  });

  it('不再按 KD 过滤:有值、缺失都一视同仁', () => {
    expect(matchKeyword({ ...row, kd: '0' }, 3)).toMatchObject({ multiple: 3.5 });
    expect(matchKeyword({ ...row, kd: '35' }, 3)).toMatchObject({ multiple: 3.5 });
    expect(matchKeyword({ ...row, kd: '暂无数据' }, 3)).toMatchObject({ multiple: 3.5 });
  });

  it('月均为 0 → multiple 为 Infinity(展示为"月均为 0")', () => {
    expect(matchKeyword({ ...row, average: '0' }, 3)).toMatchObject({ multiple: Infinity });
  });

  it('月均 "< 50" → lowerBound 标记(展示为 ≥)', () => {
    expect(matchKeyword({ ...row, average: '< 50' }, 3)).toMatchObject({ multiple: 42, lowerBound: true });
  });

  it('28 天显示 "< 50"(只有上限)时跳过该行', () => {
    expect(matchKeyword({ ...row, recent: '< 50' }, 3)).toBeNull();
  });
});

describe('rankKeywords', () => {
  it('按倍率降序,关键词去重(忽略大小写与空白,保留倍率更高者)', () => {
    const a = { keyword: 'A', kd: '-', recent: '1K', average: '500', multiple: 2, lowerBound: false };
    const b = { keyword: 'B', kd: '-', recent: '3K', average: '500', multiple: 6, lowerBound: false };
    const c = { keyword: 'C', kd: '-', recent: '2K', average: '500', multiple: 4, lowerBound: false };
    const dup = { keyword: '  b ', kd: '-', recent: '9K', average: '500', multiple: 9, lowerBound: false };
    const ranked = rankKeywords([a, b, c, dup]);
    expect(ranked).toHaveLength(3);
    expect(ranked.map(m => m.keyword.trim())).toEqual(['b', 'C', 'A']);
  });
});

describe('isKeywordReport', () => {
  it('识别 28 天关键词报表路由', () => {
    expect(isKeywordReport('#/organicsearch/pageAnalysis/website-keyword-v2/united-states/example.com/28d?x=1')).toBe(true);
    expect(isKeywordReport('#/organicsearch/pageAnalysis/website-keyword-v2/united-states/example.com/12m')).toBe(false);
    expect(isKeywordReport('#/some/other/report')).toBe(false);
  });
});
