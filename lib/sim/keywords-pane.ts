/**
 * 关键词(新词提取)子面板(移植自 similarweb-toolkit/panel.js 中工具部分)。
 * 后台预读 28 天关键词报表分页,按「暴涨倍数」筛选新词,支持定位、高亮与复制;
 * 提取设置弹窗(倍率/流量下限/提取页数)也挂在这里。DOM 查询针对 sim.3ue.co 报表页本身。
 */

import { copyTextViaShadow } from '../copy-text';
import { matchKeyword, rankKeywords, isKeywordReport, type KeywordMatch } from './rules';
import { isSerpReport } from './whois-rules';
import { readReport, goToPage, keywordRows, preloadKeywordPages, type KeywordRow, type ReportState } from './report';
import { loadExtractionSettings, saveExtractionSettings } from './extraction-settings';
import { appendShadowTemplate } from './shadow-template';

const matchAttribute = 'data-sim-new-keyword-match';
const selectedAttribute = 'data-sim-new-keyword-selected';
const DEFAULT_STATUS = '读取报表页,找出 28 天搜索量远超月均的新词。';

const TEMPLATE = `
  <div class="pane" id="keywords-pane" hidden>
    <div class="controls">
      <div class="actions">
        <button type="button" id="extract">提取新词</button>
        <button type="button" id="cancel" hidden>停止</button>
        <button type="button" id="copy" disabled>复制关键词</button>
        <button type="button" id="clear" disabled>清除高亮</button>
        <button type="button" id="settings-toggle" class="settings-toggle" aria-label="提取设置" aria-expanded="false" title="提取设置">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>
        </button>
      </div>
      <p class="status" role="status" id="status"></p>
    </div>
    <div class="results" id="results" hidden>
      <table aria-label="新词候选">
        <thead><tr><th>关键词</th><th>28 天</th><th>月均</th><th>倍率</th><th>变化</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
  </div>
  <div class="settings-backdrop" id="settings-backdrop" hidden>
    <div class="settings-modal" role="dialog" aria-modal="true" aria-label="提取设置">
      <div class="settings-modal__head">
        <span>提取设置</span>
        <button type="button" id="settings-close" aria-label="关闭设置" title="关闭">×</button>
      </div>
      <div class="settings">
        <label for="threshold" title="28 天搜索量至少是月均的这个倍数，才算新词">暴涨倍数
          <input id="threshold" type="number" min="1" step="any" value="3">
        </label>
        <label for="minimum-recent" title="低于这个量的词直接跳过，留空表示不限">28 天搜索量不低于
          <input id="minimum-recent" type="number" min="0" step="1" placeholder="不限">
        </label>
        <label for="maximum-pages" title="只提取报表的前几页，留空提取全部">提取页数
          <input id="maximum-pages" type="number" min="1" step="1" placeholder="全部">
        </label>
      </div>
      <p class="settings-modal__note">设置保存在插件本地,对所有标签页生效。</p>
    </div>
  </div>`;

interface ScanOperation {
  type: 'scan' | 'locate';
  hash: string;
  stopped: boolean;
  interrupted: boolean;
}

interface Preparation {
  controller: AbortController;
  pages: KeywordRow[][] | null;
  requested: boolean;
  /** 用户在等待预读期间点了「停止」。 */
  stopped: boolean;
  /** 预读失败的原因(来自捕获脚本,展示给用户)。 */
  errorMessage: string | null;
  promise: Promise<void>;
}

interface ExtractionFormValues {
  threshold: number;
  minimumRecent: number;
  maximumPages: number | null;
}

export interface KeywordsPaneOptions {
  /** 需要看到原表行时(定位)折叠 QuickSEO 悬浮面板。 */
  onCollapse: () => void;
}

export interface KeywordsPane {
  /** 报表路由变化:中止旧预读并重置;新路由是关键词报表时自动后台预读。 */
  onRoute(hash: string): void;
  destroy(): void;
}

export function mountKeywordsPane(root: ShadowRoot, options: KeywordsPaneOptions): KeywordsPane {
  appendShadowTemplate(root, TEMPLATE);
  const get = (id: string) => root.getElementById(id)!;
  const getButton = (id: string) => root.getElementById(id) as HTMLButtonElement;
  const settingsBackdrop = get('settings-backdrop');
  const settingsToggle = getButton('settings-toggle');
  const settingsClose = getButton('settings-close');
  const thresholdInput = get('threshold') as HTMLInputElement;
  const minimumRecentInput = get('minimum-recent') as HTMLInputElement;
  const maximumPagesInput = get('maximum-pages') as HTMLInputElement;
  const extract = getButton('extract');
  const extractionControls = [extract, thresholdInput, minimumRecentInput, maximumPagesInput];
  const cancel = getButton('cancel');
  const copy = getButton('copy');
  const clear = getButton('clear');
  const results = get('results');
  const status = get('status');
  const body = root.querySelector('#keywords-pane tbody') as HTMLTableSectionElement;
  const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const host = root.host;

  function copyText(text: string): Promise<boolean> {
    return copyTextViaShadow(root, text);
  }

  /** 展开或收起提取设置弹窗;齿轮的 aria-expanded 跟随。 */
  function showSettingsModal(visible: boolean) {
    settingsBackdrop.hidden = !visible;
    settingsToggle.setAttribute('aria-expanded', String(visible));
  }

  // 设置保存在扩展本地:打开时读入,修改时落盘,所有标签页共用。
  // 预读要等这份设置读入后再启动,才能按「提取页数」预读。
  const settingsLoaded = loadExtractionSettings().then((settings) => {
    thresholdInput.value = String(settings.threshold);
    minimumRecentInput.value = settings.minimumRecent === null ? '' : String(settings.minimumRecent);
    maximumPagesInput.value = settings.maximumPages === null ? '' : String(settings.maximumPages);
  });

  /** 解析提取表单;有非法字段时返回提示目标与文案(提取入口与落盘共用的单一校验口径)。 */
  function readExtractionForm(): { values: ExtractionFormValues } | { invalid: { field: HTMLInputElement; message: string } } {
    const threshold = thresholdInput.valueAsNumber;
    if (!Number.isFinite(threshold) || threshold <= 1) {
      return { invalid: { field: thresholdInput, message: '暴涨倍数需要大于 1。' } };
    }
    const minimumRecent = minimumRecentInput.value === '' ? 0 : minimumRecentInput.valueAsNumber;
    if (!minimumRecentInput.validity.valid || !Number.isSafeInteger(minimumRecent)) {
      return { invalid: { field: minimumRecentInput, message: '28 天搜索量请填非负整数，或留空表示不限。' } };
    }
    const maximumPages = maximumPagesInput.value === '' ? null : maximumPagesInput.valueAsNumber;
    if (maximumPages !== null && (!maximumPagesInput.validity.valid || !Number.isSafeInteger(maximumPages) || maximumPages < 1)) {
      return { invalid: { field: maximumPagesInput, message: '提取页数请填正整数，或留空提取全部。' } };
    }
    return { values: { threshold, minimumRecent, maximumPages } };
  }

  function persistSettings() {
    const form = readExtractionForm();
    if ('invalid' in form) return; // 编辑到一半的非法值不落盘;提取入口会给出具体提示
    saveExtractionSettings(form.values).catch((error: unknown) => {
      status.textContent = '设置保存失败，请重试。';
      console.warn('QuickSEO: 保存提取设置失败。', error);
    });
  }
  for (const control of [thresholdInput, minimumRecentInput, maximumPagesInput]) {
    control.addEventListener('change', persistSettings);
  }

  /** 读取「提取页数」:留空或填了非法值都按全部页处理(预读用;提取入口另有严格的校验提示)。 */
  function readPageLimit(): number | null {
    const value = maximumPagesInput.valueAsNumber;
    return maximumPagesInput.validity.valid && Number.isSafeInteger(value) && value >= 1 ? value : null;
  }

  /** 报表的总页数是「提取页数」的上限;读到总数后写进输入框的 max。 */
  function setReportPageLimit(total: number): void {
    if (Number.isSafeInteger(total) && total > 0) maximumPagesInput.max = String(total);
  }

  // null 表示尚未初始化:首次 onRoute 必须执行,即使当前 hash 为空字符串(如站点首页)。
  let reportHash: string | null = null;
  let matches: KeywordMatch[] = [];
  let operation: ScanOperation | null = null;
  let preparation: Preparation | null = null;
  // 等待预读完成的预读任务:此期间「停止」按钮可中止它。
  let waitingJob: Preparation | null = null;

  function clearHighlights() {
    for (const row of document.querySelectorAll(`[${matchAttribute}], [${selectedAttribute}]`)) {
      row.removeAttribute(matchAttribute);
      row.removeAttribute(selectedAttribute);
    }
    clear.disabled = true;
  }

  function highlightRows(report: ReportState) {
    clearHighlights();
    const names = new Set(matches.filter(match => match.page === report.current).map(match => match.keyword));
    for (const { element, keyword } of report.rows) {
      if (names.has(keyword)) {
        element.setAttribute(matchAttribute, '');
        clear.disabled = false;
      }
    }
  }

  function setBusy(next: ScanOperation | null) {
    operation = next;
    // 扫描时「停止」顶替「提取新词」的位置,三个按钮始终并排
    extract.hidden = next?.type === 'scan';
    cancel.hidden = next?.type !== 'scan';
    cancel.disabled = false;
    for (const control of extractionControls) control.disabled = Boolean(next);
    copy.disabled = Boolean(next) || !matches.length;
    results.inert = Boolean(next);
  }

  function render(next: KeywordMatch[]) {
    matches = next;
    body.replaceChildren();
    for (const match of matches) {
      const tr = body.insertRow();
      const keyword = document.createElement('button');
      keyword.type = 'button';
      keyword.className = 'keyword';
      keyword.textContent = match.keyword;
      keyword.addEventListener('click', () => void locate(match));
      const page = document.createElement('span');
      page.className = 'page';
      page.textContent = `第 ${match.page} 页`;
      if (match.serpHref) {
        const destination = new URL(match.serpHref, location.href);
        if (destination.origin === location.origin && isSerpReport(destination.hash)) {
          const serp = document.createElement('a');
          serp.className = 'serp-link';
          serp.href = destination.href;
          serp.target = '_blank';
          serp.rel = 'noopener';
          serp.textContent = '看 SERP';
          serp.setAttribute('aria-label', `查看 ${match.keyword} 的 SERP 市场参与者`);
          page.append(serp);
        }
      }
      tr.insertCell().append(keyword, page);
      const shownMultiple = match.lowerBound ? Math.floor(match.multiple * 100) / 100 : match.multiple;
      const multiple = match.multiple === Infinity ? '月均为 0'
        : `${match.lowerBound ? '≥' : ''}${format.format(shownMultiple)}×`;
      for (const value of [match.recent, match.average, multiple, match.change || '—']) {
        tr.insertCell().textContent = value;
      }
    }
    results.hidden = !matches.length;
    copy.disabled = Boolean(operation) || !matches.length;
  }

  function checkContext(job: ScanOperation) {
    if (operation !== job || job.hash !== location.hash || job.interrupted) {
      throw new Error('报表已切换。');
    }
  }

  function requireReport(): ReportState {
    const report = readReport();
    if (!report || report.loading) throw new Error('请等关键词表加载完成再试。');
    if (report.missingColumns) throw new Error('请在报表中显示 KD、28 天流量和平均体量列。');
    return report;
  }

  function prepareKeywords() {
    const job: Preparation = {
      controller: new AbortController(), pages: null, requested: false, stopped: false, errorMessage: null,
      promise: Promise.resolve(),
    };
    preparation = job;
    status.textContent = '正在后台准备关键词…';
    job.promise = settingsLoaded.then(() => {
      if (preparation !== job) return;
      return preloadKeywordPages(location.href, job.controller.signal, readPageLimit(), (page, total) => {
        setReportPageLimit(total);
        if (preparation === job) status.textContent = `正在后台读取第 ${page} / ${total} 页${job.requested ? '，完成后自动显示新词' : '…'}`;
      }).then(pages => {
        if (preparation !== job) return;
        job.pages = pages;
        if (!job.requested) status.textContent = `已预读 ${pages.length} 页，点击「提取新词」查看。`;
      });
    }).catch((error: unknown) => {
      if (preparation !== job) return;
      job.errorMessage = error instanceof Error ? error.message : String(error);
      if (!job.requested) status.textContent = `后台预读未完成（${job.errorMessage}），可点击「提取新词」读取报表。`;
    });
  }

  function cachedPagesFor(report: ReportState | null): KeywordRow[][] | null {
    const pages = preparation?.pages;
    // 缓存里预读的页数和「提取页数」对应得上才算命中
    const maximumPages = readPageLimit();
    const expectedPages = !report || maximumPages === null
      ? report?.total ?? 0
      : Math.min(report.total, maximumPages);
    const prepared = pages?.[report?.current ? report.current - 1 : 0];
    if (!report || report.loading || report.missingColumns || pages?.length !== expectedPages || !prepared) return null;
    const live = keywordRows(report);
    // A filter applied outside the URL can make the background report differ from this tab.
    const fields = ['keyword', 'kd', 'recent', 'average'] as const;
    if (prepared.length !== live.length || !live.every((row, i) => fields.every(key => row[key] === prepared[i][key]))) return null;
    return pages;
  }

  async function extractKeywords(): Promise<void> {
    if (operation || preparation?.requested) return;
    const form = readExtractionForm();
    if ('invalid' in form) {
      status.textContent = form.invalid.message;
      form.invalid.field.focus();
      return;
    }
    const { threshold, minimumRecent, maximumPages } = form.values;

    const job = preparation;
    if (job && !job.pages) {
      job.requested = true;
      waitingJob = job;
      for (const control of extractionControls) control.disabled = true;
      // 等待期间「停止」顶替「提取新词」,可随时中止后台准备
      extract.hidden = true;
      cancel.hidden = false;
      cancel.disabled = false;
      status.textContent = '正在后台准备，完成后自动显示新词…';
      await job.promise;
      waitingJob = null;
      if (operation) return; // 等待期间用户已从结果表发起定位,交给它管理按钮状态
      // 无论预读是被「提取页数」变更重建、被停止还是失败,都先恢复控件
      extract.hidden = false;
      cancel.hidden = true;
      for (const control of extractionControls) control.disabled = false;
      if (preparation !== job) return; // 预读已被重建,由新预读继续准备
      if (!job.pages) {
        status.textContent = job.stopped
          ? '已停止后台准备，可点击「提取新词」直接读取报表。'
          : `后台准备未完成（${job.errorMessage ?? '原因未知'}），可点击「提取新词」直接读取报表。`;
        return;
      }
    }

    const report = readReport();
    const pages = cachedPagesFor(report);
    if (!pages || !report) {
      await scan(threshold, minimumRecent, maximumPages);
      return;
    }

    setReportPageLimit(pages.length);
    const usedPages = maximumPages === null ? pages : pages.slice(0, maximumPages);
    const rows = usedPages.flat();
    const link = report.rows.find(row => row.serpHref)?.serpHref;
    const serpUrl = link ? new URL(link, location.href) : null;
    render(rankKeywords(rows.map(row => {
      if (!serpUrl || serpUrl.origin !== location.origin || !isSerpReport(serpUrl.hash)) {
        return matchKeyword(row, threshold, minimumRecent);
      }
      const [path, query] = serpUrl.hash.split('?');
      const params = new URLSearchParams(query);
      params.set('keyword', row.keyword);
      return matchKeyword({ ...row, serpHref: `${path}?${params}` }, threshold, minimumRecent);
    }).filter(Boolean) as KeywordMatch[]));
    highlightRows(report);
    status.textContent = `已读取 ${usedPages.length} 页、${rows.length} 条，命中 ${matches.length} 个新词候选。`;
  }

  async function scan(threshold: number, minimumRecent: number, maximumPages: number | null): Promise<void> {
    let report: ReportState;
    try {
      report = requireReport();
    } catch (error) {
      status.textContent = (error as Error).message;
      return;
    }
    const lastPage = maximumPages === null ? report.total : Math.min(report.total, maximumPages);
    setReportPageLimit(report.total);
    const job: ScanOperation = { type: 'scan', hash: location.hash, stopped: false, interrupted: false };
    const startPage = report.current;
    const candidateRows: KeywordMatch[] = [];
    let scannedPages = 0;
    let scannedRows = 0;
    let scanError = '';
    let restoreError = '';
    setBusy(job);
    clearHighlights();
    render([]);
    try {
      for (let page = 1; page <= lastPage && !job.stopped; page++) {
        status.textContent = `正在读取第 ${page} / ${lastPage} 页…`;
        report = await goToPage(page, report, () => checkContext(job));
        checkContext(job);
        if (report.missingColumns) throw new Error('报表缺少筛选所需的列。');
        for (const row of keywordRows(report)) {
          const match = matchKeyword(row, threshold, minimumRecent);
          if (match) candidateRows.push(match);
        }
        scannedPages++;
        scannedRows += report.rows.length;
      }
    } catch (error) {
      scanError = (error as Error).message;
    }

    if (operation !== job) return;
    if (job.hash !== location.hash || job.interrupted) {
      setBusy(null);
      status.textContent = '报表操作打断了提取，请重新提取。';
      return;
    }
    try {
      report = readReport() ?? report;
      if (report.current !== startPage) {
        status.textContent = `正在返回第 ${startPage} 页…`;
        report = await goToPage(startPage, report, () => checkContext(job));
      }
    } catch (error) {
      restoreError = (error as Error).message;
    }
    if (operation !== job) return;
    setBusy(null);
    if (job.hash !== location.hash || job.interrupted) {
      status.textContent = '报表操作打断了提取，请重新提取。';
      return;
    }
    render(rankKeywords(candidateRows));
    if (!restoreError) highlightRows(report);
    const prefix = scanError ? `${scanError} 以下是已读取页的结果。 `
      : job.stopped ? '已停止，以下是已读取页的结果。 ' : '';
    status.textContent = `${prefix}已读取 ${scannedPages} 页、${scannedRows} 条，命中 ${matches.length} 个新词候选。`
      + (restoreError ? ` 返回原页失败。 ${restoreError}` : '');
  }

  async function locate(match: KeywordMatch): Promise<void> {
    if (operation || reportHash !== location.hash) return;
    if (!match.page) return; // 报表行必然带页码;缺页码的数据无法定位
    const job: ScanOperation = { type: 'locate', hash: reportHash, interrupted: false, stopped: false };
    setBusy(job);
    status.textContent = `正在定位到第 ${match.page} 页…`;
    try {
      const report = await goToPage(match.page, requireReport(), () => checkContext(job));
      checkContext(job);
      const selected = report.rows.find(row => row.keyword === match.keyword
        && row.recent === match.recent && row.average === match.average);
      if (!selected) throw new Error('原行的数据或位置已改变，请重新提取。');
      options.onCollapse();
      highlightRows(report);
      selected.element.setAttribute(selectedAttribute, '');
      selected.element.scrollIntoView({ block: 'center', inline: 'nearest' });
      clear.disabled = false;
      status.textContent = `已定位「${match.keyword}」，第 ${match.page} 页。`;
    } catch (error) {
      if (operation === job) status.textContent = (error as Error).message;
    } finally {
      if (operation === job) setBusy(null);
    }
  }

  async function copyKeywords() {
    const copied = await copyText(matches.map(match => match.keyword).join('\n'));
    status.textContent = copied ? `已复制 ${matches.length} 个关键词。` : '复制失败，请重试。';
    copy.focus();
  }

  extract.addEventListener('click', () => void extractKeywords());
  copy.addEventListener('click', copyKeywords);
  clear.addEventListener('click', clearHighlights);
  // 「提取页数」改了就按新上限重新预读
  maximumPagesInput.addEventListener('change', () => {
    if (reportHash !== null && isKeywordReport(reportHash)) {
      preparation?.controller.abort();
      prepareKeywords();
    }
  });
  cancel.addEventListener('click', () => {
    if (operation?.type === 'scan') {
      operation.stopped = true;
      cancel.disabled = true;
    } else if (waitingJob) {
      waitingJob.stopped = true;
      waitingJob.controller.abort();
    }
  });
  settingsToggle.addEventListener('click', () => showSettingsModal(settingsBackdrop.hidden));
  settingsClose.addEventListener('click', () => showSettingsModal(false));
  // 点弹窗外的暗色背景也关闭
  settingsBackdrop.addEventListener('click', (event) => {
    if (event.target === settingsBackdrop) showSettingsModal(false);
  });
  // 面板外的点击视为打断进行中的提取/定位
  const onInterruptClick = (event: Event) => {
    if (operation && event.isTrusted && !event.composedPath().includes(host)) operation.interrupted = true;
  };
  document.addEventListener('click', onInterruptClick, true);

  return {
    onRoute(hash: string) {
      reportHash = hash;
      preparation?.controller.abort();
      preparation = null;
      waitingJob = null;
      setBusy(null);
      clearHighlights();
      render([]);
      status.textContent = DEFAULT_STATUS;
      // 关键词报表:后台预读各页
      if (isKeywordReport(hash)) prepareKeywords();
    },
    destroy() {
      preparation?.controller.abort();
      document.removeEventListener('click', onInterruptClick, true);
      clearHighlights();
    },
  };
}
