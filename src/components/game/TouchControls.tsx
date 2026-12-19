'use client';

/** 移动端触控 UI：摇杆与技能按钮，显示/隐藏与指针绑定均由引擎完成（setupTouch）。 */

export default function TouchControls() {
  return (
    <div id="touch-ui">
      <div id="joy-move"><div className="joy-knob" id="knob-move" /></div>
      <div id="joy-atk"><div className="joy-knob" id="knob-atk" /></div>
      <button id="tb-dodge" className="pad-btn">闪</button>
      <button id="tb-e" className="pad-btn">E</button>
      <button id="tb-q" className="pad-btn">Q</button>
    </div>
  );
}
