/**
 * 把 HTML 片段解析后追加进 shadow root(ShadowRoot 没有 insertAdjacentHTML)。
 * 三个子面板各自带模板挂进同一个 shadow root 时共用。
 */

export function appendShadowTemplate(root: ShadowRoot, html: string): void {
  const template = document.createElement('template');
  template.innerHTML = html;
  root.append(template.content);
}
