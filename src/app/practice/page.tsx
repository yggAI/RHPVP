'use client';

/** 单人练习选择流：两步（对手植物 → 难度），配置经 URL 查询参数传给 /play。 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CHARACTERS } from '@/game/chars';
import StageScaler from '@/components/game/StageScaler';

const DIFFS: Array<[string, string]> = [['普通', 'normal'], ['困难', 'hard'], ['炼狱', 'inferno'], ['随机', 'random']];

const randomChar = () => Math.floor(Math.random() * CHARACTERS.length);

export default function PracticePage() {
  const router = useRouter();
  const [step, setStep] = useState(0); // 0 选对手植物 1 选难度
  const [cpu, setCpu] = useState(0);

  const start = (diff: string) => {
    router.push(`/play?mode=practice&cpu=${cpu}&diff=${diff}`);
  };

  return (
    <>
      <StageScaler />
      <div className="game-stage">
        <section id="cpu-pick" className="game-screen active">
          <div className="g-panel">
            <h2 className="g-title">{step === 0 ? '选择对手植物' : '选择对手难度'}</h2>
            {step === 0 ? (
              <div className="g-char-tabs" id="cpu-tabs">
                {CHARACTERS.map((c, i) => (
                  <button key={c.id} className="g-char-tab" onClick={() => { setCpu(i); setStep(1); }}>{c.name}</button>
                ))}
                <button className="g-char-tab" onClick={() => { setCpu(randomChar()); setStep(1); }}>随机对手</button>
              </div>
            ) : (
              <div className="g-char-tabs" id="cpu-diff">
                {DIFFS.map(([label, diff]) => (
                  <button key={diff} className="g-char-tab" onClick={() => start(diff)}>{label}</button>
                ))}
              </div>
            )}
            <p className="g-hint">对手皮肤随机。</p>
            <div className="g-menu-actions">
              <button className="g-btn ghost" onClick={() => (step === 0 ? router.push('/') : setStep(0))}>返回</button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
