'use client';

/** 大混战选择流：先选择是否加入玩家（加入则玩家操控植物先选），再输入 CPU 数量（3-20），
 * 依次选择每个 CPU 的植物与难度（含随机难度），配置经 URL 查询参数传给 /play。
 * 玩家参战时开局直接操控植物（WASD+鼠标），死亡后进入观战（跟随CPU/自由移动）。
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
  const [phase, setPhase] = useState<'join' | 'pchar' | 'count' | 'pick'>('join');
  const [join, setJoin] = useState(false); // 是否加入玩家
  const [pchar, setPchar] = useState<number | null>(null); // 玩家操控植物
  const [chars, setChars] = useState<number[]>([]);
  const [diffs, setDiffs] = useState<string[]>([]);
  const [pickPhase, setPickPhase] = useState<'char' | 'diff'>('char'); // 当前CPU的选角/难度小步

  const done = chars.length === count && diffs.length === count;
  const idx = chars.length + diffs.length; // 已完成的小步数

  const pickChar = (ci: number) => {
    setChars((c) => [...c, ci]);
    setPickPhase('diff');
  };
  const pickDiff = (d: string) => {
    const ds = [...diffs, d];
    setDiffs(ds);
    if (ds.length === count) {
      // 选完全部CPU难度与植物：直接开始大混战（玩家参战带 player=1&pchar）
      const playerQ = join ? `&player=1&pchar=${pchar ?? 0}` : '';
      router.push(`/play?mode=melee&count=${count}&chars=${chars.join(',')}&diffs=${ds.join(',')}${playerQ}`);
    }
    setPickPhase('char');
  };
  const back = () => {
    if (phase === 'join') { router.push('/'); return; }
    if (phase === 'pchar') { setPhase('join'); return; }
    if (phase === 'count') { setPhase(join ? 'pchar' : 'join'); return; }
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
            {phase === 'join' ? (
              <>
                <h2 className="g-title">大混战 · 是否加入玩家</h2>
                <div className="g-char-tabs">
                  <button className="g-char-tab" onClick={() => { setJoin(true); setPhase('pchar'); }}>加入玩家</button>
                  <button className="g-char-tab" onClick={() => { setJoin(false); setPchar(null); setPhase('count'); }}>纯 CPU 混战</button>
                </div>
                <p className="g-hint">加入玩家：你操控所选植物参战（P1），死亡后进入观战（跟随CPU/自由移动）。</p>
                <div className="g-menu-actions">
                  <button className="g-btn ghost" onClick={() => router.push('/')}>返回</button>
                </div>
              </>
            ) : phase === 'pchar' ? (
              <>
                <h2 className="g-title">选择你的操控植物</h2>
                <div className="g-char-tabs">
                  {CHARACTERS.map((c, i) => (
                    <button key={c.id} className={`g-char-tab${i === pchar ? ' active' : ''}`} onClick={() => setPchar(i)}>{c.name}</button>
                  ))}
                </div>
                <div className="g-menu-actions">
                  <button className="g-btn ghost" onClick={() => setPhase('join')}>返回</button>
                  <button className="g-btn" disabled={pchar == null} onClick={() => setPhase('count')}>下一步</button>
                </div>
              </>
            ) : phase === 'count' ? (
              <>
                <h2 className="g-title">大混战 · CPU 数量（3-20）{join ? ' · 你参战' : ''}</h2>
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
