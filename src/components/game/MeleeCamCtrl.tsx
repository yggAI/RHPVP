'use client';

/** 大混战观战镜头控制（屏幕中上方）：跟随CPU（默认CPU1，A/D可切换CPUn±1循环）/ 自由移动。
 * 显示/隐藏由引擎按 #melee-cam-ctrl 切换。 */

type CamValue = number | 'free';

interface Props {
  visible: boolean;
  cam: CamValue;
  onCam(v: CamValue): void;
}

export default function MeleeCamCtrl(p: Props) {
  if (!p.visible) return null;
  return (
    <div
      id="melee-cam-ctrl"
      style={{
        position: 'absolute', left: '50%', top: 12, transform: 'translateX(-50%)',
        display: 'flex', gap: 8, zIndex: 9, pointerEvents: 'auto',
      }}
    >
      <button
        className={`g-char-tab${p.cam !== 'free' ? ' sel' : ''}`}
        onClick={() => p.onCam(0)}
      >跟随CPU（A/D切换）</button>
      <button
        className={`g-char-tab${p.cam === 'free' ? ' sel' : ''}`}
        onClick={() => p.onCam('free')}
      >自由移动</button>
    </div>
  );
}
