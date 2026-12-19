'use client';

/** 全局提示条：内容由 GameRoot.toast() 直写（引擎也通过 shell.toast 使用同一节点）。 */

export default function GameToast() {
  return <div id="toast" />;
}
