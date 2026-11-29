/**
 * RDAP 域名注册日期查询(background,移植自 similarweb-toolkit/background.js 前半部分)。
 * 流程:IANA bootstrap 目录(dns.json)按后缀找到注册局 RDAP 端点 → 查询 domain/<domain>
 * → 取最早 registration 事件日期。带内存缓存、并发去重与 429 限流退避。
 */

import { normalizeDomain, registrationDate, isSerpReport } from './whois-rules';
import { isGoogleSearchPage } from '../google/rules';

// IANA bootstrap 目录里只信任这些注册局端点;与 wxt.config.ts 的 host_permissions 保持同步。
const RDAP_HOST_ORIGINS = new Set([
  'https://data.iana.org',
  'https://pubapi.registry.google',
  'https://rdap.ca.fury.ca',
  'https://rdap.cctld.au',
  'https://rdap.centralnic.com',
  'https://rdap.gmoregistry.net',
  'https://rdap.identitydigital.services',
  'https://rdap.nic.ad',
  'https://rdap.nic.biz',
  'https://rdap.nic.cv',
  'https://rdap.nic.fr',
  'https://rdap.nic.one',
  'https://rdap.nic.tv',
  'https://rdap.nic.vip',
  'https://rdap.nominet.uk',
  'https://rdap.publicinterestregistry.org',
  'https://rdap.radix.host',
  'https://rdap.registry.cloud',
  'https://rdap.sidn.nl',
  'https://rdap.uniregistry.net',
  'https://rdap.verisign.com',
  'https://rdap.zdnsgtld.com',
  'https://tld-rdap.verisign.com',
]);

const BOOTSTRAP_URL = 'https://data.iana.org/rdap/dns.json';

export type WhoisLookupResult =
  | { state: 'ok'; date: string }
  | { state: 'invalid' | 'not-found' | 'no-date' | 'unsupported' | 'limited' | 'error' };

type FetchResult = { state: 'ok'; payload: unknown } | { state: 'limited' | 'not-found' | 'error' };

const cache = new Map<string, WhoisLookupResult>();
const pending = new Map<string, Promise<WhoisLookupResult>>();
const retryAfter = new Map<string, number>();
let bootstrap: Promise<Map<string, string[]>> | null = null;

async function fetchJSON(url: string): Promise<FetchResult> {
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    headers: { Accept: 'application/rdap+json, application/json' },
    signal: AbortSignal.timeout(7500),
  });
  if (response.status === 429) {
    const retry = response.headers.get('Retry-After');
    const delay = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry ?? '') - Date.now();
    retryAfter.set(new URL(url).origin, Date.now() + Math.max(1000, Number.isFinite(delay) ? delay : 30000));
    return { state: 'limited' };
  }
  if (response.status === 404) return { state: 'not-found' };
  if (!response.ok) return { state: 'error' };
  return { state: 'ok', payload: await response.json() };
}

function registryDirectory(): Promise<Map<string, string[]>> {
  if (!bootstrap) {
    bootstrap = fetchJSON(BOOTSTRAP_URL).then(result => {
      const services = result.state === 'ok'
        ? (result.payload as { services?: [string[], string[]][] } | undefined)?.services : undefined;
      if (!Array.isArray(services)) throw new Error('RDAP bootstrap unavailable');
      const directory = new Map<string, string[]>();
      for (const [suffixes, addresses] of services) {
        const endpoints = addresses.filter(address => {
          const url = new URL(address);
          return url.protocol === 'https:' && !url.username && !url.password && RDAP_HOST_ORIGINS.has(url.origin);
        });
        suffixes.forEach(suffix => directory.set(suffix, endpoints));
      }
      return directory;
    }).catch(error => {
      bootstrap = null;
      throw error;
    });
  }
  return bootstrap;
}

async function queryDomain(domain: string): Promise<WhoisLookupResult> {
  const directory = await registryDirectory();
  const suffix = domain.split('.').at(-1)!;
  const endpoints = directory.get(suffix) ?? [];
  if (!endpoints.length) return { state: 'unsupported' };

  let finding: WhoisLookupResult = { state: 'not-found' };
  for (const endpoint of endpoints) {
    const url = new URL('domain/' + domain, endpoint.endsWith('/') ? endpoint : endpoint + '/');
    if ((retryAfter.get(url.origin) ?? 0) > Date.now()) {
      finding = { state: 'limited' };
      continue;
    }
    try {
      const response = await fetchJSON(url.href);
      if (response.state === 'ok') {
        const date = registrationDate(response.payload as never, domain);
        if (date) return { state: 'ok', date };
        return { state: 'no-date' };
      }
      if (response.state !== 'not-found') finding = response;
    } catch {
      finding = { state: 'error' };
    }
  }
  return finding;
}

function lookup(domain: string): Promise<WhoisLookupResult> {
  const cached = cache.get(domain);
  if (cached) return Promise.resolve(cached);
  const existing = pending.get(domain);
  if (existing) return existing;
  const request = queryDomain(domain).then(result => {
    if (result.state === 'ok') {
      if (cache.size >= 1000) cache.delete(cache.keys().next().value as string);
      cache.set(domain, result);
    }
    return result;
  }).catch((error: unknown) => {
    // 具体原因(bootstrap 不可达、网络异常等)记入后台日志,便于诊断「未取得日期」的域名
    console.warn(`QuickSEO: RDAP 查询 ${domain} 失败。`, error);
    return { state: 'error' } as WhoisLookupResult;
  }).finally(() => pending.delete(domain));
  pending.set(domain, request);
  return request;
}

/** 注册 domain-whois-lookup 消息处理(仅信任 sim.3ue.co SERP 报表页与 Google 搜索结果页)。 */
export function registerWhoisLookup(): void {
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if ((message as { type?: string })?.type !== 'domain-whois-lookup' || !sender.url) return;
    const url = new URL(sender.url);
    const trusted = (url.origin === 'https://sim.3ue.co' && isSerpReport(url.hash)) || isGoogleSearchPage(url.href);
    if (!trusted) return;
    const domain = normalizeDomain((message as { domain?: unknown }).domain);
    if (!domain) {
      respond({ state: 'invalid' });
      return;
    }
    void lookup(domain).then(respond);
    return true;
  });
}
