import Button from '../components/Button';
import ToolPanel from '../components/ToolPanel';
import { IconBolt, IconGlobe, IconTrophy } from '../components/icons';
import kdLogo from '../assets/logos/keyword-difficulty-checker.webp';
import trendsLogo from '../assets/logos/trends.png';
import googleLogo from '../assets/logos/google-g.svg';
import bingLogo from '../assets/logos/bing.png';
import yandexLogo from '../assets/logos/yandex.png';
import gscLogo from '../assets/logos/google-search-console.png';
import gaLogo from '../assets/logos/google-analytics.svg';
import clarityLogo from '../assets/logos/clarity.svg';
import pagespeedLogo from '../assets/logos/pagespeed.svg';
import webArchiveLogo from '../assets/logos/web-archive.png';
import sitehunterLogo from '../assets/logos/sitehunter.png';
import similarwebLogo from '../assets/logos/similarweb.png';
import websiteLogo from '../assets/logos/website.svg';
import arrfounderLogo from '../assets/logos/arrfounder.svg';
import indiepageLogo from '../assets/logos/indiepage.png';
import trustmrrLogo from '../assets/logos/trustmrr.png';
import trafficCvLogo from '../assets/logos/traffic-cv.png';
import starterStoryLogo from '../assets/logos/starter-story.svg';

interface SiteLink {
  id: string;
  name: string;
  url: string;
  logo?: string;
  icon?: React.ReactNode;
}

interface LinkGroup {
  id: string;
  label: string;
  logo: React.ReactNode;
  links: SiteLink[];
}

// 常用网站快捷入口,按用途分组(纯展示 + 点击新标签跳转)。新增入口在对应组 links 追加一项即可。
const LINK_GROUPS: LinkGroup[] = [
  {
    id: 'gefei',
    label: '哥飞工具箱',
    logo: <img src={websiteLogo} width={18} height={18} alt="" aria-hidden="true" style={{ objectFit: 'contain' }} />,
    links: [
      { id: 'web-cafe-sites', name: '开发引擎', url: 'https://new.web.cafe/sites', logo: websiteLogo },
      { id: 'web-cafe-agent', name: '哥飞 Agent', url: 'https://seo.web.cafe/agent/', logo: websiteLogo },
      { id: 'web-cafe-data', name: '数据服务', url: 'https://new.web.cafe/data', logo: websiteLogo },
      { id: 'toolsshare', name: 'Similarweb / Semrush', url: 'https://dash.3ue.co/', logo: similarwebLogo },
    ],
  },
  {
    id: 'search',
    label: '搜索与趋势',
    logo: <IconBolt size={18} />,
    links: [
      { id: 'ahrefs-kd', name: '关键词难度', url: 'https://ahrefs.com/keyword-difficulty/', logo: kdLogo },
      { id: 'google-trends', name: 'Google Trends', url: 'https://trends.google.com/trends/explore', logo: trendsLogo },
      { id: 'google-search', name: 'Google 搜索', url: 'https://www.google.com/', logo: googleLogo },
      { id: 'bing-search', name: 'Bing 搜索', url: 'https://www.bing.com/', logo: bingLogo },
      { id: 'yandex-search', name: 'Yandex 搜索', url: 'https://yandex.com/', logo: yandexLogo },
    ],
  },
  {
    id: 'webmaster',
    label: '站长工具',
    logo: <IconGlobe size={18} />,
    links: [
      { id: 'gsc', name: 'GSC', url: 'https://search.google.com/search-console', logo: gscLogo },
      { id: 'bing-webmaster', name: 'Bing 站长', url: 'https://www.bing.com/webmasters', logo: bingLogo },
      { id: 'ga', name: 'Google Analytics', url: 'https://analytics.google.com/analytics/web', logo: gaLogo },
      { id: 'clarity', name: 'Microsoft Clarity', url: 'https://clarity.microsoft.com/projects/view', logo: clarityLogo },
      { id: 'pagespeed', name: 'PageSpeed Insights', url: 'https://pagespeed.web.dev/', logo: pagespeedLogo },
      { id: 'web-archive', name: 'Wayback Machine', url: 'https://web.archive.org/', logo: webArchiveLogo },
    ],
  },
  {
    id: 'rankings',
    label: '常用榜单',
    logo: <IconTrophy size={18} />,
    links: [
      { id: 'sitehunter', name: 'SiteHunter', url: 'https://sitehunter.org/', logo: sitehunterLogo },
      { id: 'arrfounder', name: 'Arrfounder', url: 'https://arrfounder.com/?tab=products', logo: arrfounderLogo, icon: <IconTrophy /> },
      { id: 'indiepage', name: 'IndiePage', url: 'https://indiepa.ge/leaderboard', logo: indiepageLogo, icon: <IconTrophy /> },
      { id: 'trustmrr', name: 'TrustMRR', url: 'https://trustmrr.com/', logo: trustmrrLogo, icon: <IconTrophy /> },
      { id: 'traffic-cv', name: 'Traffic.cv', url: 'https://traffic.cv/leaderboard/traffic', logo: trafficCvLogo, icon: <IconTrophy /> },
      { id: 'starter-story', name: 'Starter Story', url: 'https://www.starterstory.com/data', logo: starterStoryLogo, icon: <IconTrophy /> },
    ],
  },
];

export default function FavoriteSites() {
  function open(url: string) {
    // MV3 的 tabs.create 返回 Promise,reject(扩展上下文失效等)要记日志而不是静默吞掉
    chrome.tabs.create({ url }).catch((error: unknown) => {
      console.warn(`QuickSEO: 打开 ${url} 失败。`, error);
    });
  }

  // 两列等分网格;minWidth:0 解除 grid item 默认 min-content 下限,避免长名撑宽列。
  // 瓷片高度交给网格行:同一行里折行的长名字会把两个瓷片一起撑高,保持等高对齐。
  const gridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    columnGap: 'var(--space-xs)',
    rowGap: 'var(--space-xs)',
  };

  return (
    <div style={{ padding: 'var(--space-md)', display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
      {LINK_GROUPS.map((g) => (
        <ToolPanel key={g.id} logo={g.logo} title={g.label}>
          <div style={gridStyle}>
            {g.links.map((l) => (
              <Button
                key={l.id}
                variant="secondary"
                onClick={() => open(l.url)}
                style={{
                  minWidth: 0, width: '100%', height: 'auto', minHeight: 32, padding: '0 12px',
                  display: 'flex', alignItems: 'center', justifyContent: 'flex-start',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {l.logo
                    ? <img src={l.logo} width={14} height={14} alt="" aria-hidden="true" style={{ objectFit: 'contain', borderRadius: 3 }} />
                    : l.icon}
                  {l.name}
                </span>
              </Button>
            ))}
          </div>
        </ToolPanel>
      ))}
    </div>
  );
}
