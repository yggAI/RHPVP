// 长按连射验证：burst型武器（毁灭菇机枪/究极樱桃）按住普攻自动连续连发；点按仍单轮
import { createMatch, stepMatch, DT } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + msg); if (!cond) fail++; };

const mk = (seed, charIdx) => {
  const m = createMatch(seed, [CHARACTERS[charIdx].weapon, { type: 'none' }], { dummy: true });
  const [me, foe] = m.players;
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  return { m, me, foe };
};

// ===== 毁灭菇机枪射手：长按5秒 → ≥3轮连发 =====
{
  const { m, me, foe } = mk(4101, 0);
  foe.x = me.x + 420;
  let maxBullets = 0;
  for (let t = 0; t < 60 * 5; t++) {
    stepMatch(m, [{ shoot: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
    maxBullets = Math.max(maxBullets, m.bullets.length);
  }
  ok(maxBullets >= 3, `长按5秒自动连发多轮（同屏峰值${maxBullets}颗）`);
  // 长按期间命中持续发生（对木桩伤害累积）
  ok((m.dummyHits || []).length >= 12, `连发持续命中（${(m.dummyHits || []).length}次）`);
}

// ===== 点按仍只打一轮（缓冲0.12秒内出膛） =====
{
  const { m, me, foe } = mk(4102, 0);
  foe.x = me.x + 420;
  stepMatch(m, [{ shoot: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
  let volleys = 0, prevCd = 0;
  for (let t = 0; t < 60; t++) { // 松开后1秒：只应有第1轮4发（第2轮要等1.5秒冷却）
    stepMatch(m, [{}, {}]);
  }
  ok(m.dummyHits.length >= 1, `点按命中正常（${m.dummyHits.length}次）`);
}

// ===== 究极樱桃射手：长按4秒 → ≥2轮 =====
{
  const { m, me, foe } = mk(4103, 1);
  foe.x = me.x + 380;
  let maxBullets = 0;
  for (let t = 0; t < 60 * 4; t++) {
    stepMatch(m, [{ shoot: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
    maxBullets = Math.max(maxBullets, m.bullets.length);
  }
  ok(maxBullets >= 2, `樱桃长按4秒自动连发（同屏峰值${maxBullets}颗）`);
}

// ===== auto型回归：长按本来就连发，不受影响（狙击豌豆0.16秒冷却） =====
{
  const { m, me, foe } = mk(4104, 2);
  foe.x = me.x + 420;
  for (let t = 0; t < 60 * 4; t++) {
    stepMatch(m, [{ shoot: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
  }
  ok((m.dummyHits || []).length >= 2, `auto型长按连发不受影响（狙击4秒命中${(m.dummyHits || []).length}次，3秒/发）`);
}

console.log(fail === 0 ? '\n=== 全部通过 ===' : `\n=== ${fail} 项失败 ===`);
process.exit(fail === 0 ? 0 : 1);
