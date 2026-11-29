/**
 * 新站 WHOIS 查找的设置,保存在 chrome.storage.local。
 * 所有标签页和独立窗口共用同一份;保存后重新打开面板仍然生效。
 */

export const WHOIS_SETTINGS_STORAGE_KEY = 'quickseo:whois-settings';

export interface WhoisSettings {
  /** 查找今天往前几个月内注册的域名,1 到 24。 */
  months: number;
}

export const DEFAULT_WHOIS_SETTINGS: WhoisSettings = { months: 12 };

/** 校验 storage 里的原始数据,非法字段回退默认值。 */
export function normalizeWhoisSettings(value: unknown): WhoisSettings {
  const raw = typeof value === 'object' && value !== null ? (value as { months?: unknown }) : {};
  const months = raw.months;
  return {
    months: typeof months === 'number' && Number.isSafeInteger(months) && months >= 1 && months <= 24
      ? months : DEFAULT_WHOIS_SETTINGS.months,
  };
}

// 最近一次读到或写入的设置。合并保存时以它为底,避免连续保存互相覆盖。
let current: WhoisSettings = { ...DEFAULT_WHOIS_SETTINGS };

export function loadWhoisSettings(): Promise<WhoisSettings> {
  return chrome.storage.local.get(WHOIS_SETTINGS_STORAGE_KEY).then((items) => {
    current = normalizeWhoisSettings(items[WHOIS_SETTINGS_STORAGE_KEY]);
    return current;
  });
}

/** 合并保存部分字段。 */
export async function saveWhoisSettings(patch: Partial<WhoisSettings>): Promise<void> {
  current = { ...current, ...patch };
  await chrome.storage.local.set({ [WHOIS_SETTINGS_STORAGE_KEY]: current });
}

/** 同步读取当前设置(挂载后异步加载已完成;输入框值非法时作为回退)。 */
export function currentWhoisSettings(): WhoisSettings {
  return { ...current };
}
