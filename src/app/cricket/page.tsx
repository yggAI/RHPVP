'use client';

/** 斗蛐蛐选择流：四步（CPU1 植物 → 难度 → CPU2 植物 → 难度），
 * 配置经 URL 查询参数传给 /play，观战镜头可自由切换。
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CHARACTERS } from '@/game/chars';
import StageScaler from '@/components/game/StageScaler';

const DIFFS: Array<[string, string]> = [['普通', 'normal'], ['困难', 'hard'], ['炼狱', 'inferno'], ['随机', 'random']];

const randomChar = () => Math.floor(Math.random() * CHARACTERS.length);

export default function CricketPage() {
  const router = useRouter();
  const [step, setStep] = useState(0); // 0: c1 → 1: d1 → 2: c2 → 3: d2
  const [c1, setC1] = useState(0);
  const [d1, setD1] = useState('hard');
  const [c2, setC2] = useState(0);

  const title = ['选择 CPU1 植物', '选择 CPU1 难度', '选择 CPU2 植物', '选择 CPU2 难度'][step];

  const pickChar = (idx: number) => {
    if (step === 0) { setC1(idx); setStep(1); }
    else { setC2(idx); setStep(3); }
  };
  const pickDiff = (diff: string) => {
    if (step === 1) { setD1(diff); setStep(2); }
    else router.push(`/play?mode=cricket&c1=${c1}&d1=${d1}&c2=${c2}&d2=${diff}`);
  };

  const back = () => {
    if (step === 0) router.push('/');
    else setStep(step - 1);
  };

  return (
    <>
      <StageScaler />
      <div className="game-stage">
        <section id="cpu-pick" className="game-screen active">
          <div className="g-panel">
            <h2 className="g-title">{title}</h2>
            {step === 0 || step === 2 ? (
              <div className="g-char-tabs" id="cpu-tabs">
                {CHARACTERS.map((c, i) => (
                  <button key={c.id} className="g-char-tab" onClick={() => pickChar(i)}>{c.name}</button>
                ))}
                <button className="g-char-tab" onClick={() => pickChar(randomChar())}>随机</button>
              </div>
            ) : (
              <div className="g-char-tabs" id="cpu-diff">
                {DIFFS.map(([label, diff]) => (
                  <button key={diff} className="g-char-tab" onClick={() => pickDiff(diff)}>{label}</button>
                ))}
              </div>
            )}
            <p className="g-hint">双方皮肤随机，进入后可切换观战镜头。</p>
            <div className="g-menu-actions">
              <button className="g-btn ghost" onClick={back}>返回</button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
