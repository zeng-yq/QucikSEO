/**
 * chrome.storage.local 里保存的一个对象型偏好。
 * 读入时经 normalize 校验;保存以 storage 最新值为底串行合并,
 * 避免多个标签页(或 background)并发保存不同字段时互相覆盖丢更新。
 */

export interface StoredPref<T extends object> {
  /** 读取并校验 storage 里的最新值。 */
  load(): Promise<T>;
  /** 合并保存部分字段(等价于 update(() => patch))。 */
  save(patch: Partial<T>): Promise<void>;
  /** 在排他段里按最新值计算补丁后保存;读改写不会被并发的保存插队。 */
  update(modifier: (latest: T) => Partial<T>): Promise<void>;
  /** 同步取最近一次读到或写入的值(挂载后异步加载完成前的回退用)。 */
  current(): T;
}

export function createStoredPref<T extends object>(
  storageKey: string,
  normalize: (value: unknown) => T,
  fallback: T,
): StoredPref<T> {
  let latest: T = { ...fallback };
  // 串行写队列:保存任务按顺序执行,读 storage、合并、写回不会被另一个保存交叉。
  let tail: Promise<unknown> = Promise.resolve();

  function enqueue(task: () => Promise<void>): Promise<void> {
    const run = tail.then(task, task);
    tail = run.then(() => undefined, () => undefined);
    return run;
  }

  async function readLatest(): Promise<T> {
    const items = await chrome.storage.local.get(storageKey);
    latest = normalize(items[storageKey]);
    return latest;
  }

  function updatePref(modifier: (latest: T) => Partial<T>): Promise<void> {
    return enqueue(async () => {
      const base = await readLatest();
      const next = normalize({ ...base, ...modifier(base) });
      latest = next;
      await chrome.storage.local.set({ [storageKey]: next });
    });
  }

  return {
    load: readLatest,
    save: (patch) => updatePref(() => patch),
    update: updatePref,
    current: () => ({ ...latest }),
  };
}
