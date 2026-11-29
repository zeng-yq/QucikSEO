import type { PanelTab } from '@lib/float-panel/tab-selection';
import { IconGlobe, IconSearch } from './icons';
import similarwebLogo from '../assets/logos/similarweb.png';

export type SideTab = PanelTab;

interface SideNavProps {
  tab: SideTab;
  onChange: (tab: SideTab) => void;
}

// 左侧导航项,每项一个专属 logo;Similarweb 直接用官方 logo。
const ITEMS: { key: SideTab; label: string; logo: React.ReactNode }[] = [
  { key: 'sites', label: '常用网站', logo: <IconGlobe size={16} /> },
  { key: 'google', label: 'Google', logo: <IconSearch size={16} /> },
  { key: 'sim', label: 'Similarweb', logo: <img src={similarwebLogo} alt="" /> },
];

/** 面板头部左侧的导航项:常用网站 / Similarweb,点击切换下方内容。 */
export default function SideNav({ tab, onChange }: SideNavProps) {
  return (
    <nav className="side-nav" aria-label="面板页面">
      {ITEMS.map((item) => (
        <button
          key={item.key}
          type="button"
          className={`side-nav__item${tab === item.key ? ' is-active' : ''}`}
          aria-current={tab === item.key ? 'page' : undefined}
          onClick={() => onChange(item.key)}
        >
          <span className="side-nav__icon">{item.logo}</span>
          <span className="side-nav__label">{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
