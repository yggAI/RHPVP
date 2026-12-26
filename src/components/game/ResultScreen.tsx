'use client';

/** 结算：标题/比分由引擎直写（#result-title / #result-sub）。 */

interface Props {
  visible: boolean;
  onRematch(): void;
  onMenu(): void;
  showRematch?: boolean; // 大混战只显示返回主菜单
}

export default function ResultScreen(p: Props) {
  return (
    <section id="result" className={`game-screen${p.visible ? ' active' : ''}`}>
      <div className="g-panel">
        <h2 id="result-title" className="g-result-title">胜利</h2>
        <p id="result-sub" className="g-result-sub">2 : 0</p>
        <div className="g-menu-actions" style={{ justifyContent: 'space-between', flexDirection: 'row', width: 280 }}>
          {p.showRematch !== false && (
            <button id="btn-rematch" className="g-btn primary" onClick={p.onRematch}>再来一局</button>
          )}
          <button id="btn-menu" className="g-btn" onClick={p.onMenu}>返回主菜单</button>
        </div>
      </div>
    </section>
  );
}
