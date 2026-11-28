import { useEffect, useRef, useState } from 'react';
import { createSimToolkit, type SimToolkit as NativeToolkit } from '@lib/sim/toolkit';
import { parseSimRoute, type SimRoute, type SimTool } from '@lib/sim/routes';
import { describeTools } from '@lib/sim/tools';

interface SimToolkitProps {
  /** 工具需要看到被面板挡住的报表行时调用:只在本标签页临时收起面板。 */
  onPeek: () => void;
}

/** 滑块开关的两档;外链检查没有档位,只在到达对应报表时由路由识别打开。 */
const SWITCH_TOOLS = ['keywords', 'whois'] as const;
type SwitchTool = (typeof SWITCH_TOOLS)[number];

const SWITCH_LABELS: Record<SwitchTool, string> = { keywords: '关键词页面', whois: 'SERP 快照' };

/** 当前页面用不了所选工具时,操作区顶部的提示前缀。 */
const BLOCKED_PREFIX: Record<SimTool, string> = {
  keywords: '当前页面不可提取。',
  whois: '当前页面不可查询。',
  backlinks: '当前页面不可检查。',
};

/** 从路由识别面板应滑到哪一档;识别不出返回 null,保留用户当前的选择。 */
function detectTool(route: SimRoute): SimTool | null {
  if (route.kind === 'keywords') return 'keywords';
  if (route.kind === 'serp') return 'whois';
  if (route.kind === 'backlinks' && route.view === 'table' && route.domain) return 'backlinks';
  return null;
}

/**
 * Similarweb 页:顶部滑块开关在 关键词页面 / SERP 快照 两档之间切换下方的工具操作区。
 * 当前页面是哪种报表就自动滑到对应档;切换只改面板内容,打开报表页由用户自己操作。
 */
export default function SimToolkit({ onPeek }: SimToolkitProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const toolkitRef = useRef<NativeToolkit | null>(null);
  const onPeekRef = useRef(onPeek);
  onPeekRef.current = onPeek;

  const [route, setRoute] = useState<SimRoute>(() => parseSimRoute(location.href));
  // 滑块档位与下方操作区;backlinks 没有档位,由路由识别直接打开。
  const [activeTool, setActiveTool] = useState<SimTool | null>(null);

  useEffect(() => {
    const toolkit = createSimToolkit(containerRef.current!, { onCollapse: () => onPeekRef.current() });
    toolkitRef.current = toolkit;
    const unsubscribe = toolkit.onRouteChange((href) => setRoute(parseSimRoute(href)));
    return () => {
      unsubscribe();
      toolkit.destroy();
      toolkitRef.current = null;
    };
  }, []);

  // 自动识别:当前页面是哪种报表就滑到哪一档;识别不出保留用户的选择,操作区里给提示。
  useEffect(() => {
    const detected = detectTool(route);
    if (detected) setActiveTool(detected);
  }, [route]);

  useEffect(() => {
    toolkitRef.current?.showTool(activeTool);
  }, [activeTool]);

  const views = describeTools(route);
  const blocked = activeTool !== null && views[activeTool].tone !== 'ready';

  return (
    <div className="sim">
      <div className="sim-switch">
        <span className="sim-switch__thumb" data-position={activeTool === 'whois' ? 'right' : 'left'} aria-hidden="true" />
        {SWITCH_TOOLS.map((tool) => (
          <button
            key={tool}
            type="button"
            className={`sim-switch__option${activeTool === tool ? ' is-active' : ''}`}
            aria-pressed={activeTool === tool}
            onClick={() => setActiveTool(tool)}
          >
            {SWITCH_LABELS[tool]}
          </button>
        ))}
      </div>
      <div className="sim__pane" style={{ display: activeTool ? 'flex' : 'none' }}>
        {blocked && activeTool && (
          <p className="sim-blocked" role="status">{BLOCKED_PREFIX[activeTool]}{views[activeTool].status}</p>
        )}
        {/* 原生工具箱的操作区;始终挂载以保留后台任务,由 showTool 控制显示哪个工具。 */}
        <div ref={containerRef} data-testid="sim-toolkit-host" style={{ flex: 1, minHeight: 0 }} />
      </div>
    </div>
  );
}
