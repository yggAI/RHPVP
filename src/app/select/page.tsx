'use client';

/** 选角：卡片选择角色、卡片内缩略图切换皮肤。
 * 选定后写本地偏好并跳回主菜单，经 URL 查询参数 ?char=&skin= 同步展示。
 */

import { useRouter } from 'next/navigation';
import { CHARACTERS } from '@/game/chars';
import { useSelection, useSkins, writeSelection, writeSkins } from '@/lib/prefs';
import StageScaler from '@/components/game/StageScaler';

export default function SelectPage() {
  const router = useRouter();
  const skins = useSkins();
  const sel = useSelection();

  const selectSkin = (charId: string, j: number) => {
    writeSkins({ ...skins, [charId]: j }); // notify → useSkins 重渲染
  };

  const choose = (i: number) => {
    const c = CHARACTERS[i];
    const skin = skins[c.id] ?? 0;
    writeSelection(i, skin);
    router.push(`/?char=${i}&skin=${skin}`);
  };

  return (
    <>
      <StageScaler />
      <div className="game-stage">
        <section id="char-select" className="game-screen active">
          <div className="g-panel" style={{ maxWidth: 1080 }}>
            <h1 className="g-logo">选择<span style={{ display: 'inline', fontSize: '1em', letterSpacing: 0 }}>角色</span></h1>
            <p className="g-tagline">点击卡片选择角色 · 卡片内可切换皮肤</p>
            <div className="g-char-grid" id="char-grid">
              {CHARACTERS.map((c, i) => {
                const cur = skins[c.id] ?? 0;
                const hasSkins = c.skins.length > 1;
                return (
                  <button
                    key={c.id}
                    className={`g-char-card${i === sel.char ? ' active' : ''}`}
                    onClick={() => choose(i)}
                  >
                    <div><img src={c.skins[cur].file} alt={c.name} /></div>
                    <div className="g-cc-name">{c.name}</div>
                    <div className="g-cc-sub">{c.subtitle}</div>
                    {hasSkins && (
                      <div className="g-cc-skins">
                        {c.skins.map((sk, j) => (
                          <span
                            key={sk.id}
                            className={`g-cs-thumb${j === cur ? ' on' : ''}`}
                            title={sk.name}
                            onClick={(e) => { e.stopPropagation(); selectSkin(c.id, j); }}
                          >
                            <img src={sk.file} alt={sk.name} />
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="g-menu-actions">
              <button className="g-btn ghost" onClick={() => router.push('/')}>返回</button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
