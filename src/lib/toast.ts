/** 全局提示条：写入布局层挂载的 #toast 节点（引擎的 shell.toast 也走同一函数）。 */

let timer: ReturnType<typeof setTimeout> | null = null;

export function toast(msg: string, ms = 2200) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => el.classList.remove('show'), ms);
}
