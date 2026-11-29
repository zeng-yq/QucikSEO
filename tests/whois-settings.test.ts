import { describe, it, expect } from 'vitest';
import {
  DEFAULT_WHOIS_SETTINGS, WHOIS_SETTINGS_STORAGE_KEY,
  currentWhoisSettings, loadWhoisSettings, normalizeWhoisSettings, saveWhoisSettings,
} from '../lib/sim/whois-settings';

const stored = async () => (await chrome.storage.local.get(WHOIS_SETTINGS_STORAGE_KEY))[WHOIS_SETTINGS_STORAGE_KEY];

describe('normalizeWhoisSettings', () => {
  it('非对象或空数据 → 默认 12 个月', () => {
    expect(normalizeWhoisSettings(undefined)).toEqual(DEFAULT_WHOIS_SETTINGS);
    expect(normalizeWhoisSettings({})).toEqual(DEFAULT_WHOIS_SETTINGS);
  });

  it('越界或非整数 → 回退默认 12 个月', () => {
    expect(normalizeWhoisSettings({ months: 0 }).months).toBe(12);
    expect(normalizeWhoisSettings({ months: 25 }).months).toBe(12);
    expect(normalizeWhoisSettings({ months: 2.5 }).months).toBe(12);
    expect(normalizeWhoisSettings({ months: '8' }).months).toBe(12);
  });

  it('1 到 24 的整数原样保留', () => {
    expect(normalizeWhoisSettings({ months: 1 })).toEqual({ months: 1 });
    expect(normalizeWhoisSettings({ months: 8 })).toEqual({ months: 8 });
    expect(normalizeWhoisSettings({ months: 24 })).toEqual({ months: 24 });
  });
});

describe('load / save', () => {
  it('没有存过 → 默认值', async () => {
    expect(await loadWhoisSettings()).toEqual(DEFAULT_WHOIS_SETTINGS);
  });

  it('保存后能读回,同步读取也拿到最新值', async () => {
    await loadWhoisSettings();
    await saveWhoisSettings({ months: 8 });
    expect(await stored()).toEqual({ months: 8 });
    expect(await loadWhoisSettings()).toEqual({ months: 8 });
    expect(currentWhoisSettings()).toEqual({ months: 8 });
  });
});
