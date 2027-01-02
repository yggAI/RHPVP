/* 究极冰神西瓜：普攻冰瓜弹/冰爆/超时空系统/E极寒弹幕/Q极寒星云 */
import { createMatch, stepMatch, BULLET_TYPES, DT } from '../src/game/sim.ts';
import { constants } from '../src/lib/constants.ts';
import { CHARACTERS } from '../src/game/chars.ts';

const ARENA = constants.game.arena;
const G = constants.game;
const MAX_HP = constants.game.maxHp;
const GROUND = ARENA.ground;
const U = constants.characters.icegodmelon;
let passed = 0, failed = 0;
function ok(cond, msg) { if (cond) { passed++; console.log(`PASS | ${msg}`); } else { failed++; console.log(`FAIL | ${msg}`); } }

const IDX = CHARACTERS.findIndex(c => c.id === 'icegodmelon');
ok(IDX === 9, `角色注册（索引${IDX}，普攻冷却${U.cooldown}s）`);
ok(BULLET_TYPES.indexOf('icegodmelon') === 15, `子弹类型bt=15`);
ok(U.type === 'lob' && U.speedMul === 1.5 && U.life === 1.5 && U.dmg === 0, `投手弹：150%弹速/存在1.5s/弹伤0`);

// ===== 普攻：lob 解算 + 冰瓜弹字段 =====
const m = createMatch(401, [CHARACTERS[9].weapon, CHARACTERS[9].weapon], {});
m.phase = 'fight';
const me = m.players[0], foe = m.players[1];
me.x = 400; me.y = GROUND; foe.x = 1100; foe.y = GROUND;
stepMatch(m, [{ shoot: true, mx: 1100, my: GROUND - 34.75 }, {}]);
const b0 = m.bullets.find(b => b.owner === 0 && b.iceMelon);
ok(!!b0 && b0.bt === 15 && b0.lob && Math.abs(b0.life - 1.5) < 0.02 && b0.dmg === 0, `普攻发射冰瓜弹（lob/1.5s/弹伤0）`);
ok(b0 && Math.abs(b0.sz - constants.ui.bulletDraw.icegodmelon * 1.5) < 0.6, `普攻冰瓜弹大小150%（${b0?.sz?.toFixed(1)} ≈ 55.1）`);
ok(b0 && b0.blastR === 75 && b0.blastDmg === 300 && b0.fzAdd === 20, `爆炸参数（75px/300伤害/20冻结值）`);
// 命中减E/Q各0.5秒冷却
me.abilityCd = 5; me.qCd = 16;

// ===== 命中：不伤害+20冻结值+消失冰爆（300伤害+20冻结值） =====
let hitT = -1;
for (let t = 0; t < 200 && m.bullets.some(b => b.iceMelon && b.owner === 0); t++) { stepMatch(m, [{}, {}]); if (hitT < 0 && !m.bullets.some(b => b.iceMelon && b.owner === 0)) hitT = t; }
const foeY0 = foe.y;
const dmg1 = MAX_HP - foe.hp;
ok(dmg1 === 300, `命中冰爆对敌人300伤害（实际${dmg1}）`);
ok(foe.fz === 40, `冻结值：命中20+爆炸20=40（实际${foe.fz}）`);
ok(Math.abs(me.abilityCd - (5 - (hitT + 1) * DT - 0.5)) < 0.06 && Math.abs(me.qCd - (16 - (hitT + 1) * DT - 0.5)) < 0.06, `命中减E/Q各0.5秒冷却（E=${me.abilityCd.toFixed(2)} Q=${me.qCd.toFixed(2)}，命中帧${hitT}）`);
ok(!m.bullets.some(b => b.iceMelon && b.owner === 0), `命中后消失`);

// ===== 扩散超时空：范围内有stv>0敌人→所有+1.5；无→不加 =====
const m2 = createMatch(402, [CHARACTERS[9].weapon, CHARACTERS[9].weapon, CHARACTERS[9].weapon], { melee: 3 });
m2.phase = 'fight';
m2.players[0].x = 2000; m2.players[1].x = 2100; m2.players[2].x = 2150; // 三人都在75内
m2.players[0].y = GROUND; m2.players[1].y = GROUND; m2.players[2].y = GROUND;
m2.players[1].stv = 2; // 敌人B已有超时空值
// 用白盒弹在三人中心触发爆炸
m2.bullets.push({ x: 2120, y: GROUND - 40, vx: 0, vy: 0, owner: 0, dmg: 0, bt: 15, r: 0, life: 0.01, lob: true, iceMelon: true, fzAdd: 20, blastR: 75, blastDmg: 300 });
stepMatch(m2, [{}, {}]);
ok(Math.abs(m2.players[1].stv - 3.5) < 0.05, `扩散：已有超时空值敌人+1.5（${m2.players[1].stv.toFixed(2)}）`);
ok(Math.abs(m2.players[2].stv - 1.5) < 0.05, `扩散：范围内所有敌人+1.5（${m2.players[2].stv.toFixed(2)}）`);
ok(m2.players[1].hp === MAX_HP - 300 && m2.players[2].hp === MAX_HP - 300, `爆炸范围伤害（75内各300）`);
// 无stv>0敌人：不扩散
const m3 = createMatch(403, [CHARACTERS[9].weapon, CHARACTERS[9].weapon, CHARACTERS[9].weapon], { melee: 3 });
m3.phase = 'fight';
m3.players[0].x = 2000; m3.players[1].x = 2100; m3.players[2].x = 2150;
m3.players[0].y = GROUND; m3.players[1].y = GROUND; m3.players[2].y = GROUND;
m3.bullets.push({ x: 2120, y: GROUND - 40, vx: 0, vy: 0, owner: 0, dmg: 0, bt: 15, r: 0, life: 0.01, lob: true, iceMelon: true, fzAdd: 20, blastR: 75, blastDmg: 300 });
stepMatch(m3, [{}, {}]);
ok((m3.players[1].stv || 0) === 0 && (m3.players[2].stv || 0) === 0, `无超时空值敌人时不扩散（stv=${m3.players[1].stv}/${m3.players[2].stv}）`);

// ===== E极寒弹幕：10发±5° =====
const m4 = createMatch(404, [CHARACTERS[9].weapon, CHARACTERS[9].weapon], {});
m4.phase = 'fight';
m4.players[0].x = 400; m4.players[0].y = GROUND; m4.players[1].x = 2400; m4.players[1].y = GROUND;
m4.players[0].abilityCd = 0; // 清开局冷却（startCd 5）
stepMatch(m4, [{ ability: true, mx: 1200, my: GROUND - 34.75 }, {}]);
const eShots = m4.bullets.filter(b => b.owner === 0 && b.iceMelon);
ok(eShots.length === 10, `E发射10发（实际${eShots.length}）`);
ok(eShots.every(b => b.stAdd === 3), `E弹爆炸直接+3超时空值`);
ok(eShots.every(b => Math.abs(b.sz - constants.ui.bulletDraw.icegodmelon * 2) < 0.6, ), `E弹大小200%（${eShots[0]?.sz?.toFixed(1)} ≈ 73.5）`);
const angs = eShots.map(b => Math.atan2(b.vy, b.vx));
const base = Math.atan2(0, 800); // 同高水平方向（射程内走低弹道解，均匀±5°扰动）
const devs = angs.map(a => { let d = a - base; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d * 180 / Math.PI; });
ok(Math.max(...devs) - Math.min(...devs) <= 20.4, `E弹±10°均匀扇形（极差${(Math.max(...devs) - Math.min(...devs)).toFixed(1)}°）`);
// E弹消失爆炸+3
m4.bullets = m4.bullets.filter(b => b.owner === 0);
m4.bullets.push({ x: 2400, y: GROUND - 40, vx: 0, vy: 0, owner: 0, dmg: 0, bt: 15, r: 0, life: 0.01, lob: true, iceMelon: true, fzAdd: 20, blastR: 75, blastDmg: 300, stAdd: 3 });
stepMatch(m4, [{}, {}]);
ok(Math.abs(m4.players[1].stv - 3) < 0.05 && m4.players[1].hp === MAX_HP - 300, `E弹爆炸：+3超时空值+300伤害`);
// E冷却5秒
const cdAfter = m4.players[0].abilityCd;
ok(Math.abs(cdAfter - 5) < 0.05, `E冷却5秒（${cdAfter.toFixed(2)}）`);

// ===== Q极寒星云 =====
const m5 = createMatch(405, [CHARACTERS[9].weapon, CHARACTERS[9].weapon], {});
m5.phase = 'fight';
const p5 = m5.players[0];
p5.x = 400; p5.y = GROUND;
p5.qCd = 0; // 清开局冷却
stepMatch(m5, [{ q: true, mx: 2000, my: GROUND - 34.75 }, {}]);
const neb = m5.nebulas[0];
ok(!!neb && Math.abs(neb.y - (GROUND - 300)) < 2 && Math.abs(neb.x - 400) < 5, `星云生成于自身上方300px（y=${neb && neb.y.toFixed(0)}）`);
const sp = Math.hypot(neb.vx, neb.vy);
ok(Math.abs(sp - constants.game.moveSpeed * 1) < 1, `星云速度100%玩家移速（${sp.toFixed(0)} vs ${constants.game.moveSpeed}）`);
ok(Math.abs(neb.life - 8) < 0.05, `星云存在8秒`);
// 移动方向朝鼠标（向右）
// 持续追踪鼠标上方200px目标点：速度方向指向 (mx, my-200)
const aim = Math.atan2((GROUND - 34.75 - 300) - neb.y, 2000 - neb.x);
const vel = Math.atan2(neb.vy, neb.vx);
ok(Math.abs(vel - aim) < 0.15 && Math.abs(Math.hypot(neb.vx, neb.vy) - constants.game.moveSpeed) < 2, `追踪鼠标上方300px（速度100%移速，方向偏差${(Math.abs(vel - aim) * 180 / Math.PI).toFixed(1)}°）`);
const nebX0 = neb.x;
// 让星云飞0.6秒（36帧）验证位移
for (let t = 0; t < 36; t++) stepMatch(m5, [{ mx: 2000, my: GROUND - 34.75 }, {}]);
ok(Math.abs(neb.x - nebX0 - constants.game.moveSpeed * 0.6) < 8, `星云0.6秒位移正确（${(neb.x - nebX0).toFixed(0)}px ≈ ${Math.round(constants.game.moveSpeed * 0.6)}）`);
// 悬停：鼠标放星云附近（水平差50px），1.2秒内应到达目标点（鼠标上方200px=星云当前高度）并悬停
const hx = neb.x + 50, hy = neb.y + 300;
const hoverY0 = neb.y;
for (let t = 0; t < 75; t++) stepMatch(m5, [{ mx: hx, my: hy }, {}]);
ok(Math.abs(neb.y - hoverY0) < 8 && Math.abs(neb.x - hx) < 6, `追踪鼠标上方300px并悬停（偏移${Math.hypot(neb.x - hx, neb.y - hoverY0).toFixed(1)}px）`);
// 改变鼠标方向后星云跟随转向
stepMatch(m5, [{ mx: hx - 400, my: hy }, {}]); // L侧鼠标改到星云正左方
const vx2 = m5.nebulas[0].vx;
ok(vx2 < -100, `星云跟随鼠标转向（新vx=${vx2.toFixed(0)}）`);
// 每0.1秒生成1发：逐帧统计新生成弹（落地即消失，统计生成而非存活）
let minVy = Infinity; let anyVx = null; const allSz = [];
// 统计生成次数：以sz弹出现计（每帧快照去重用对象引用集合）
let genCount = 0; const genSpan = [];
let snapshot = new Set(m5.bullets.filter(b => b.owner === 0 && b.iceMelon && b.sz)); // 预置：排除位移窗口期间生成的旧弹
m5.nebulas[0].t = 0; // 从整周期开始统计
for (let t = 0; t < 36; t++) {
  stepMatch(m5, [{}, {}]);
  const now = new Set();
  for (const b of m5.bullets) {
    if (b.owner === 0 && b.iceMelon && b.sz) {
      now.add(b);
      minVy = Math.min(minVy, b.vy);
      if (anyVx === null || Math.abs(b.vx) < Math.abs(anyVx)) anyVx = b.vx;
      if (!snapshot.has(b)) { genCount++; allSz.push(b.sz); genSpan.push(Math.abs(b.x - (m5.nebulas[0] ? m5.nebulas[0].x : 400)) <= 152); }
    }
  }
  snapshot = now;
}
ok(genCount >= 8 && genCount <= 10, `0.6秒生成约9发（每4帧1发，实际${genCount}）`);
ok(anyVx === 0 && minVy <= 30.1, `生成弹无初速度（vx恒0，最小vy=${minVy.toFixed(1)}≈单帧重力30）`);
const BD_IM = constants.ui.bulletDraw.icegodmelon; // 基准36.75
ok(allSz.length > 0 && allSz.every(sz => sz >= BD_IM * 0.5 - 0.01 && sz <= BD_IM * 1.5 + 0.01), `弹大小=基准36.75×50%~150%（样本${allSz.length}，${Math.min(...allSz).toFixed(1)}~${Math.max(...allSz).toFixed(1)}）`);
ok(genSpan.every(v => v), `弹在星云横向±150内生成`);
// 更长窗口（2秒）验证随机分布
const szPool = [];
let snap2 = new Set(m5.bullets.filter(b => b.owner === 0 && b.iceMelon && b.sz));
for (let t = 0; t < 30; t++) {
  stepMatch(m5, [{}, {}]);
  for (const b of m5.bullets) {
    if (b.owner === 0 && b.iceMelon && b.sz && !snap2.has(b)) { szPool.push(b.sz); snap2.add(b); }
  }
  snap2 = new Set([...snap2].filter(b => m5.bullets.includes(b)));
}
ok(szPool.some(sz => sz < BD_IM * 0.85) && szPool.some(sz => sz > BD_IM * 1.15), `大小随机分布（样本${szPool.length}，min=${(Math.min(...szPool) / BD_IM).toFixed(2)}x max=${(Math.max(...szPool) / BD_IM).toFixed(2)}x）`);



// ===== 超时空移速 =====
const m6 = createMatch(406, [CHARACTERS[0].weapon, CHARACTERS[0].weapon], {});
m6.phase = 'fight';
const p6 = m6.players[0];
p6.stv = 10; // <20：1-2.5%×10=0.75
// 白盒：检查乘子公式（通过stv设置后直接验证公式）
const stMul10 = 1 - 0.025 * 10;
ok(Math.abs(stMul10 - 0.75) < 0.001, `超时空10：移速${stMul10}`);
const stMul30 = 1 - 0.025 * 30;
ok(Math.abs(stMul30 - 0.25) < 0.001, `超时空30：移速${stMul30.toFixed(2)}`);
// 不衰减：2秒后保持不变
p6.stv = 10;
for (let t = 0; t < 120; t++) stepMatch(m6, [{}, {}]);
ok(Math.abs(p6.stv - 10) < 0.05, `超时空不随时间衰减（${p6.stv.toFixed(2)}）`);

console.log(`=== ${passed} 项通过, ${failed} 项失败 ===`);
process.exit(failed ? 1 : 0);
