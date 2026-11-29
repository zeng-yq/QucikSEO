/**
 * 关键词报表筛选规则(纯函数,移植自 similarweb-toolkit/rules.js)。
 * 语义说明:
 *  - 月均显示 "< 50" 时按 50 计算可确认的最低倍率,结果标记 lowerBound(展示为 "≥")。
 */

export interface KeywordRowInput {
  keyword: string;
  kd: string;
  recent: string;
  average: string;
  change?: string;
  page?: number;
  serpHref?: string | null;
}

export interface KeywordMatch extends KeywordRowInput {
  multiple: number;
  lowerBound: boolean;
}

export interface Volume {
  value: number;
  upperBound: boolean;
}

const volumeScales: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, '千': 1e3, '万': 1e4, '亿': 1e8 };

/** 把报表里的搜索量文本("2.1K"、"< 50"、"1,234"、"3万"…)解析成数值;无法解析返回 null。 */
export function readVolume(label: string): Volume | null {
  const text = label.trim().replace(/\s/g, '').toLowerCase();
  const match = /^(<|＜)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?([kmb千万亿])?$/.exec(text);
  if (!match) return null;
  const [, lessThan, whole, fraction = '', unit] = match;
  const value = Number(whole.replaceAll(',', '') + fraction) * (volumeScales[unit ?? ''] ?? 1);
  return Number.isFinite(value) && (!lessThan || value > 0)
    ? { value, upperBound: Boolean(lessThan) }
    : null;
}

/** 判断一行是否命中"新词"条件:28 天流量下限 + 倍率阈值。 */
export function matchKeyword(
  row: KeywordRowInput,
  threshold: number,
  minimumRecent = 0,
): KeywordMatch | null {
  if (!row.keyword) return null;
  const recent = readVolume(row.recent);
  const average = readVolume(row.average);
  if (!recent || !average || recent.upperBound || recent.value <= minimumRecent) return null;
  const multiple = average.value === 0 ? Infinity : recent.value / average.value;
  return multiple >= threshold ? { ...row, multiple, lowerBound: average.upperBound } : null;
}

/** 按倍率降序(同倍率按 28 天流量降序),再按关键词去重(忽略大小写与多余空白)。 */
export function rankKeywords(matches: KeywordMatch[]): KeywordMatch[] {
  const sorted = [...matches].sort((a, b) => {
    if (a.multiple !== b.multiple) return a.multiple > b.multiple ? -1 : 1;
    return (readVolume(b.recent)?.value ?? 0) - (readVolume(a.recent)?.value ?? 0);
  });
  const unique = new Map<string, KeywordMatch>();
  for (const match of sorted) {
    const key = match.keyword.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!unique.has(key)) unique.set(key, match);
  }
  return [...unique.values()];
}

/** 网站的关键词报表(28 天)路由形态;isKeywordReport 与 MAIN world 捕获脚本共用这一份。 */
export const keywordReportPattern = /^#\/organicsearch\/pageAnalysis\/website-keyword-v2\/[^/?]+\/[^/?]+\/28d(?:\?|$)/i;

/** 当前路由是否为网站的 28 天关键词报表。 */
export function isKeywordReport(hash: string): boolean {
  return keywordReportPattern.test(hash);
}
