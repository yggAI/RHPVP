// 究极仙人掌专项：普攻500+50冻结值 / E扫射38发角度序列与规格 / Q两波共76发 / 冻结触发与扫射不受冻结影响 / 冷却
import { createMatch, stepMatch, DT, SWEEP_ANGLES } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + msg); if (!cond) fail++; };
const CACTUS = 6; // 数组索引
const RAD2DEG = 180 / Math.PI;

// ===== 场景1：仙人掌 vs 真实对手（血量结算） =====
const m = createMatch(6001, [CHARACTERS[CACTUS].weapon, CHARACTERS[0].weapon]);
const [me, foe] = m.players;
for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
ok(m.phase === 'fight', '进入战斗阶段');
ok(m.weapons[0].type === 'auto' && m.weapons[0].dmg === 500 && m.weapons[0].cooldown === 1.5, '普攻配置：1.5秒一发500');
ok(m.weapons[0].bt === 10, '弹型：水晶尖刺（bt10）');
ok(me.abilityCd > 9.5 && me.abilityCd <= 10 && me.qCd > 19.5 && me.qCd <= 20, `E/Q开局冷却10/20（${me.abilityCd.toFixed(1)}/${me.qCd.toFixed(1)}）`);

// 普攻一发：500伤害 + 50冻结值
foe.x = me.x + 380;
const hp0 = foe.hp;
stepMatch(m, [{ shoot: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
stepMatch(m, [{ mx: foe.x, my: foe.y - 31.5 }, {}]);
let hits = 0;
for (let t = 0; t < 60 && hits === 0; t++) {
  stepMatch(m, [{ mx: foe.x, my: foe.y - 31.5 }, {}]);
  if (foe.hp < hp0) hits++;
}
ok(hp0 - foe.hp === 500, `普攻命中500（实际${hp0 - foe.hp}）`);
ok(foe.fz === 50, `命中附加50冻结值（fz=${foe.fz}）`);

// ===== 普攻冻结临界：11发命中触发【冻结】 =====
const m2 = createMatch(6002, [CHARACTERS[CACTUS].weapon, { type: 'none' }], { dummy: true });
const [me2, dummy] = m2.players;
for (let t = 0; t < 200; t++) stepMatch(m2, [{}, {}]);
dummy.x = me2.x + 380;
me2.abilityCd = 0; me2.qCd = 0;
let frozen = false, shotN = 0;
for (let t = 0; t < 60 * 24 && !frozen; t++) {
  stepMatch(m2, [{ shoot: true, mx: dummy.x, my: dummy.y - 31.5 }, {}]);
  shotN++;
  if (dummy.fzT > 0) frozen = true;
}
ok(frozen, `普攻${Math.ceil(shotN / 60) + 1}发内触发冻结（fzT=${dummy.fzT.toFixed(2)}）`);
ok(dummy.fzCrit === 600, `冻结后临界+100（${dummy.fzCrit}）`);

// ===== E扫射：38发，角度序列/规格/弹速 =====
const m3 = createMatch(6003, [CHARACTERS[CACTUS].weapon, { type: 'none' }], { dummy: true });
const [me3, dummy3] = m3.players;
for (let t = 0; t < 200; t++) stepMatch(m3, [{}, {}]);
dummy3.x = me3.x + 500; // 稍远：命中较少，方便按出膛顺序收集
me3.abilityCd = 0;
// 身份集合：出膛即记录（fx/bullets 用对象身份，过期不影响计数）
const shotSeen = new Set(), bulletLog = [];
let casted = false, sweepFrames = 0, cdAtCast = -1;
for (let t = 0; t < 60 * 3.5; t++) {
  if (!casted) {
    stepMatch(m3, [{ ability: true, mx: me3.x + 300, my: me3.y - 34.75 }, {}]); // 基准方向：水平向右
    if (me3.sweepE) { casted = true; cdAtCast = me3.abilityCd; }
    continue;
  }
  m3.bullets.forEach((b) => {
    if (b.owner === 0 && b.bt === 10 && !shotSeen.has(b)) {
      shotSeen.add(b);
      bulletLog.push({ vx: b.vx, vy: b.vy, dmg: b.dmg, sz: b.sz, r: b.r, fz: b.freezeAdd });
    }
  });
  stepMatch(m3, [{ mx: me3.x + 300, my: me3.y - 34.75 }, {}]);
  if (me3.sweepE) sweepFrames++; // 只统计扫射态帧
}
ok(casted, 'E施放进入扫射状态');
ok(cdAtCast > 9.5 && cdAtCast <= 10, `E冷却10秒（施放时${cdAtCast.toFixed(1)}）`);
ok(bulletLog.length === 38, `扫射共38发（实际${bulletLog.length}）`);
ok(sweepFrames >= 85 && sweepFrames <= 96, `扫射历时约1.5秒（${(sweepFrames / 60).toFixed(2)}秒）`);
const degs = bulletLog.map((b) => Math.round(Math.atan2(b.vy, b.vx) * RAD2DEG));
ok(SWEEP_ANGLES.length === 38 && SWEEP_ANGLES[0] === 0 && SWEEP_ANGLES[9] === 45 && SWEEP_ANGLES[10] === 45 && SWEEP_ANGLES[37] === 0,
  '角度序列：0..45..45,40..0..-5..-45,-40..0（38个）');
ok(degs.every((d, i) => Math.abs(d - SWEEP_ANGLES[i]) <= 1), `逐发角度匹配序列（偏差≤1°）`);
ok(bulletLog.every((b) => b.dmg === 500 && b.sz === 36.75 && b.r === 14 && b.fz === 35), '规格：500伤害/150%大小(36.75)/+35冻结值');
ok(bulletLog.every((b) => Math.abs(Math.hypot(b.vx, b.vy) - 980) < 2), '弹速：普通子弹速度980');
ok(!me3.sweepE && !me3.sweepQ, '扫射结束状态清空（E/Q槽位）');

// ===== 冻结中扫射不中断 =====
{
  const m4 = createMatch(6004, [CHARACTERS[CACTUS].weapon, { type: 'none' }], { dummy: true });
  const [p, d4] = m4.players;
  for (let t = 0; t < 200; t++) stepMatch(m4, [{}, {}]);
  d4.x = p.x + 500;
  p.abilityCd = 0;
  let cast = false, seen = 0, frozeAt = -1;
  const seenSet = new Set();
  for (let t = 0; t < 60 * 3.5; t++) {
    if (!cast) { stepMatch(m4, [{ ability: true, mx: p.x + 300, my: p.y - 34.75 }, {}]); if (p.sweepE) cast = true; continue; }
    if (t === 30) { p.fzT = 1.5; frozeAt = t; } // 扫射中段被冻结1.5秒
    m4.bullets.forEach((b) => { if (b.owner === 0 && b.bt === 10 && !seenSet.has(b)) { seenSet.add(b); seen++; } });
    stepMatch(m4, [{ mx: p.x + 300, my: p.y - 34.75 }, {}]);
  }
  ok(cast && frozeAt > 0, '扫射中被冻结（fzT=1.5）');
  ok(seen === 38, `冻结不打断扫射：仍打满38发（实际${seen}）`);
  ok(d4.fzT > 0 || d4.fz > 0, '扫射命中给木桩累积冻结值');
}

// ===== Q水晶风暴：4秒内两波共76发，波2重新捕捉鼠标方向 =====
{
  const m5 = createMatch(6005, [CHARACTERS[CACTUS].weapon, { type: 'none' }], { dummy: true });
  const [p, d5] = m5.players;
  for (let t = 0; t < 200; t++) stepMatch(m5, [{}, {}]);
  d5.x = p.x + 120; // 近距：波1多角度弹命中
  p.abilityCd = 99; p.qCd = 0;
  const seen = new Set();
  let cast = false, castT = -1, wave1End = -1, wave2Base = null, total = 0, qAtCast = -1, prevWaves = -1, wave2On = false, dummyFroze = false;
  for (let t = 0; t < 60 * 5; t++) {
    if (!cast) {
      stepMatch(m5, [{ q: true, mx: p.x + 300, my: p.y - 34.75 }, {}]); // 波1基准：水平向右
      if (p.sweepQ) { cast = true; castT = t; qAtCast = p.qCd; prevWaves = p.qWaves; }
      continue;
    }
    if (d5.fzT > 0) dummyFroze = true;
    m5.bullets.forEach((b) => {
      if (b.owner === 0 && b.bt === 10 && !seen.has(b)) {
        seen.add(b); total++;
        if (wave2On && wave2Base === null) wave2Base = Math.atan2(b.vy, b.vx) * RAD2DEG;
      }
    });
    if (prevWaves === 1 && p.qWaves === 0) { wave1End = t; wave2On = true; } // 波1结束→波2启动
    prevWaves = p.qWaves;
    // 施放0.5秒后把鼠标移到上方：波1基准已在施放时锁定（仍水平）；波2发动时重新捕捉到向上方向
    const aim = (t - castT) >= 30 ? { mx: p.x + 300, my: p.y - 700 } : { mx: p.x + 300, my: p.y - 34.75 };
    stepMatch(m5, [aim, {}]);
  }
  ok(cast && qAtCast === 20, `Q施放且冷却20（${qAtCast}）`);
  ok(total === 76, `两波共76发（实际${total}）`);
  ok(wave1End > 50 && wave1End < 70, `波1约1秒后结束（第${(wave1End / 60).toFixed(2)}秒）`);
  ok(wave2Base !== null && wave2Base < -20, `波2重新捕捉鼠标方向（首发${wave2Base?.toFixed(1)}°）`);
  ok(dummyFroze, 'Q扫射命中触发木桩冻结（期间fzT>0）');
}

// ===== Q不覆盖进行中的E：E中途施放Q，E仍打满38发，两槽位并发 =====
{
  const m6 = createMatch(6006, [CHARACTERS[CACTUS].weapon, { type: 'none' }], { dummy: true });
  const [p, d6] = m6.players;
  for (let t = 0; t < 200; t++) stepMatch(m6, [{}, {}]);
  p.abilityCd = 0; p.qCd = 0;
  const seen6 = new Set();
  let eCast = false, qCastAt = -1, eSurvived = false, eDone = false;
  for (let t = 0; t < 60 * 3.5; t++) {
    if (!eCast) {
      stepMatch(m6, [{ ability: true, mx: p.x + 300, my: p.y - 34.75 }, {}]);
      if (p.sweepE) eCast = true;
      continue;
    }
    if (qCastAt < 0 && t === 18) { // E进行0.3秒后施放Q
      stepMatch(m6, [{ q: true, mx: p.x + 300, my: p.y - 34.75 }, {}]);
      qCastAt = t;
      continue;
    }
    m6.bullets.forEach((b) => { if (b.owner === 0 && b.bt === 10) seen6.add(b); });
    if (qCastAt > 0 && p.sweepE && p.sweepQ) eSurvived = true;
    if (qCastAt > 0 && !p.sweepE && eSurvived) eDone = true;
    const aim = p.qWaves > 0 ? { mx: p.x + 300, my: p.y - 700 } : { mx: p.x + 300, my: p.y - 34.75 };
    stepMatch(m6, [aim, {}]);
  }
  ok(eCast && qCastAt > 0, 'E进行0.3秒后施放Q');
  ok(eSurvived, 'Q施放后E扫射仍在进行（未被覆盖）');
  ok(eDone, 'E扫射完整打完38发');
  ok(seen6.size === 38 + 76, `并发总量=E38+Q76发（实际${seen6.size}）`);
}

console.log(fail === 0 ? '\n=== 全部通过 ===' : `\n=== ${fail} 项失败 ===`);
process.exit(fail === 0 ? 0 : 1);
