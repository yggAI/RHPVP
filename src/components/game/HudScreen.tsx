'use client';

/** 对战 HUD：血条/体力条/比分/徽标全部由引擎按 DOM id 直写（见 engine.ts updateHud 等）。 */

interface Props {
  visible: boolean;
  onDummyBack(): void;
}

export default function HudScreen(p: Props) {
  return (
    <section id="hud" className={`game-screen g-hud${p.visible ? ' active' : ''}`}>
      <div id="hud-wait" className="g-hud-wait" style={{ display: 'none' }}>
        <p id="hud-wait-text">正在建立连接…</p>
      </div>
      <div className="g-hud-top">
        <div className="g-fighter">
          <div className="g-name" id="name-p1">YOU</div>
          <div className="g-hpbar"><i id="hp-p1" /></div>
          <div className="g-stambar"><i id="stam-p1" /></div>
          <div id="sun-p1" className="g-sun" style={{ display: 'none' }}>阳光 0</div>
        </div>
        <div className="g-round-info">
          <div id="round-label">ROUND 1</div>
          <div id="round-score">0 : 0</div>
        </div>
        <div className="g-fighter right">
          <div className="g-name" id="name-p2">RIVAL</div>
          <div className="g-hpbar"><i id="hp-p2" /></div>
          <div className="g-stambar"><i id="stam-p2" /></div>
          <div id="sun-p2" className="g-sun" style={{ display: 'none' }}>阳光 0</div>
        </div>
      </div>
      <div id="dummy-stats" className="g-dummy-stats" style={{ display: 'none' }} />
      <div id="melee-feed" className="g-feed" aria-live="polite" />
      <div className="g-hud-bottom">
        <button id="btn-dummy-back" className="g-btn mini" style={{ display: 'none' }} onClick={p.onDummyBack}>← 返回菜单</button>
        <span id="room-badge" className="g-badge">ROOM ----</span>
        <span id="ping-badge" className="g-badge">-- ms</span>
        <span id="e-badge" className="g-badge" style={{ display: 'none' }}>E 就绪</span>
        <span id="q-badge" className="g-badge" style={{ display: 'none' }}>Q 充能</span>
      </div>
    </section>
  );
}
