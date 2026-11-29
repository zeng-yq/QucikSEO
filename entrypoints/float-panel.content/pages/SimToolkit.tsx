import { useEffect, useRef, useState } from 'react';
import { createSimToolkit, type SimToolkit as NativeToolkit } from '@lib/sim/toolkit';
import { KEYWORD_REPORT_URL, SERP_REPORT_URL, parseSimRoute, type SimRoute, type SimTool } from '@lib/sim/routes';
import { describeTools, type ToolAction } from '@lib/sim/tools';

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

/** 不可提取提示里的报表直达链接:需要打开报表时,「打开 XX 报表」渲染成新标签页链接,rest 是链接后的补充说明。 */
const REPORT_LINKS: Partial<Record<ToolAction, { label: string; url: string; rest: string }>> = {
  'open-keyword-report': { label: '打开 28 天关键词报表', url: KEYWORD_REPORT_URL, rest: '，网站域名在报表里填写。' },
  'open-serp-report': { label: '打开关键词的 SERP 报表', url: SERP_REPORT_URL, rest: '，关键词在报表里填写。' },
};

/** 从路由识别面板应滑到哪一档;识别不出返回 null,保留用户当前的选择。 */
function detectTool(route: SimRoute): SimTool | null {
  if (route.kind === 'keywords') return 'keywords';
  if (route.kind === 'serp') return 'whois';
  if (route.kind === 'backlinks' && route.view === 'table' && route.domain) return 'backlinks';
  return null;
}

/** 初始档位:普通网页(非报表页)落在「关键词页面」,让不可提取提示立即可见;报表页交给自动识别,识别不出保持空档。 */
function initialTool(route: SimRoute): SimTool | null {
  return detectTool(route) ?? (route.kind === 'off-site' || route.kind === 'other' ? 'keywords' : null);
}

/**
 * Similarweb 页:顶部滑块开关在 关键词页面 / SERP 快照 两档之间切换下方的工具操作区。
 * 当前页面是哪种报表就自动滑到对应档;普通网页默认落在「关键词页面」并显示不可提取提示;
 * 切换只改面板内容,打开报表页由用户自己操作。
 */
export default function SimToolkit({ onPeek }: SimToolkitProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const toolkitRef = useRef<NativeToolkit | null>(null);
  const onPeekRef = useRef(onPeek);
  onPeekRef.current = onPeek;

  const [route, setRoute] = useState<SimRoute>(() => parseSimRoute(location.href));
  // 滑块档位与下方操作区;backlinks 没有档位,由路由识别直接打开。
  const [activeTool, setActiveTool] = useState<SimTool | null>(() => initialTool(parseSimRoute(location.href)));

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
  // 需要打开报表的场景给直达链接;其余场景(如 28 天视图切换)没有链接意义,原样显示 status。
  const reportLink = activeTool && views[activeTool].action ? REPORT_LINKS[views[activeTool].action] : null;

  return (
    <div className="sim">
      <div className="sim-switch">
        {/* 空档(backlinks 等无档位工具的报表页)不渲染 thumb,两档都灰色,明示未选中 */}
        {activeTool !== null && (
          <span className="sim-switch__thumb" data-position={activeTool === 'whois' ? 'right' : 'left'} aria-hidden="true" />
        )}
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
          <p className="sim-blocked" role="status">
            {BLOCKED_PREFIX[activeTool]}
            {reportLink ? (
              <>
                <a className="sim-blocked__link" href={reportLink.url} target="_blank" rel="noreferrer">{reportLink.label}</a>
                {reportLink.rest}
              </>
            ) : (
              views[activeTool].status
            )}
          </p>
        )}
        {/* 原生工具箱的操作区;始终挂载以保留后台任务,由 showTool 控制显示哪个工具。
            页面不支持提取时整个隐藏,只留提示,按钮(含设置齿轮)一并消失。 */}
        <div ref={containerRef} data-testid="sim-toolkit-host" style={{ flex: 1, minHeight: 0, display: blocked ? 'none' : undefined }} />
      </div>
    </div>
  );
}
