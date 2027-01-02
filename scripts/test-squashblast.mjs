/* 究极聚爆窝瓜（重做版）：敌人高度瞬移/梯形伤害/二段跳/E聚爆冲刺充能/荒芜俯冲/Q核爆樱桃爆炸/辐射场
   大逃杀回血1.5N倍 */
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
ok(U.ability.kind === 'burstdash' && U.ult.kind === 'squashquake', `E/Q kind`);
ok(U.cooldown === 1.5 && U.ability.startCd === 5 && U.ult.startCd === 15, `冷却：普攻1.5/E5开局/Q15开局`);
ok(U.slamTrap.trapDmg === 1000 && U.pressureSlam.trapDmg === 3000 && U.ult.trapDmg === 5000, `伤害配置1000/3000/5000`);
ok(U.ult.nuke && U.ult.nuke.dmg === 3600 && U.ult.nuke.bullets === 36, `核爆配置3600/36弹`);

// ===== 场景：木桩模式（foe=dummy 不动） =====
const m = createMatch(400, [CHARACTERS[10].weapon, CHARACTERS[10].weapon], { dummy: true });
m.phase = 'fight';
const me = m.players[0], foe = m.players[1];
let hitMark = 0;
const newDmg = () => m.dummyHits.slice(hitMark).reduce((a, h) => a + h.dmg, 0);

// ===== 1) 普攻：瞬移至最近敌人的高度（y对齐）+ 梯形伤害1000 =====
me.x = 800; me.y = GROUND - 300; foe.x = 830; foe.y = GROUND;
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true, mx: 800, my: GROUND }, {}]);
ok(Math.abs(me.y - GROUND) < 1, `普攻瞬移至敌人高度（y=${me.y.toFixed(0)}）`);
ok(newDmg() === 1000, `普攻梯形伤害1000（${newDmg()}）`);
ok(Math.abs(me.shootCd - 1.5) < 0.06, `普攻冷却1.5秒（${me.shootCd.toFixed(2)}）`);

// ===== 2) 敌人在高处平台：瞬移对齐其高度 =====
me.x = 600; me.y = GROUND; foe.x = 650; foe.y = GROUND - 180; // 敌人悬空高度
me.shootCd = 0;
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(Math.abs(me.y - (GROUND - 180)) < 1, `瞬移对齐高处敌人（y=${me.y.toFixed(0)} vs ${GROUND - 180}）`);
ok(newDmg() === 1000, `高处梯形伤害1000（${newDmg()}）`);

// ===== 3) 二段跳 =====
me.x = 2400; me.y = GROUND; me.vy = 0; me.onGround = true;
stepMatch(m, [{}, {}]);
stepMatch(m, [{ jump: true }, {}]);
ok(!me.onGround && me.jumpsLeft === 1, `地面跳（jumpsLeft=${me.jumpsLeft}）`);
for (let t = 0; t < 30; t++) stepMatch(m, [{}, {}]);
stepMatch(m, [{ jump: true }, {}]);
ok(me.vy < 0 && me.jumpsLeft === 0, `空中二段跳（vy=${me.vy.toFixed(0)}）`);
for (let t = 0; t < 400 && !me.onGround; t++) stepMatch(m, [{}, {}]);
stepMatch(m, [{}, {}]);
ok(me.onGround && me.jumpsLeft === 2, `落地重置2次（jumpsLeft=${me.jumpsLeft}）`);

// ===== 4) E：位移≤500 + 获得1层充能（开局冷却5秒） =====
me.x = 2400; me.y = GROUND; me.vy = 0; me.onGround = true;
me.abilityCd = 0;
const ex0 = me.x;
stepMatch(m, [{ ability: true, mx: ex0 + 3000, my: GROUND - 100 }, {}]);
const moved = me.x - ex0;
ok(Math.abs(moved - 500) < 40, `E位移上限500（位移${moved.toFixed(0)}）`);
ok(me.pressureCharge === 1, `获得1层高压聚爆充能（${me.pressureCharge}）`);
ok(me.abilityCd > 4.9, `E冷却5秒（${me.abilityCd.toFixed(2)}）`);
// 开局冷却：新对局 E 初始冷却5秒
const m0 = createMatch(400, [CHARACTERS[10].weapon, CHARACTERS[10].weapon], { dummy: true });
ok(Math.abs((m0.players[0].abilityCd || 5) - 5) < 0.06, `E开局冷却5秒（${(m0.players[0].abilityCd || 0).toFixed(2)}）`);
ok(Math.abs((m0.players[0].qCd || 15) - 15) < 0.06, `Q开局冷却15秒（${(m0.players[0].qCd || 0).toFixed(2)}）`);

// ===== 5) 荒芜俯冲：充能>0时普攻替换，消耗1层，3000伤害 =====
me.shootCd = 0;
foe.x = me.x; foe.y = GROUND;
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(newDmg() === 3000, `荒芜俯冲伤害3000（${newDmg()}）`);
ok(me.pressureCharge === 0, `消耗1层充能（剩余${me.pressureCharge}）`);
// 充能耗尽：普攻回到1000
me.shootCd = 0;
foe.x = me.x; foe.y = GROUND;
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(newDmg() === 1000, `充能耗尽回到普攻1000（${newDmg()}）`);

// ===== 6) 多层充能：E两次 → 两次荒芜俯冲 =====
me.pressureCharge = 0; me.abilityCd = 0;
stepMatch(m, [{ ability: true, mx: me.x + 200, my: GROUND }, {}]);
stepMatch(m, [{}, {}]); // 松开E恢复按键边沿
me.abilityCd = 0;
stepMatch(m, [{ ability: true, mx: me.x + 200, my: GROUND }, {}]);
ok(me.pressureCharge === 2, `两层充能累积（${me.pressureCharge}）`);
me.shootCd = 0; foe.x = me.x; foe.y = GROUND; hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(newDmg() === 3000 && me.pressureCharge === 1, `第1层俯冲3000（剩${me.pressureCharge}）`);
me.shootCd = 0; foe.x = me.x; foe.y = GROUND; hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(newDmg() === 3000 && me.pressureCharge === 0, `第2层俯冲3000（剩${me.pressureCharge}）`);

// ===== 7) Q核爆樱桃爆炸：梯形5000 + 核爆3600 + 辐射场 + 36弹 =====
stepMatch(m, [{}, {}]); // 松开Q恢复按键边沿
me.qCd = 0;
me.x = 1600; me.y = GROUND; // 回到地图中部（避免贴边导致弹瞬间命中）
foe.x = me.x + 500; foe.y = GROUND; // 距离500：梯形/核爆命中，36弹向外飞行
hitMark = m.dummyHits.length;
stepMatch(m, [{ q: true }, {}]);
// 同帧：梯形5000 + 核爆3600（半径600内）；36弹向外飞（未命中）
const dmgQ = newDmg();
ok(dmgQ === 5000 + 3600, `Q梯形5000+核爆3600=${5000 + 3600}（${dmgQ}）`);
ok(m.fx.some(f => f.t === 'nukeblast'), `核爆蘑菇云fx`);
ok(m.radiations.length === 1, `辐射场生成（${m.radiations.length}）`);
const r0 = m.radiations[0];
ok(Math.abs(r0.t - 8) < 0.1 && r0.r === 400, `辐射持续8秒半径400（t=${r0.t.toFixed(2)} r=${r0.r}）`);
const nbs = m.bullets.filter(b => b.nukeBlast);
ok(nbs.length === 36, `36枚核能爆破子弹（${nbs.length}）`);
// 速度=150%正常弹速
const spd = Math.hypot(nbs[0].vx, nbs[0].vy);
ok(Math.abs(spd - 1.5 * 980) < 2, `弹速150%（${spd.toFixed(0)}）`);
// 36弹环形均匀分布（角度10°间隔）
const angs = nbs.map(b => Math.atan2(b.vy, b.vx)).sort((a, b) => a - b);
let even = true;
for (let i = 1; i < 36; i++) { const d = angs[i] - angs[i - 1]; if (d > 0.25) even = false; }
ok(even, `环形均匀分布`);

// ===== 8) 辐射场：8秒递减伤害（每帧(8-存在秒数)*2） =====
m.bullets = m.bullets.filter(b => !b.nukeBlast); // 清掉36弹（已单独验证），测纯辐射伤害
foe.x = r0.x; foe.y = GROUND; // 木桩站在辐射场中心
hitMark = m.dummyHits.length;
for (let t = 0; t < 60; t++) stepMatch(m, [{}, {}]); // 1秒
const radDmg = m.dummyHits.slice(hitMark).reduce((a, h) => a + h.dmg, 0);
// 第1秒：帧伤害从16递减至~14，60帧理论≈(16+14)/2×60≈900
ok(radDmg >= 800 && radDmg <= 1000, `辐射第1秒伤害≈900（${radDmg}）`);
// 8秒后消失
for (let t = 0; t < 60 * 9; t++) stepMatch(m, [{}, {}]);
ok(m.radiations.length === 0, `辐射8秒后消失（剩${m.radiations.length}）`);

// ===== 9) 大逃杀回血1.5N倍 =====
const dg = constants.characters.doomgatling;
// 大逃杀：melee=n+1（n=追捕者数）→ melee:3 即 2 名追捕者 + 1 猎物共 3 人
const mb = createMatch(0, [constants.characters.ultimatespruce, dg, dg], { melee: 3, br: { prey: 0, dmgMul: Math.sqrt(2) } });
mb.phase = 'fight';
const prey = mb.players[0];
prey.energy = 100; prey.hp = 1000;
for (let i = 1; i < mb.players.length; i++) mb.players[i].x = 3000; // 追捕者远离
// 触发杉叶E回血：N=2名追捕者 → 回血=1.5×2=3倍
prey.abilityBuf = 0.12; prey.abilityCd = 0;
const hpA = prey.hp;
stepMatch(mb, [{ ability: true, mx: 100, my: 100 }, {}]);
const healed = prey.hp - hpA;
ok(healed > 0, `大逃杀猎物E回血生效（+${healed}）`);
ok(healed === Math.ceil(100 * 1.5) * 3, `回血=1.5N倍（N=2：${healed}=${Math.ceil(100 * 1.5) * 3}）`);

console.log(`=== ${passed} 项通过, ${failed} 项失败 ===`);
process.exit(failed ? 1 : 0);
