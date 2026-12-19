import Link from 'next/link';
import { CHARACTERS } from '@/game/chars';
import { MAX_HP } from '@/game/sim';
import StageScaler from '@/components/game/StageScaler';

/** 植物图鉴：纯静态信息页（服务端组件，无引擎参与）。 */

export default function CodexPage() {
  return (
    <>
      <StageScaler />
      <div className="game-stage">
        <section id="codex" className="game-screen active">
          <div className="g-panel">
            <h2 className="g-title gold">植物图鉴</h2>
            <div className="g-codex-list" id="codex-list">
              {CHARACTERS.map((c, i) => (
                <div className="g-codex-item" key={c.id}>
                  <h3>{i + 1}. {c.name}</h3>
                  <div className="g-codex-sub">{c.subtitle} · HP <span className="g-codex-hp">{MAX_HP}</span></div>
                  <p><b>普攻</b>{c.codex.attack || '—'}</p>
                  <p><b>E 技能</b>{c.codex.ability || '无 E 技能'}</p>
                  {c.codex.ult && <p><b>Q 大招</b>{c.codex.ult}</p>}
                </div>
              ))}
            </div>
            <div className="g-menu-actions">
              <Link href="/" className="g-btn ghost">返回</Link>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
