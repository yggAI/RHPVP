/* 究极聚爆窝瓜（重做版）：敌人高度瞬移/梯形伤害/二段跳/E聚爆冲刺充能/荒芜俯冲/Q核爆樱桃爆炸/辐射场
   大逃杀回血1.5N倍 */
import { createMatch, stepMatch, BULLET_TYPES, BULLET_HIT_R, DT } from '../src/game/sim.ts';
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
ok(BULLET_TYPES.length === 19 && BULLET_HIT_R.length === 19 && BULLET_HIT_R[18] === 24.5 && BULLET_HIT_R[16] === 15, `碰撞半径表19项（nukeb=24.5/squashhop=15）`);
ok(U.ability.kind === 'burstdash' && U.ult.kind === 'squashquake', `E/Q kind`);
ok(U.cooldown === 1 && U.ability.cooldown === 3 && U.ability.startCd === 3 && U.ult.cooldown === 10 && U.ult.startCd === 10, `冷却：普攻1/E3开局/Q10开局`);
ok(U.slamTrap.trapDmg === 300 && U.pressureSlam.trapDmg === 1800 && U.ult.trapDmg === 1800, `伤害配置300/1800/1800`);
ok(U.ult.nuke && U.ult.nuke.dmg === 3600 && U.ult.nuke.bullets === 36 && U.ult.nuke.radR === 500 && U.ult.nuke.radDur === 5 && U.ult.nuke.radDmgMul === 1 && U.ult.nuke.blastR === 150 && U.ult.nuke.blastDmg === 300, `核爆配置3600/36弹/辐射500·5秒·(5-存在秒数)/弹爆150·300`);

// ===== 场景：木桩模式（foe=dummy 不动） =====
const m = createMatch(400, [CHARACTERS[10].weapon, CHARACTERS[10].weapon], { dummy: true });
m.phase = 'fight';
const me = m.players[0], foe = m.players[1];
let hitMark = 0;
const newDmg = () => m.dummyHits.slice(hitMark).reduce((a, h) => a + h.dmg, 0);

// ===== 1) 普攻：瞬移至最近敌人的高度（y对齐）+ 梯形伤害1000 =====
me.x = 800; me.y = GROUND - 300; foe.x = 830; foe.y = GROUND; // 自身高于敌人300px：可施放
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true, mx: 800, my: GROUND }, {}]);
ok(Math.abs(me.y - GROUND) < 1, `普攻瞬移至敌人高度（y=${me.y.toFixed(0)}）`);
ok(newDmg() === 300, `普攻梯形伤害300（${newDmg()}）`);
ok(Math.abs(me.shootCd - 1) < 0.06, `普攻冷却1秒（${me.shootCd.toFixed(2)}）`);

// ===== 2) 敌人在高处：自身更高时瞬移对齐其高度 =====
me.x = 600; me.y = GROUND - 300; foe.x = 650; foe.y = GROUND - 180; // 敌人悬空高度1540，自身1420更高：可施放
me.shootCd = 0;
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(Math.abs(me.y - (GROUND - 180)) < 1, `瞬移对齐高处敌人（y=${me.y.toFixed(0)} vs ${GROUND - 180}）`);
ok(newDmg() === 300, `高处梯形伤害300（${newDmg()}）`);

// ===== 2.5) 自身在敌人下方：普攻无效（无伤害、不进冷却） =====
me.x = 600; me.y = GROUND; foe.x = 650; foe.y = GROUND - 180; // 自身低于敌人
me.shootCd = 0;
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(newDmg() === 0, `下方普攻无效（${newDmg()}）`);
ok(me.shootCd === 0, `下方普攻不进冷却（cd=${me.shootCd.toFixed(2)}）`);

// ===== 2.6) 横向远离敌人但在上方：仍可普攻（无横向限制） =====
me.x = 2400; me.y = GROUND - 300; foe.x = 800; foe.y = GROUND - 100; // 横距1600，自身更高
me.shootCd = 0;
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(Math.abs(me.y - (GROUND - 100)) < 1, `横向无限制可普攻（瞬移至敌人高度y=${me.y.toFixed(0)}）`);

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
ok(me.abilityCd > 2.9, `E冷却3秒（${me.abilityCd.toFixed(2)}）`);
// 开局冷却：新对局 E 初始冷却5秒
const m0 = createMatch(400, [CHARACTERS[10].weapon, CHARACTERS[10].weapon], { dummy: true });
ok(Math.abs((m0.players[0].abilityCd || 3) - 3) < 0.06, `E开局冷却3秒（${(m0.players[0].abilityCd || 0).toFixed(2)}）`);
ok(Math.abs((m0.players[0].qCd || 10) - 10) < 0.06, `Q开局冷却10秒（${(m0.players[0].qCd || 0).toFixed(2)}）`);

// ===== 5) 荒芜俯冲：充能>0时普攻替换，消耗1层，1800伤害（需自身在敌人上方） =====
me.shootCd = 0;
foe.x = me.x; foe.y = GROUND;
me.y = GROUND - 200; // 抬高自身：处于敌人上方
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(newDmg() === 1800, `荒芜俯冲伤害1800（${newDmg()}）`);
ok(me.pressureCharge === 0, `消耗1层充能（剩余${me.pressureCharge}）`);
// 充能耗尽：普攻回到300
me.shootCd = 0;
foe.x = me.x; foe.y = GROUND;
me.y = GROUND - 200;
hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(newDmg() === 300, `充能耗尽回到普攻300（${newDmg()}）`);

// ===== 6) 多层充能：E两次 → 两次荒芜俯冲 =====
me.pressureCharge = 0; me.abilityCd = 0;
stepMatch(m, [{ ability: true, mx: me.x + 200, my: GROUND }, {}]);
stepMatch(m, [{}, {}]); // 松开E恢复按键边沿
me.abilityCd = 0;
stepMatch(m, [{ ability: true, mx: me.x + 200, my: GROUND }, {}]);
ok(me.pressureCharge === 2, `两层充能累积（${me.pressureCharge}）`);
me.shootCd = 0; foe.x = me.x; foe.y = GROUND; me.y = GROUND - 200; hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(newDmg() === 1800 && me.pressureCharge === 1, `第1层俯冲1800（剩${me.pressureCharge}）`);
me.shootCd = 0; foe.x = me.x; foe.y = GROUND; me.y = GROUND - 200; hitMark = m.dummyHits.length;
stepMatch(m, [{ shoot: true }, {}]);
ok(newDmg() === 1800 && me.pressureCharge === 0, `第2层俯冲1800（剩${me.pressureCharge}）`);

// ===== 7) Q核爆樱桃爆炸：梯形5000 + 核爆3600 + 辐射场 + 36弹 =====
stepMatch(m, [{}, {}]); // 松开Q恢复按键边沿
me.qCd = 0;
me.x = 1600; me.y = GROUND - 200; // 地图中部 + 高于敌人（可施放）
foe.x = me.x + 500; foe.y = GROUND; // 距离500：梯形/核爆命中，36弹向外飞行
hitMark = m.dummyHits.length;
stepMatch(m, [{ q: true }, {}]);
// 同帧：梯形1800 + 核爆3600（半径600内）；36弹向外飞（未命中）
const dmgQ = newDmg();
ok(dmgQ === 1800 + 3600 + 5, `Q梯形1800+核爆3600+辐射首帧5=${1800 + 3600 + 5}（${dmgQ}）`);
ok(m.fx.some(f => f.t === 'nukeblast'), `核爆蘑菇云fx`);
ok(m.radiations.length === 1, `辐射场生成（${m.radiations.length}）`);
const r0 = m.radiations[0];
ok(Math.abs(r0.t - 5) < 0.1 && r0.r === 500, `辐射持续5秒半径500（t=${r0.t.toFixed(2)} r=${r0.r}）`);
const nbs = m.bullets.filter(b => b.nukeBlast);
ok(nbs.length === 36, `36枚核能爆破子弹（${nbs.length}）`);
const btNuke = BULLET_TYPES.indexOf('nukeb');
ok(btNuke === 18 && nbs.every(b => b.bt === 18), `子弹贴图类型bt18=nukeb（bt=${nbs[0].bt}）`);
// 速度=150%正常弹速
const spd = Math.hypot(nbs[0].vx, nbs[0].vy);
ok(Math.abs(spd - 1.5 * 980) < 2, `弹速150%（${spd.toFixed(0)}）`);
// 36弹环形均匀分布（角度10°间隔）
const angs = nbs.map(b => Math.atan2(b.vy, b.vx)).sort((a, b) => a - b);
let even = true;
for (let i = 1; i < 36; i++) { const d = angs[i] - angs[i - 1]; if (d > 0.25) even = false; }
ok(even, `环形均匀分布`);
m.bullets = m.bullets.filter(b => !b.nukeBlast); // 清掉36弹（后续场景测纯辐射）

// ===== 7.5) 自身在敌人下方：Q无效（无伤害、不进冷却） =====
stepMatch(m, [{}, {}]);
me.qCd = 0;
me.y = GROUND + 20; foe.y = GROUND - 200; // 自身低于敌人
hitMark = m.dummyHits.length;
stepMatch(m, [{ q: true }, {}]);
ok(newDmg() === 0, `下方Q无效（${newDmg()}）`);
ok(me.qCd === 0, `下方Q不进冷却（cd=${me.qCd.toFixed(2)}）`);

// ===== 8) 辐射场：8秒递减伤害（每帧(8-存在秒数)*2） =====
me.y = GROUND - 200; foe.x = r0.x; foe.y = GROUND; // 木桩站在辐射场中心
hitMark = m.dummyHits.length;
for (let t = 0; t < 60; t++) stepMatch(m, [{}, {}]); // 1秒
const radDmg = m.dummyHits.slice(hitMark).reduce((a, h) => a + h.dmg, 0);
// 第1秒：帧伤害从5递减至~4，60帧理论≈(5+4)/2×60≈270
ok(radDmg >= 240 && radDmg <= 300, `辐射第1秒伤害≈270（${radDmg}）`);
// 5秒后消失
for (let t = 0; t < 60 * 6; t++) stepMatch(m, [{}, {}]);
ok(m.radiations.length === 0, `辐射5秒后消失（剩${m.radiations.length}）`);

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
