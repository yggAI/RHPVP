'use client';

/** 斗蛐蛐观战镜头控制：显示/隐藏由引擎按 #cam-ctrl 切换。 */

type CamValue = number | 'free';

const CAM_OPTIONS: Array<[CamValue, string]> = [
  [0, '跟随CPU1'],
  [1, '跟随CPU2'],
  ['free', '自由移动'],
];

interface Props {
  cam: CamValue;
  onCam(v: CamValue): void;
}

export default function CamCtrl(p: Props) {
  return (
    <div id="cam-ctrl" className="g-cam-ctrl">
      {CAM_OPTIONS.map(([v, label]) => (
        <button
          key={String(v)}
          className={`g-char-tab${p.cam === v ? ' sel' : ''}`}
          onClick={() => p.onCam(v)}
        >{label}</button>
      ))}
    </div>
  );
}
