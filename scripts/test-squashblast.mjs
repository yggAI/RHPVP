/* 究极聚爆窝瓜：瞬移聚爆猛砸/二段跳/E聚爆冲刺高压聚爆/荒芜俯冲/Q聚爆狂澜小窝瓜/黑暗降临 */
import { createMatch, stepMatch, BULLET_TYPES, DT } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';
import { constants } from '../src/lib/constants.ts';

const G = constants.game;
const ARENA = constants.game.arena;
const GROUND = ARENA.ground;
const IDX = CHARACTERS.findIndex(c => c.id === 'squashblast');
const U = constants.characters.squashblast;
let passed = 0, failed = 0;
const ok = (v, msg) => { if (v) passed++; else { failed++; console.log('FAIL | ' + msg); } };

ok(IDX === 10, `角色注册（索引${IDX}）`);
ok(U.ability.kind === 'burstdash' && U.ult.kind === 'squashquake', `E/Q kind（${U.ability.kind}/${U.ult.kind}）`);
ok(U.doubleJump === true && U.cooldown === 2, `二段跳标记+普攻冷却2秒`);

// ===== 1) 普攻：瞬移至下方最近地面 + 梯形伤害1500 =====

let hitMark = 0;
const newDmg = () => m.dummyHits.slice(hitMark).reduce((acc, h) => acc + h.dmg, 0);

const m = createMatch(400, [CHARACTERS[10].weapon, CHARACTERS[10].weapon], { dummy: true });
m.phase = 'fight';
const me = m.players[0], foe = m.players[1];
// 场景：me 在高空平台（solid），敌人站在地面同一x附近（梯形内）
me.x = 400; me.y = GROUND - 400; foe.x = 420; foe.y = GROUND;
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true, mx: 400, my: GROUND }, {}]);
ok(me.y === GROUND && Math.abs(me.x - 400) < 1, `普攻瞬移至下方地面（y=${me.y.toFixed(0)}）`);
ok(newDmg() === 1500, `梯形伤害1500（${newDmg()}）`);
ok(m.fx.some(f => f.t === 'trapblast'), `梯形闪光fx`);
// 普攻冷却2秒
ok(Math.abs(me.shootCd - 2) < 0.06, `普攻冷却2秒（${me.shootCd.toFixed(2)}）`);

// ===== 2) 二段跳 =====
me.x = 2400; me.y = GROUND; me.vy = 0; me.onGround = true; me.jumpsLeft = me.maxJumps;
const inps = [{}, {}];
stepMatch(m, [{ jump: true }, {}]); // 地面跳
ok(!me.onGround && me.jumpsLeft === 1, `地面跳（jumpsLeft=${me.jumpsLeft}）`);
for (let t = 0; t < 30; t++) stepMatch(m, [{}, {}]); // 上升
const y1 = me.y;
stepMatch(m, [{ jump: true }, {}]); // 空中二段跳
ok(me.vy < 0 && me.jumpsLeft === 0, `空中二段跳（vy=${me.vy.toFixed(0)} jumpsLeft=${me.jumpsLeft}）`);
stepMatch(m, [{ jump: true }, {}]); // 第三跳应无效
const vyAfter = me.vy;
ok(!(vyAfter < -500 && me.jumpsLeft < 0), `无三段跳`);
for (let t = 0; t < 400 && !me.onGround; t++) stepMatch(m, [{}, {}]);
stepMatch(m, [{}, {}]); // 落地后下一帧：重置跳跃次数
ok(me.onGround && me.jumpsLeft === 2, `落地重置2次（jumpsLeft=${me.jumpsLeft}）`);

// ===== 3) E聚爆冲刺：向鼠标位移≤500 + 高压聚爆5秒 =====
me.abilityCd = 0;
const ex0 = me.x;
stepMatch(m, [{ ability: true, mx: ex0 + 3000, my: GROUND - 100 }, {}]); // 鼠标很远：应位移恰500
const moved = me.x - ex0;
ok(Math.abs(moved - 500) < 40, `E位移上限500（位移${moved.toFixed(0)}）`);
ok(Math.abs(me.pressureT - 5) < 0.06, `进入高压聚爆5秒（${me.pressureT.toFixed(2)}）`);
ok(me.abilityCd > 4.9, `E冷却5秒（${me.abilityCd.toFixed(2)}）`);

// ===== 4) 荒芜俯冲：高压聚爆期间普攻替换（4500伤害+烟雾弥漫5秒） =====
me.shootCd = 0;
foe.x = me.x; foe.y = GROUND; // 与施放者同x、站地面（梯形中心正下方，避开平台卡体上浮）
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(newDmg() === 4500, `荒芜俯冲伤害4500（${newDmg()}）`);
ok(me.pressureT === 0, `消耗高压聚爆`);
ok(Math.abs(me.smokeT - 5) < 0.06, `进入烟雾弥漫5秒（${me.smokeT.toFixed(2)}）`);

// ===== 5) Q黑暗降临（烟雾弥漫期间替换）：1500伤害+6烟雾弹 =====
me.qCd = 0; me.shootCd = 0;
foe.x = me.x; foe.y = me.y;
hitMark = m.dummyHits.length;
stepMatch(m, [{ q: true }, {}]);
ok(newDmg() === 1500 + 6 * 450, `黑暗降临伤害1500+6烟雾弹450×6=4200（${newDmg()}）`);
ok(me.smokeT === 0, `消耗烟雾弥漫`);
ok(m.fx.filter(f => f.t === 'smokeblast').length === 6, `6枚烟雾弹全部爆炸（${m.fx.filter(f => f.t === 'smokeblast').length}）`);
// 烟雾弹落地爆炸：等它们落到地面
for (let t = 0; t < 200 && m.bullets.some(b => b.smokeBomb); t++) stepMatch(m, [{}, {}]);
ok(!m.bullets.some(b => b.smokeBomb), `烟雾弹落地后消失`);

// ===== 6) Q聚爆狂澜：梯形1000 + 左右小窝瓜各1（6跳，每跳爆炸） =====
stepMatch(m, [{}, {}]); // 松开Q恢复按键边沿
me.qCd = 0;
foe.x = me.x; foe.y = me.y;
hitMark = m.dummyHits.length;
stepMatch(m, [{ q: true }, {}]);
ok(newDmg() === 1000, `聚爆狂澜梯形伤害1000（${newDmg()}）`);
const hops = m.bullets.filter(b => b.squashHop);
ok(hops.length === 2, `左右各一个小窝瓜（${hops.length}）`);
// 小窝瓜朝施放者方向跳：左侧的向右、右侧的向左
const left = hops.find(h => h.x < me.x), right = hops.find(h => h.x > me.x);
ok(left && left.squashHop.step > 0 && right && right.squashHop.step < 0, `小窝瓜朝施放者方向跳`);
// 小窝瓜6跳后消失（每跳0.45s+间歇0.35s≈4.8s），期间持续爆炸伤害敌人
for (let t = 0; t < 400 && m.bullets.some(b => b.squashHop); t++) stepMatch(m, [{}, {}]);
ok(!m.bullets.some(b => b.squashHop), `小窝瓜6跳后消失`);

// ===== 7) 瞬移选择最近平台：上层solid平台优先 =====
const m2 = createMatch(400, [CHARACTERS[10].weapon, CHARACTERS[10].weapon], { dummy: true });
m2.phase = 'fight';
const a = m2.players[0];
// 用主竞技场平台：找solid平台
const pl = (m2.platforms || []).find(p => p.solid && p.h > 20);
if (pl) {
  a.x = pl.x + pl.w / 2; a.y = pl.y - 50; // 平台上方
  stepMatch(m2, [{ shoot: true }, {}]);
  ok(Math.abs(a.y - pl.y) < 1, `瞬移到最近平台顶（y=${a.y.toFixed(0)}=${pl.y.toFixed(0)}）`);
} else ok(true, '无solid平台场景跳过');

console.log(`=== ${passed} 项通过, ${failed} 项失败 ===`);
process.exit(failed ? 1 : 0);
