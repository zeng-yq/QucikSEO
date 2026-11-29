/**
 * Google 搜索地理位置伪装 —— 核心：通过 declarativeNetRequest 注入 x-geo 头
 * (UULE 编码经纬度) + accept-language 头，让 Google 返回目标国家视角的结果。
 * 机制移植自 gslocation v3.9 genUULE()。
 * 设计：docs/superpowers/specs/2026-07-04-google-search-geo-design.md
 */

// 国家清单统一来自 lib/geo/countries.ts（与 Ahrefs 工具共用同一份）。
// GeoCode 放宽为 string，避免每新增一国都要回改此处的字面量联合。
import { COUNTRIES } from '../geo/countries';

export type GeoCode = string;

export interface GeoRegion {
  code: Exclude<GeoCode, 'OFF'>;
  label: string; // UI 显示名
  flag: string; // emoji
  gl: string; // ISO alpha-2，语义保留
  lat: number;
  lng: number;
}

/**
 * 从统一国家数据源派生；code 转大写以兼容已有 storage（'kw-tools:geo' 存大写）。
 * 原 8 国坐标不变，扩充国家详见 lib/geo/countries.ts。
 */
export const GEO_REGIONS: GeoRegion[] = COUNTRIES.map((c) => ({
  code: c.code.toUpperCase(),
  label: c.label,
  flag: c.flag,
  gl: c.code.toUpperCase(),
  lat: c.lat,
  lng: c.lng,
}));

export const DEFAULT_GEO_CODE: GeoCode = 'US';
/** 关闭伪装的偏好值（仅作字面量约定，UI 已移除切换入口）。 */
const GEO_OFF = 'OFF';

/** UULE 编码：lat/lng × 1e7 → proto-text → base64，前缀 "a "。移植自 gslocation genUULE()。 */
export function encodeXGeo(lat: number, lng: number): string {
  const latE7 = Math.floor(lat * 1e7);
  const lngE7 = Math.floor(lng * 1e7);
  const plain =
    'role: CURRENT_LOCATION\nproducer: DEVICE_LOCATION\nradius: 65000\n' +
    'latlng <\n' +
    `  latitude_e7: ${latE7}\n  longitude_e7: ${lngE7}\n>`;
  return 'a ' + btoa(plain);
}

/** code → GeoRegion；OFF / 未知 / 缺省 → null（等同关闭）。 */
export function resolveGeo(code: string | undefined): GeoRegion | null {
  if (!code || code === GEO_OFF) return null;
  return GEO_REGIONS.find((r) => r.code === code) ?? null;
}

const RULE_ID = 1;
const ACCEPT_LANG = 'en';
/**
 * 只匹配 google 主域与国别域(www.google.com、google.co.jp 等),与 isGoogleSearchPage 的域名口径一致。
 * 锚定在主机名上:urlFilter 的裸子串会误伤 URL 任意位置含 "google.com" 的第三方请求(如 ?ref=google.com)。
 */
const GOOGLE_HOST_REGEX = '^https://([a-z0-9-]+\\.)*google\\.[a-z]{2,}(\\.[a-z]{2,})?/';

/** storage key（跟随关键词工具 kw-tools:* 命名惯例）。 */
export const GEO_STORAGE_KEY = 'kw-tools:geo';

interface GeoPref {
  code: GeoCode;
  ts: number;
}

/**
 * 应用地理位置：先移除旧会话规则 + 清 UULE cookie，再写新规则。
 * 传 null = 关闭（只清不加），恢复真实位置。
 */
export async function applyGeo(region: GeoRegion | null): Promise<void> {
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE_ID] });
  await clearUuleCookies();
  if (!region) return;
  await chrome.declarativeNetRequest.updateSessionRules({
    addRules: [
      {
        id: RULE_ID,
        priority: 1,
        action: {
          type: 'modifyHeaders',
          requestHeaders: [
            { header: 'x-geo', operation: 'set', value: encodeXGeo(region.lat, region.lng) },
            { header: 'accept-language', operation: 'set', value: ACCEPT_LANG },
          ],
        },
        condition: {
          regexFilter: GOOGLE_HOST_REGEX,
          resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest', 'image', 'ping'],
        },
      },
    ],
  });
}

/**
 * 删 Google 回写的 UULE cookie。
 * domain 可能带前导 '.'（如 .google.com），去掉才能拼合法 URL（gslocation 原版此处有隐患，修正）。
 */
async function clearUuleCookies(): Promise<void> {
  const cookies = await chrome.cookies.getAll({ name: 'UULE' });
  await Promise.all(
    cookies.map((c) => {
      const host = c.domain.replace(/^\./, '');
      return chrome.cookies.remove({ name: 'UULE', url: `https://${host}${c.path}` });
    }),
  );
}

/** 读取位置偏好；空/脏 storage → 默认 US。 */
export async function getGeoPref(): Promise<{ code: GeoCode }> {
  const items = (await chrome.storage.local.get(GEO_STORAGE_KEY)) as Record<string, Partial<GeoPref> | undefined>;
  const stored = items[GEO_STORAGE_KEY]?.code;
  // 只认 OFF(历史关闭值)与国家清单里的 code;其余一律回默认,避免脏值把伪装静默关掉
  const code = typeof stored === 'string' && (stored === GEO_OFF || GEO_REGIONS.some(region => region.code === stored))
    ? stored
    : DEFAULT_GEO_CODE;
  return { code };
}
