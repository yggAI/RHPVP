/** 1600x900 UI 舞台等比缩放：引擎页面在 bootOnce 内绑定，静态页面用 <StageScaler/>。 */

export function updateStageScale() {
  const sc = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
  document.documentElement.style.setProperty('--stage-scale', String(sc));
}

/** 绑定缩放并监听窗口变化，返回解绑函数（供 React effect cleanup 使用） */
export function bindStageScale(): () => void {
  updateStageScale();
  window.addEventListener('resize', updateStageScale);
  return () => window.removeEventListener('resize', updateStageScale);
}
