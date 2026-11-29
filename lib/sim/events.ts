/**
 * isolated world(报表读取)与 MAIN world(网络捕获,sim-capture.content.ts)之间的 CustomEvent 协议。
 * 两个 world 共享 DOM,CustomEvent 可跨 world 传递;事件名与 detail 结构两侧必须一致。
 */

export const PRELOAD_START_EVENT = 'sim-keywords-preload-start';
export const PRELOAD_PROGRESS_EVENT = 'sim-keywords-preload-progress';
/** detail: { id, pages } 成功;{ id, pages: null, error } 失败(error 为展示给用户的原因)。 */
export const PRELOAD_DONE_EVENT = 'sim-keywords-preload-done';
export const PRELOAD_CANCEL_EVENT = 'sim-keywords-preload-cancel';

export const BACKLINKS_CAPTURE_START_EVENT = 'sim-backlinks-capture-start';
export const BACKLINKS_CAPTURE_READ_EVENT = 'sim-backlinks-capture-read';
export const BACKLINKS_CAPTURE_BYTES_EVENT = 'sim-backlinks-capture-bytes';
export const BACKLINKS_CAPTURE_STOP_EVENT = 'sim-backlinks-capture-stop';
