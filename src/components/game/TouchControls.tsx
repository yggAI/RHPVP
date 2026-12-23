'use client';

/** 移动端触控 UI：移动摇杆 + 技能按钮，显示/隐藏与指针绑定均由引擎完成（setupTouch）。
 * 无攻击摇杆：普攻方向由点击屏幕确定（按下瞄准并射击，按住连射）。
 * 布局由引擎按操作模式写入 data-mode：mobile=按钮在左侧（操作1），mobile2=按钮在右侧（操作2）。 */

export default function TouchControls() {
  return (
    <div id="touch-ui">
      <div id="joy-move"><div className="joy-knob" id="knob-move" /></div>
      <button id="tb-dodge" className="pad-btn">闪</button>
      <button id="tb-e" className="pad-btn">E</button>
      <button id="tb-q" className="pad-btn">Q</button>
    </div>
  );
}
