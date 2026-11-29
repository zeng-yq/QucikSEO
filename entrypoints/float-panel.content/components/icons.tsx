interface IconProps { size?: number; }

/** 几何放射星形 — header 与品牌位使用，色取自父级 currentColor（珊瑚）。 */
export function Logo({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 1.5 L13.8 9.2 L21.5 11 L13.8 12.8 L12 22.5 L10.2 12.8 L2.5 11 L10.2 9.2 Z" fill="currentColor" />
      <circle cx="12" cy="11" r="1.6" fill="currentColor" />
    </svg>
  );
}

export function IconChevron({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/** 面板头部的「折叠」按钮。 */
export function IconMinus({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M5 12h14" />
    </svg>
  );
}

/** 独立窗口头部的「关闭」按钮。 */
export function IconClose({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/** 搜索与趋势分组 — 闪电(表「快」)。 */
export function IconBolt({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 2 L4 14 H11 L10 22 L20 10 H13 Z" />
    </svg>
  );
}

/** 站长工具分组 — 地球(表「全网/站点」)。 */
export function IconGlobe({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.5 2.5 4 5.6 4 9s-1.5 6.5-4 9c-2.5-2.5-4-5.6-4-9s1.5-6.5 4-9z" />
    </svg>
  );
}

/** 榜单排名 — 奖杯(表「排名/榜单」)。 */
export function IconTrophy({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 4h12v4a6 6 0 0 1-12 0V4z" />
      <path d="M6 6H4.5a2.5 2.5 0 0 0 0 5H6" />
      <path d="M18 6h1.5a2.5 2.5 0 0 1 0 5H18" />
      <path d="M12 14v4" />
      <path d="M10 18h4l1 3H9z" />
    </svg>
  );
}

/** Google 搜索快照 — 放大镜(表「搜索结果」)。 */
export function IconSearch({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
