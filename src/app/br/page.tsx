'use client';

/** 大逃杀选择流：先选择是否加入玩家（猎物身份），
 * 加入玩家→猎物=玩家（先选玩家植物）；不加入→猎物=CPU（选猎物植物+难度）。
 * 接着选追捕者数量 N（2-20），依次选择每个追捕者的植物与难度（含随机难度）。
 * 猎物 1.5N 倍血量、N 倍伤害；追捕者互不伤害/不阻挡/不索敌；大地图随机出生（可在空中）。
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CHARACTERS } from '@/game/chars';
import StageScaler from '@/components/game/StageScaler';

const DIFFS: Array<[string, string]> = [['普通', 'normal'], ['困难', 'hard'], ['炼狱', 'inferno'], ['随机', 'random']];

const randomChar = () => Math.floor(Math.random() * CHARACTERS.length);

export default function BrPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<'join' | 'prey' | 'preydiff' | 'count' | 'pick'>('join');
  const [join, setJoin] = useState(false); // 是否加入玩家（猎物=玩家）
  const [pchar, setPchar] = useState<number | null>(null); // 玩家（猎物）植物
  const [preyChar, setPreyChar] = useState<number | null>(null); // CPU猎物植物
  const [preyDiff, setPreyDiff] = useState<string | null>(null); // CPU猎物难度
  const [n, setN] = useState(5);
  const [chars, setChars] = useState<number[]>([]);
  const [diffs, setDiffs] = useState<string[]>([]);
  const [pickPhase, setPickPhase] = useState<'char' | 'diff'>('char');

  const idx = chars.length + diffs.length;

  const start = (ns: number[], ds: string[]) => {
    const base = `mode=br&n=${n}&chars=${ns.join(',')}&diffs=${ds.join(',')}`;
    const url = join
      ? `/play?${base}&player=1&pchar=${pchar ?? 0}`
      : `/play?${base}&pc=${preyChar ?? 0}&pd=${preyDiff ?? 'hard'}`;
    router.push(url);
  };
  const pickChar = (ci: number) => {
    setChars((c) => [...c, ci]);
    setPickPhase('diff');
  };
  const pickDiff = (d: string) => {
    const ds = [...diffs, d];
    setDiffs(ds);
    if (ds.length === n) start(chars, ds); // 选完开始
    setPickPhase('char');
  };
  const back = () => {
    if (phase === 'join') { router.push('/'); return; }
    if (phase === 'prey') { setPhase('join'); return; }
    if (phase === 'preydiff') { setPhase('prey'); return; }
    if (phase === 'count') { setPhase(join ? 'join' : 'preydiff'); return; }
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
        <section id="br-pick" className="game-screen active">
          <div className="g-panel" style={{ maxWidth: 1080 }}>
            {phase === 'join' ? (
              <>
                <h2 className="g-title">大逃杀 · 是否加入玩家</h2>
                <div className="g-char-tabs">
                  <button className="g-char-tab" onClick={() => { setJoin(true); setPhase('prey'); }}>加入玩家（猎物）</button>
                  <button className="g-char-tab" onClick={() => { setJoin(false); setPhase('prey'); }}>纯 CPU（CPU 猎物）</button>
                </div>
                <p className="g-hint">猎物有 1.5N 倍血量与 √N 倍伤害，被全部追捕者追杀；追捕者互不伤害、不阻挡子弹、不互相索敌。</p>
                <div className="g-menu-actions">
                  <button className="g-btn ghost" onClick={() => router.push('/')}>返回</button>
                </div>
              </>
            ) : phase === 'prey' ? (
              <>
                <h2 className="g-title">{join ? '选择你的植物（猎物）' : '选择猎物 CPU 植物'}</h2>
                <div className="g-char-tabs">
                  {CHARACTERS.map((c, i) => (
                    <button key={c.id} className={`g-char-tab${(join ? pchar : preyChar) === i ? ' active' : ''}`} onClick={() => (join ? setPchar(i) : setPreyChar(i))}>{c.name}</button>
                  ))}
                  {!join && <button className="g-char-tab" onClick={() => setPreyChar(randomChar())}>随机</button>}
                </div>
                <div className="g-menu-actions">
                  <button className="g-btn ghost" onClick={() => setPhase('join')}>返回</button>
                  <button className="g-btn" disabled={(join ? pchar : preyChar) == null} onClick={() => setPhase(join ? 'count' : 'preydiff')}>下一步</button>
                </div>
              </>
            ) : phase === 'preydiff' ? (
              <>
                <h2 className="g-title">选择猎物 CPU 难度</h2>
                <div className="g-char-tabs">
                  {DIFFS.filter(([label]) => label !== '随机').map(([label, diff]) => (
                    <button key={diff} className="g-char-tab" onClick={() => { setPreyDiff(diff); setPhase('count'); }}>{label}</button>
                  ))}
                </div>
                <div className="g-menu-actions">
                  <button className="g-btn ghost" onClick={() => setPhase('prey')}>返回</button>
                </div>
              </>
            ) : phase === 'count' ? (
              <>
                <h2 className="g-title">大逃杀 · 追捕者数量（2-20）{join ? ' · 你是猎物' : ''}</h2>
                <div className="g-char-tabs">
                  {[2, 3, 5, 8, 10, 15, 20].map((v) => (
                    <button key={v} className={`g-char-tab${v === n ? ' active' : ''}`} onClick={() => setN(v)}>{v}</button>
                  ))}
                </div>
                <input
                  type="number" min={2} max={20} value={n}
                  onChange={(e) => setN(Math.max(2, Math.min(20, Number(e.target.value) || 2)))}
                  className="g-input" style={{ width: 140, margin: '12px auto', display: 'block', textAlign: 'center' }}
                />
                <p className="g-hint">猎物血量 = 1.5×{n} = {(1.5 * n).toFixed(1)} 倍，伤害 = √{n} ≈ {Math.sqrt(n).toFixed(2)} 倍；追捕者将随机出生（可在空中）。</p>
                <div className="g-menu-actions">
                  <button className="g-btn ghost" onClick={back}>返回</button>
                  <button className="g-btn" onClick={() => setPhase('pick')}>下一步</button>
                </div>
              </>
            ) : (
              <>
                <h2 className="g-title">
                  {pickPhase === 'char' ? `选择追捕者 CPU${chars.length + 1} 植物` : `选择追捕者 CPU${chars.length} 难度`}
                  <span style={{ fontSize: '0.7em', color: '#8b94a3' }}>（{idx}/{n * 2}）</span>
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
