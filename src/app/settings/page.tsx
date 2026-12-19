'use client';

/** 设置：PC / 移动端操作模式。写入本地偏好，/play 页由引擎在 initGame 时读取生效。 */

import { useRouter } from 'next/navigation';
import { useControlsMode, writeControlsMode } from '@/lib/prefs';
import StageScaler from '@/components/game/StageScaler';

export default function SettingsPage() {
  const router = useRouter();
  const mode = useControlsMode();

  return (
    <>
      <StageScaler />
      <div className="game-stage">
        <section id="settings" className="game-screen active">
          <div className="g-panel">
            <h2 className="g-title">设置</h2>
            <div className="g-menu-actions" style={{ flexDirection: 'row', width: 360 }}>
              <button
                id="btn-ctl-pc"
                className={`g-btn${mode === 'pc' ? ' sel' : ''}`}
                onClick={() => writeControlsMode('pc')}
              >PC端操作</button>
              <button
                id="btn-ctl-mobile"
                className={`g-btn${mode === 'mobile' ? ' sel' : ''}`}
                onClick={() => writeControlsMode('mobile')}
              >移动端操作</button>
            </div>
            <div className="g-menu-actions" style={{ marginTop: 14 }}>
              <button className="g-btn" onClick={() => router.push('/')}>返回主菜单</button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
