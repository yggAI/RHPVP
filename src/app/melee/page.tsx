'use client';

/** 大混战选择流：先输入 CPU 数量（3-20），再依次选择每个 CPU 的植物与难度（含随机难度），
 * 配置经 URL 查询参数传给 /play。自由观战（WASD 平移 + 滚轮缩放视野），剩 1 名 CPU 获胜。
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CHARACTERS } from '@/game/chars';
import StageScaler from '@/components/game/StageScaler';

const DIFFS: Array<[string, string]> = [['普通', 'normal'], ['困难', 'hard'], ['炼狱', 'inferno'], ['随机', 'random']];

const randomChar = () => Math.floor(Math.random() * CHARACTERS.length);

export default function MeleePage() {
  const router = useRouter();
  const [count, setCount] = useState(5);
  const [phase, setPhase] = useState<'count' | 'pick'>('count');
  const [chars, setChars] = useState<number[]>([]);
  const [diffs, setDiffs] = useState<string[]>([]);
  const [pickPhase, setPickPhase] = useState<'char' | 'diff'>('char'); // 当前CPU的选角/难度小步

  const done = chars.length === count && diffs.length === count;
  const idx = chars.length + diffs.length; // 已完成的小步数

  const start = () => {
    router.push(`/play?mode=melee&count=${count}&chars=${chars.join(',')}&diffs=${diffs.join(',')}`);
  };

  const pickChar = (ci: number) => {
    setChars((c) => [...c, ci]);
    setPickPhase('diff');
  };
  const pickDiff = (d: string) => {
    setDiffs((ds) => [...ds, d]);
    setPickPhase('char');
  };
  const back = () => {
    if (phase === 'count') { router.push('/'); return; }
    if (pickPhase === 'char') {
      if (!chars.length) { setPhase('count'); return; }
      setChars((c) => c.slice(0, -1));
      setDiffs((ds) => ds.slice(0, -1));
      setPickPhase('diff');
    } else {
      setChars((c) => c.slice(0, -1));
      setPickPhase('char');
    }
  };

  return (
    <>
      <StageScaler />
      <div className="game-stage">
        <section id="melee-pick" className="game-screen active">
          <div className="g-panel" style={{ maxWidth: 1080 }}>
            {phase === 'count' ? (
              <>
                <h2 className="g-title">大混战 · CPU 数量（3-20）</h2>
                <div className="g-char-tabs">
                  {[3, 5, 8, 10, 15, 20].map((n) => (
                    <button key={n} className={`g-char-tab${n === count ? ' active' : ''}`} onClick={() => setCount(n)}>{n}</button>
                  ))}
                </div>
                <input
                  type="number" min={3} max={20} value={count}
                  onChange={(e) => setCount(Math.max(3, Math.min(20, Number(e.target.value) || 3)))}
                  className="g-input" style={{ width: 140, margin: '12px auto', display: 'block', textAlign: 'center' }}
                />
                <p className="g-hint">地图为标准地图的3倍，CPU 随机出生在地图各个位置，最后存活的 CPU 获胜。</p>
                <div className="g-menu-actions">
                  <button className="g-btn ghost" onClick={() => router.push('/')}>返回</button>
                  <button className="g-btn" onClick={() => setPhase('pick')}>下一步</button>
                </div>
              </>
            ) : (
              <>
                <h2 className="g-title">
                  {pickPhase === 'char' ? `选择 CPU${chars.length + 1} 植物` : `选择 CPU${chars.length} 难度`}
                  <span style={{ fontSize: '0.7em', color: '#8b94a3' }}>（{idx}/{count * 2}）</span>
                </h2>
                {pickPhase === 'char' ? (
                  <div className="g-char-tabs">
                    {CHARACTERS.map((c, i) => (
                      <button key={c.id} className="g-char-tab" onClick={() => pickChar(i)}>{c.name}</button>
                    ))}
                    <button className="g-char-tab" onClick={() => pickChar(randomChar())}>随机</button>
                  </div>
                ) : (
                  <div className="g-char-tabs">
                    {DIFFS.map(([label, diff]) => (
                      <button key={diff} className="g-char-tab" onClick={() => pickDiff(diff)}>{label}</button>
                    ))}
                  </div>
                )}
                {done && (
                  <div className="g-menu-actions">
                    <button className="g-btn" onClick={start}>开始大混战</button>
                  </div>
                )}
                <div className="g-menu-actions">
                  <button className="g-btn ghost" onClick={back}>返回上一步</button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
