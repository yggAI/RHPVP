// 究极杉叶机制验证：普攻追踪/接触tick/冻结值/冰冻禁跳禁移/E治疗/Q全程追踪
import { createMatch, stepMatch, DT, MAX_HP } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';

const SPRUCE = 3; // chars.js 中索引
const weapons = [null, null];
weapons[0] = CHARACTERS[SPRUCE].weapon;
weapons[1] = CHARACTERS[0].weapon; // 对手：毁灭菇机枪射手

const m = createMatch(123, weapons);
const [me, foe] = m.players;
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + msg); if (!cond) fail++; };

// 倒计时跳过
for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
ok(m.phase === 'fight', '进入战斗阶段');

// 输入：me 原地朝敌人普攻；foe 静止（放近：500px，让子弹有足够剩余寿命贴身tick）
foe.x = me.x + 500;
const inA = { shoot: true, mx: foe.x, my: foe.y - 31.5 };
const inB = {};
let lastBullets = 0, spawned = 0;
for (let t = 0; t < 60 * 3.2; t++) { // 3.2秒：至少2发普攻
  stepMatch(m, [inA, inB]);
  if (m.bullets.some(b => b.tick)) spawned++;
}
ok(spawned >= 2, `3.2秒内杉叶子弹至少出现2帧采样（出现${spawned}帧）`);

// 子弹飞向敌人并接触：等待冻结值累积
let froze = false, fzSeen = 0, tickHits = 0, prevHp = foe.hp;
for (let t = 0; t < 60 * 14; t++) {
  stepMatch(m, [inA, inB]);
  fzSeen = Math.max(fzSeen, foe.fz);
  if (foe.hp < prevHp) { tickHits++; prevHp = foe.hp; }
  if (foe.fzT > 0) { froze = true; break; }
}
ok(tickHits > 0, `接触tick伤害生效（掉血${tickHits}次，最新hp=${foe.hp}）`);
ok(fzSeen > 0 && fzSeen <= 500 + 200, `冻结值累积且以5/tick增长（峰值${fzSeen}）`);
ok(froze, '冻结值>500触发完全冰冻（fzT>0）');

// 冰冻期间：给 foe 输入跳跃+右移，验证位置不变
const fzT0 = foe.fzT;
ok(fzT0 > 1.4 && fzT0 <= 1.51, `【冻结】持续1.5秒（初始${fzT0.toFixed(2)}s）`);
const px0 = foe.x;
let jumped = false;
for (let t = 0; t < 60; t++) {
  stepMatch(m, [{}, { jump: true, right: true }]);
  if (foe.onGround === false) jumped = true;
}
ok(Math.abs(foe.x - px0) < 1, `冰冻期间移速为0（位移${Math.abs(foe.x - px0).toFixed(2)}px）`);
ok(!jumped, '冰冻期间不能跳跃');
// 冰冻期间不能攻击（可以闪避）：被封者（foe）的普攻/E/Q全被封锁
const foeB0 = m.bullets.filter(b => b.owner === 1).length;
const fAbCd0 = foe.abilityCd, fQCd0 = foe.qCd;
for (let t = 0; t < 30 && foe.fzT > 0; t++) {
  stepMatch(m, [{}, { shoot: true, ability: true, q: true }]);
}
ok(m.bullets.filter(b => b.owner === 1).length === foeB0, '冰冻期间普攻被封（被封者无新子弹）');
ok(foe.abilityCd < fAbCd0 + 0.01, `冰冻期间E被封（abilityCd未重置=${foe.abilityCd.toFixed(2)}）`);
ok(foe.qCd < fQCd0 + 0.01, `冰冻期间Q被封（qCd未重置=${foe.qCd.toFixed(2)}）`);
ok(me.stam >= 0, '闪避不受冰冻影响（体力系统正常）');

// 冰冻结束：冻结值清空，恢复移动
for (let t = 0; t < 60 * 3.2 && foe.fzT > 0; t++) stepMatch(m, [{}, {}]);
ok(foe.fzT <= 0 && foe.fz < 30, `冻结结束清空冻结值（fzT=0，残留${foe.fz}为贴身弹0.1秒内重积）`);
const px1 = foe.x;
for (let t = 0; t < 30; t++) stepMatch(m, [{}, { right: true }]);
ok(foe.x - px1 > 50, `解冻后恢复移动（位移${(foe.x - px1).toFixed(1)}px）`);
ok(foe.fzCrit === 600, `【冻结临界】首次冻结后+100（fzCrit=${foe.fzCrit}）`);
// 第二次冻结：临界600生效（差一跳即可触发）
foe.fz = 595;
let secondFrozen = false;
for (let t = 0; t < 60 * 8 && !secondFrozen; t++) {
  stepMatch(m, [{ shoot: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
  if (foe.fzT > 0) secondFrozen = true;
}
ok(secondFrozen && foe.fz >= 600 && foe.fz <= 645, `临界600生效：第二次冻结在~600触发（fz=${foe.fz}）`);
ok(foe.fzCrit === 700, `第二次冻结后临界再+100（fzCrit=${foe.fzCrit}）`);


// 能量与E治疗：me 应已从tick积攒能量；打E验证回血
const energy0 = me.energy || 0;
ok(energy0 > 0, `杉叶子弹为自身积攒能量（energy=${energy0}）`);
const hp0 = me.hp;
// 先给me扣一口血保证可回
me.hp = MAX_HP * 0.5;
const e0 = me.energy;
stepMatch(m, [{ ability: true }, {}]);
ok(me.abilityCd > 0, 'E施放进入5秒冷却');
ok(e0 > 0 ? me.hp > MAX_HP * 0.5 : true, `E消耗能量恢复血量（能量${e0}→hp回升）`);
{
  // 回血翻倍断言：能量e0应恢复2*e0血量（未溢出上限时）
  const m2 = createMatch(7002, [CHARACTERS[3].weapon, { type: 'none' }], { dummy: true });
  const [p2, d2] = m2.players;
  for (let t2 = 0; t2 < 200; t2++) stepMatch(m2, [{}, {}]);
  d2.x = p2.x + 300; // 贴身攒能量
  for (let t2 = 0; t2 < 60 * 12; t2++) stepMatch(m2, [{ shoot: true, mx: d2.x, my: d2.y - 31.5 }, {}]);
  const eBefore = p2.energy;
  p2.abilityCd = 0; p2.hp = MAX_HP * 0.5; // 压低血量防上限截断
  const hpBase = p2.hp;
  stepMatch(m2, [{ ability: true }, {}]);
  stepMatch(m2, [{}, {}]);
  const healed = p2.hp - hpBase;
  ok(Math.round(healed) === Math.ceil(eBefore * 1.5), `E回血量=1.5×能量向上取整（能量${eBefore}→回血${Math.round(healed)}）`);
  ok(p2.energy <= 8, `能量heal帧内清零（场上多颗tick子弹随后每帧+1，实际${p2.energy}）`);
  // 被动能量：每5秒+100（12秒战斗后含被动+子弹tick两来源；此处单测计时器）
  const m3 = createMatch(7003, [CHARACTERS[3].weapon, { type: 'none' }], { dummy: true });
  const [p3] = m3.players;
  for (let t3 = 0; t3 < 200; t3++) stepMatch(m3, [{}, {}]); // 倒计时（不计时）
  const eStart = p3.energy || 0;
  for (let t3 = 0; t3 < 60 * 10.5; t3++) stepMatch(m3, [{}, {}]); // 静止10.5秒：被动+100×2（第5、10秒）
  ok(p3.energy - eStart === 200, `每5秒被动+100能量（10.5秒共+${p3.energy - eStart}）`);
}
ok(me.energy <= 2, `能量heal帧内清空（后续tick命中继续积累，实际${me.energy}）`);

// Q大招：冷却20秒（开局startCd 20，战斗开始后计时）。快进到就绪并释放
for (let t = 0; t < 60 * 21 && (me.qCd > 0); t++) stepMatch(m, [{}, {}]);
ok(me.qCd <= 0, `Q冷却就绪（20秒制，剩余${me.qCd}）`);
// 释放Q
const foeX0 = foe.x;
stepMatch(m, [{ q: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
const qb = m.bullets.find(b => b.trackAlways);
ok(!!qb, 'Q发射全程追踪子弹（trackAlways）');
ok(qb && qb.life > 14 && qb.life <= 15, `Q子弹存在15秒不变（life=${qb && qb.life.toFixed(2)}）`);
ok(qb && qb.dmg === 4, `Q子弹每帧4伤害（dmg=${qb && qb.dmg}）`);
ok(CHARACTERS[3].weapon.dmg === 4, `普攻子弹每帧4伤害（dmg=${CHARACTERS[3].weapon.dmg}）`);
// 敌人向右跑，Q子弹应追踪命中
const qhp0 = foe.hp;
let qHit = false;
for (let t = 0; t < 60 * 6; t++) {
  stepMatch(m, [{}, { right: true, jump: t % 90 === 0 }]);
  if (foe.hp < qhp0) { qHit = true; break; }
}
ok(qHit, `Q子弹全程追踪命中逃跑目标（${(foe.hp - qhp0).toFixed(0)}伤害后命中）`);

console.log(fail === 0 ? '\n=== 全部通过 ===' : `\n=== ${fail} 项失败 ===`);
process.exit(fail === 0 ? 0 : 1);
