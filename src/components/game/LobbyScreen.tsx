'use client';

/** 房间等待：展示房间码（引擎直写 #room-code）与状态（#lobby-status），可复制。 */

import { useCallback } from 'react';

interface Props {
  visible: boolean;
  toast(msg: string, ms?: number): void;
  onLeave(): void;
}

export default function LobbyScreen(p: Props) {
  const copy = useCallback(async () => {
    const code = document.getElementById('room-code')?.textContent || '';
    try {
      await navigator.clipboard.writeText(code);
      p.toast('房间码已复制');
    } catch {
      p.toast('复制失败，请手动记录：' + code);
    }
  }, [p]);

  return (
    <section id="lobby" className={`game-screen${p.visible ? ' active' : ''}`}>
      <div className="g-panel">
        <h2 className="g-title">房间已创建</h2>
        <div className="g-room-code" id="room-code">----</div>
        <button id="btn-copy" className="g-btn small" onClick={copy}>复制房间码</button>
        <p className="g-hint" id="lobby-status">等待对手加入…</p>
        <div style={{ marginTop: 16 }}>
          <button id="btn-leave" className="g-btn ghost" onClick={p.onLeave}>离开房间</button>
        </div>
      </div>
    </section>
  );
}
