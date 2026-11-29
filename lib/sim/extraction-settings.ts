/**
 * 新词提取的设置,保存在 chrome.storage.local。
 * 所有标签页和独立窗口共用同一份;保存后重新打开面板仍然生效。
 */

import { createStoredPref } from '../stored-pref';

export const EXTRACTION_SETTINGS_STORAGE_KEY = 'quickseo:extraction-settings';

export interface ExtractionSettings {
  /** 28 天搜索量至少为月均的这个倍数。 */
  threshold: number;
  /** 28 天流量下限;null 表示不限。 */
  minimumRecent: number | null;
  /** 只提取报表的前几页;null 表示全部页。上限取决于报表的总页数。 */
  maximumPages: number | null;
}

export const DEFAULT_EXTRACTION_SETTINGS: ExtractionSettings = { threshold: 3, minimumRecent: null, maximumPages: 3 };

/** 计数字段:null 是合法值(不限/全部页);缺失、非整数或小于 1 时回退默认值。 */
function readCount(value: unknown, fallback: number | null): number | null {
  if (value === null) return null;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 ? value : fallback;
}

/** 校验 storage 里的原始数据,非法字段回退默认值。 */
export function normalizeExtractionSettings(value: unknown): ExtractionSettings {
  if (typeof value !== 'object' || value === null) return { ...DEFAULT_EXTRACTION_SETTINGS };
  const raw = value as Record<string, unknown>;
  const threshold = typeof raw.threshold === 'number' && Number.isFinite(raw.threshold) && raw.threshold > 1
    ? raw.threshold
    : DEFAULT_EXTRACTION_SETTINGS.threshold;
  return {
    threshold,
    minimumRecent: readCount(raw.minimumRecent, DEFAULT_EXTRACTION_SETTINGS.minimumRecent),
    maximumPages: readCount(raw.maximumPages, DEFAULT_EXTRACTION_SETTINGS.maximumPages),
  };
}

const pref = createStoredPref(EXTRACTION_SETTINGS_STORAGE_KEY, normalizeExtractionSettings, DEFAULT_EXTRACTION_SETTINGS);

export function loadExtractionSettings(): Promise<ExtractionSettings> {
  return pref.load();
}

/** 合并保存部分字段:以 storage 最新值为底,合并结果再过一遍 normalize。 */
export function saveExtractionSettings(patch: Partial<ExtractionSettings>): Promise<void> {
  return pref.save(patch);
}
