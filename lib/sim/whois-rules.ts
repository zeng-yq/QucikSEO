/**
 * 域名归一化与 RDAP 注册日期规则(纯函数,移植自 similarweb-toolkit/whois-rules.js)。
 */

/** 归一化域名(小写、去尾部点、校验标签合法性);非法输入返回 null。 */
export function normalizeDomain(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const label = input.trim().replace(/\.$/, '');
  if (/[\s:/@?#%\\]/u.test(label)) return null;
  try {
    const host = new URL('https://' + label).hostname.replace(/\.$/, '');
    const parts = host.split('.');
    const validLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
    return host.length <= 253 && parts.length >= 2 && /[a-z]/.test(parts.at(-1) ?? '')
      && parts.every(part => validLabel.test(part)) ? host : null;
  } catch {
    return null;
  }
}

function isDate(day: string | null | undefined): day is string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) return false;
  const value = new Date(day + 'T00:00:00Z');
  return Number.isFinite(value.valueOf()) && value.toISOString().slice(0, 10) === day;
}

interface RdapEvent {
  eventAction?: string;
  eventDate?: string;
}

interface RdapRecord {
  ldhName?: string;
  unicodeName?: string;
  events?: RdapEvent[];
}

/** 从 RDAP 记录里取最早的注册日期(YYYY-MM-DD);记录不匹配或无注册事件返回 null。 */
export function registrationDate(record: RdapRecord | null | undefined, domain: string): string | null {
  if (normalizeDomain(record?.ldhName ?? record?.unicodeName) !== domain || !Array.isArray(record?.events)) return null;
  const dates = record.events
    .filter(event => event?.eventAction === 'registration')
    .map(event => event.eventDate)
    .filter(date => typeof date === 'string' && isDate(date.slice(0, 10)) && Number.isFinite(Date.parse(date)))
    .map(date => (date as string).slice(0, 10))
    .sort();
  return dates[0] ?? null;
}

/** day 是否在今天(含)往前 months 个自然月内;按浏览器本地日历推算月度截止日。 */
export function isWithinMonths(day: string, months: number, today: string): boolean {
  if (!isDate(day) || !isDate(today) || day > today) return false;
  const cutoff = new Date(today + 'T00:00:00Z');
  const dayOfMonth = cutoff.getUTCDate();
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months + 1);
  cutoff.setUTCDate(0);
  cutoff.setUTCDate(Math.min(dayOfMonth, cutoff.getUTCDate()));
  return day >= cutoff.toISOString().slice(0, 10);
}

/** 当前路由是否为关键词的 SERP 市场参与者报表。 */
export function isSerpReport(hash: string): boolean {
  return /^#\/digitalsuite\/acquisition\/keyword\/organic\/search\/[^/?]+\/[^/?]+\/keywordAnalysis_2(?:\?|$)/i.test(hash);
}
