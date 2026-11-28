import { describe, it, expect } from 'vitest';
import {
  DEFAULT_EXTRACTION_SETTINGS, EXTRACTION_SETTINGS_STORAGE_KEY,
  loadExtractionSettings, normalizeExtractionSettings, saveExtractionSettings,
} from '../lib/sim/extraction-settings';

const stored = async () => (await chrome.storage.local.get(EXTRACTION_SETTINGS_STORAGE_KEY))[EXTRACTION_SETTINGS_STORAGE_KEY];

describe('normalizeExtractionSettings', () => {
  it('非对象或空数据 → 默认值(倍率 3、流量不限、前 3 页)', () => {
    expect(normalizeExtractionSettings(undefined)).toEqual(DEFAULT_EXTRACTION_SETTINGS);
    expect(normalizeExtractionSettings({})).toEqual(DEFAULT_EXTRACTION_SETTINGS);
  });

  it('非法字段逐个回退默认值', () => {
    expect(normalizeExtractionSettings({ threshold: 1, minimumRecent: -5, maximumPages: 0 }))
      .toEqual(DEFAULT_EXTRACTION_SETTINGS);
    expect(normalizeExtractionSettings({ threshold: 'x', minimumRecent: 2.5, maximumPages: '全部' }))
      .toEqual(DEFAULT_EXTRACTION_SETTINGS);
  });

  it('合法字段原样保留;不限流量和全部页用 null', () => {
    expect(normalizeExtractionSettings({ threshold: 2.5, minimumRecent: 1000, maximumPages: 10 }))
      .toEqual({ threshold: 2.5, minimumRecent: 1000, maximumPages: 10 });
    expect(normalizeExtractionSettings({ minimumRecent: null, maximumPages: null }))
      .toEqual({ ...DEFAULT_EXTRACTION_SETTINGS, minimumRecent: null, maximumPages: null });
  });
});

describe('load / save', () => {
  it('没有存过 → 默认值', async () => {
    expect(await loadExtractionSettings()).toEqual(DEFAULT_EXTRACTION_SETTINGS);
  });

  it('保存后能读回;部分字段合并保存', async () => {
    await loadExtractionSettings();
    await saveExtractionSettings({ maximumPages: 5 });
    expect(await stored()).toEqual({ ...DEFAULT_EXTRACTION_SETTINGS, maximumPages: 5 });
    await saveExtractionSettings({ threshold: 2 });
    expect(await loadExtractionSettings()).toEqual({ threshold: 2, minimumRecent: null, maximumPages: 5 });
  });
});
