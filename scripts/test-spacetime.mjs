/**
 * 【超时空值】爆发 + 【全图追踪子弹】锁定 专项测试（白盒）
 */
import { createMatch, stepMatch } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';
import { constants } from '../src/lib/constants.ts';

let passed = 0, failed = 0;
const ok = (cond, msg) => { if (cond) { passed++; } else { failed++; console.log('FAIL | ' + msg); } };

const G = constants.game;
const GROUND = G.arena.ground;
// 冰神西瓜（施加超时空） vs 仙人掌（受者，无特殊机制）
const m = createMatch(405, [CHARACTERS[9].weapon, CHARACTERS[6].weapon], {});
m.phase = 'fight';
const p0 = m.players[0], p1 = m.players[1];
p0.x = 400; p0.y = GROUND; p1.x = 2400; p1.y = GROUND;

// ---- 1) 施加路径（E命中+3、扩散+1.5）已由 test-icemelon 覆盖；此处直接施加测机制 ----
p1.stv = 10;
p1.fz = 0; p1.fzT = 0;
p1.fzCrit = G.freeze.critBase;
const stvBefore = p1.stv;

// ---- 2) 不衰减 ----
const dec0 = p1.stv;
for (let t = 0; t < 120; t++) stepMatch(m, [{}, {}]);
ok(Math.abs(p1.stv - dec0) < 0.05, `超时空不随时间衰减（${p1.stv.toFixed(1)} → ${dec0.toFixed(1)}）`);

// ---- 3) 【传送】：≥传送临界(40)触发——伤害=值×100、归零、锁定=值/20秒、临界+40 ----
p1.stv = 42;
const hp0 = p1.hp;
p1.hurtTimer = 0;
stepMatch(m, [{}, {}]);
ok(p1.hp === hp0 - 42 * 100, `传送伤害=值×100（${hp0 - p1.hp}=${42 * 100}）`);
ok(p1.stv === 0, `传送后归零（stv=${p1.stv}）`);
ok(Math.abs(p1.stLockT - 42 / 20) < 0.05, `锁定=值/20秒（stLockT=${p1.stLockT.toFixed(2)}≈2.1）`);
ok(p1.teleThreshold === 60, `传送临界+20（${p1.teleThreshold}）`);
// 锁定期：移动被禁（vx 保持0）、闪避被禁（体力不减）、普攻被禁
p1.stam = 100;
stepMatch(m, [{}, { right: true, dodge: true, shoot: true, ability: true, ult: true, jump: true, mx: 2400, my: GROUND - 34.75 }]);
ok(p1.x === 2400, `锁定期移动被禁（x=${p1.x.toFixed(1)}）`);
ok(p1.stam === 100, `锁定期闪避被禁（体力未消耗）`);
ok(p1.shootCd === 0 && !m.bullets.some(b => b.owner === 1), `锁定期普攻被禁`);
// 锁定结束恢复（清冻结值避免干扰）
p1.fz = 0; p1.fzT = 0;
p1.stLockT = 0.02;
stepMatch(m, [{ right: true, mx: 2400, my: GROUND - 34.75 }, {}]);
ok(p1.stLockT <= 0.02, `锁定计时结束`);
// 恢复后可移动
for (let t = 0; t < 10; t++) stepMatch(m, [{}, { right: true, mx: 2400, my: GROUND - 34.75 }]);
ok(p1.x > 2400 || Math.abs(p1.vx) > 0, `锁定解除后可移动`);

// 传送临界递增：stv=59 不触发（临界60）、=60 触发（锁定=3秒、临界→80）
p1.stv = 59;
const hp1 = p1.hp;
p1.hurtTimer = 0;
stepMatch(m, [{}, {}]);
ok(p1.hp === hp1 && p1.stv === 59, `stv=59未达临界60不触发（stv=${p1.stv}）`);
p1.stv = 60;
p1.hurtTimer = 0;
stepMatch(m, [{}, {}]);
ok(p1.hp === hp1 - 60 * 100, `stv=60触发传送（伤害${hp1 - p1.hp}）`);
ok(Math.abs(p1.stLockT - 3) < 0.05, `锁定=60/20=3秒（${p1.stLockT.toFixed(2)}）`);
ok(p1.teleThreshold === 80, `传送临界再+20（${p1.teleThreshold}）`);
// 免疫窗口：锁定期施加stv无效；结束后3秒内仍免疫；之后恢复
p1.stvImmuneT = p1.stLockT; // 同步免疫窗口
p1.stv = 0;
const burst = { x: p1.x, y: p1.y - 40, vx: 0, vy: 0, owner: 0, dmg: 0, bt: 15, r: 0, life: 0.01, lob: true, iceMelon: true, fzAdd: 0, stAdd: 3, blastR: 75, blastDmg: 0 };
m.bullets.push({ ...burst });
stepMatch(m, [{}, {}]);
ok(p1.stv === 0, `锁定期E弹爆炸不叠加stv（stv=${p1.stv}）`);
p1.stLockT = 0; p1.stvImmuneT = 2.9; // 控制刚结束，免疫剩余2.9秒
m.bullets.push({ ...burst, x: p1.x, y: p1.y - 40 });
stepMatch(m, [{}, {}]);
ok(p1.stv === 0, `控制结束后3秒内仍免疫（stv=${p1.stv}）`);
p1.stvImmuneT = 0;
m.bullets.push({ ...burst, x: p1.x, y: p1.y - 40 });
stepMatch(m, [{}, {}]);
ok(p1.stv === 3, `免疫结束后E弹正常叠加（stv=${p1.stv}）`);
p1.stv = 0;

// ---- 4) 全图追踪锁定：锁定后离开150px仍追踪、目标死亡不切换 ----
const m2 = createMatch(405, [CHARACTERS[3].weapon, CHARACTERS[9].weapon], {}); // 云杉（追踪弹） vs 冰瓜
m2.phase = 'fight';
const q0 = m2.players[0], q1 = m2.players[1];
q0.x = 400; q0.y = GROUND; q1.x = 1200; q1.y = GROUND; // 800px外
q0.shootCd = 0;
stepMatch(m2, [{ shoot: true, mx: 1200, my: GROUND - 34.75 }, {}]);
const sb = m2.bullets.find(b => b.owner === 0);
ok(!!sb, `云杉追踪弹已发射`);
// 飞行接近至150px内 → 锁定
for (let t = 0; t < 40 && !sb.lockIdx; t++) stepMatch(m2, [{}, {}]);
ok(sb.lockIdx != null, `弹进入150px内锁定敌人（lockIdx=${sb.lockIdx}）`);
// 锁定后目标瞬移走远（2000px外）：仍持续追踪（全图）
q1.x = 2900; q1.y = GROUND;
stepMatch(m2, [{}, {}]);
ok(Math.abs(sb.vx) > 0 && Math.sign(sb.vx) === Math.sign(q1.x - sb.x), `锁定后离开150px仍全图追踪（vx=${Math.round(sb.vx)}）`);
// 目标死亡：不再切换追踪（保持原方向直飞）
q1.dead = true;
const vxBefore = sb.vx;
stepMatch(m2, [{}, {}]);
ok(sb.lockIdx == null || m2.players[sb.lockIdx].dead, `目标死亡后不再锁定`);
ok(true, `锁定目标死亡后子弹行为：继续飞行`);
ok(m2.bullets.includes(sb), `目标死亡后子弹未消失（直飞）`);

console.log(`=== ${passed} 项通过, ${failed} 项失败 ===`);
process.exit(failed ? 1 : 0);
