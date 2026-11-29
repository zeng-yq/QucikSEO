import { useEffect, useRef, useState } from 'react';
import { isGoogleSearchPage } from '@lib/google/rules';
import { mountGooglePane } from '@lib/google/pane';

/**
 * 跟踪当前地址。Google 站内导航(首页 → /search)走 pushState,没有原生事件;
 * popstate/hashchange 之外,再用 body 的MutationObserver 兜住 SPA 重渲染,地址没变时不触发重渲染。
 */
function useLocationHref(): string {
  const [href, setHref] = useState(location.href);
  useEffect(() => {
    const update = () => setHref(current => (current === location.href ? current : location.href));
    window.addEventListener('popstate', update);
    window.addEventListener('hashchange', update);
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener('hashchange', update);
      observer.disconnect();
    };
  }, []);
  return href;
}

/**
 * Google 搜索快照页:搜索结果页上挂载原生面板(自动提取域名并查询注册日期、访问量、DR);
 * 非 Google 搜索页时提示与链接由 React 直接渲染,和 sim 面板的不可用提示同一套类名。
 */
export default function GooglePane() {
  const containerRef = useRef<HTMLDivElement>(null);
  const onSearchPage = isGoogleSearchPage(useLocationHref());

  useEffect(() => {
    if (!onSearchPage) return;
    const pane = mountGooglePane(containerRef.current!);
    return () => pane.destroy();
  }, [onSearchPage]);

  if (!onSearchPage) {
    return (
      <p className="sim-blocked" role="status">
        当前页面不是 Google 搜索结果页。
        <a className="sim-blocked__link" href="https://www.google.com/" target="_blank" rel="noreferrer noopener">打开 Google 搜索</a>
        ，搜索后回到此面板即可自动提取。
      </p>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="google-pane-host"
      style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
    />
  );
}
