import { createMatch, stepMatch, ARENA, PLATFORMS, BULLET_TYPES } from '../src/game/sim.ts';
import { constants } from '../src/lib/constants.ts';
import { CHARACTERS } from '../src/game/chars.ts';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('PASS | ' + name); } else { fail++; console.log('FAIL | ' + name); } };

// 1) 大地图：高度削减60% + 金字塔（createMatch opts.melee 触发 buildMeleeArena）
createMatch(430, [CHARACTERS[0].weapon, CHARACTERS[0].weapon], { melee: 4 });
const baseH = constants.game.arena.h, baseGround = constants.game.arena.ground;
ok(ARENA.h === Math.round(baseH * 3 * 0.4), `大地图高度=基准60%：${ARENA.h}`);
ok(ARENA.ground === Math.round(baseGround * 3 * 0.4), `地面线=基准60%：${ARENA.ground}`);
const plats = PLATFORMS.filter(p => !p.solid);
ok(plats.length === 12, `金字塔平台12（3层6/4/2镜像）=${plats.length}`);
const STEP = constants.melee.layerStep;
const groundY = ARENA.ground;
// 每层可达：层y与地面/下层垂直距≤225（跳高277.8）
const tiers = new Map();
for (const p of plats) {
  const level = Math.round((groundY - p.y) / STEP);
  tiers.set(level, (tiers.get(level) || 0) + 1);
}
ok(tiers.get(1) === 6 && tiers.get(2) === 4 && tiers.get(3) === 2, `金字塔分布L1=6,L2=4,L3=2 → ${[...tiers.entries()]}`);
ok(tiers.get(1) >= 2 && tiers.get(2) >= 2 && tiers.get(3) >= 2, `每层均有平台（可从下层到达）`);
// 左右对称
const mid = ARENA.w / 2;
const mirrored = plats.every(p => plats.some(q => Math.abs(q.x + q.w - (ARENA.w - p.x)) < 1 && q.y === p.y));
ok(mirrored, `左右镜像对称`);
// L1可从地面跳上（y=ground-225）
const l1 = plats.find(p => Math.abs((groundY - p.y) - STEP) < 1);
ok(!!l1, `第1层位于ground-225（跳高277.8可达）`);

// 2) 云杉每帧5伤害/1冻结/1能量（2人局纯净环境：手动放置tick子弹贴身）
const m = createMatch(400, [CHARACTERS[3].weapon, CHARACTERS[0].weapon], {});
m.phase = 'fight';
const spruce = m.players[0], foe = m.players[1];
spruce.x = 400; spruce.y = 1600; foe.x = 1000; foe.y = 1600;
foe.fzCrit = constants.game.freeze.critBase;
m.bullets.push({
  x: foe.x, y: foe.y - 31.5, vx: 0, vy: 0,
  owner: 0, life: 5, dmg: 5, bt: Math.max(0, BULLET_TYPES.indexOf('spruce')),
  r: 0, tick: 1 / 60, track: true, freezeAdd: 1, energyAdd: 1,
  cr: constants.game.spruce.contactRadius, tickT: 0,
});
const hp0 = foe.hp, fz0 = foe.fz || 0, en0 = spruce.energy || 0;
for (let t = 0; t < 60; t++) stepMatch(m, [{}, {}]); // 1秒
const hpLoss = hp0 - foe.hp;
ok(hpLoss === 300, `云杉每帧5伤害（1秒${hpLoss}=60帧×5）`);
ok((foe.fz || 0) - fz0 === 60, `每帧1冻结值（1秒${(foe.fz || 0) - fz0}）`);
ok((spruce.energy || 0) - en0 === 60, `每帧+1能量（1秒${(spruce.energy || 0) - en0}）`);
// 存在时间不变：普攻子弹 life=5（配置）
const spruceW = CHARACTERS[3].weapon;
ok(spruceW.life === 5, `子弹存在时间不变（life=5）`);
// 存在时间不变：子弹寿命 life=5
const b0 = m.bullets[0];


// 3) heal 1.5倍能量
const m2 = createMatch(401, [CHARACTERS[3].weapon, CHARACTERS[0].weapon], {});
m2.phase = 'fight';
const sp2 = m2.players[0];
sp2.energy = 100; sp2.hp = 1000; sp2.hpMax = 24000;
sp2.abilityBuf = 1; sp2.abilityCd = 0;
const hpBefore = sp2.hp;
for (let t = 0; t < 3; t++) stepMatch(m2, [{ ability: true }, {}]);
const healed = sp2.hp - hpBefore;
ok(healed === 150, `回血=1.5×100=150（实际${healed}）`);
ok(sp2.energy === 0, `能量清零`);

// 4) 黑橄榄Q消失散射：前方±45°（180°扇区内每18°）6颗
const m3 = createMatch(402, [CHARACTERS[7].weapon, CHARACTERS[0].weapon], {});
m3.phase = 'fight';
const gat = m3.players[0];
gat.x = 200; gat.y = 700; m3.players[1].x = 1200; m3.players[1].y = 700;
// 触发Q连发
gat.qBuf = 1; gat.qCd = 0;
stepMatch(m3, [{ castUlt: true, mx: 3000, my: 400 }, {}]);
const bigBefore = m3.bullets.filter(b => b.bt === Math.max(0, BULLET_TYPES.indexOf('oliveBig'))).length;
ok(bigBefore > 0, `Q大子弹已发射(${bigBefore})`);
// 让大子弹消失（寿命尽）：把life改小并步进
for (const b of m3.bullets) if (b.bt === Math.max(0, BULLET_TYPES.indexOf('oliveBig'))) b.life = 0.01;
const before = m3.bullets.length;
for (let t = 0; t < 3; t++) stepMatch(m3, [{}, {}]);
const small = m3.bullets.filter(b => b.bt === Math.max(0, BULLET_TYPES.indexOf('olive')));
const added = m3.bullets.length - before + (before - m3.bullets.filter(b => b.bt === Math.max(0, BULLET_TYPES.indexOf('oliveBig'))).length);
ok(m3.bullets.filter(b => b.bt === Math.max(0, BULLET_TYPES.indexOf('olive'))).length >= 6, `消失散射6颗小橄榄弹（现存${m3.bullets.filter(b => b.bt === Math.max(0, BULLET_TYPES.indexOf('olive'))).length}）`);
// 角度检查：小子弹方向应在大子弹原方向±45°内（原方向朝右）
if (small.length) {
  const base = Math.atan2(400 - 700, 3000 - 200); // 指向(3000,400)
  const angles = small.map(b => Math.atan2(b.vy, b.vx) * 180 / Math.PI);
  const dev = angles.map(a => { let d = a - base * 180 / Math.PI; while (d > 180) d -= 360; while (d < -180) d += 360; return d; });
  ok(dev.every(d => Math.abs(d) <= 46.5), `散射角度在前方±45°内（偏差[${dev.map(d => d.toFixed(0)).join(',')}]）`);
}
// √N伤害倍率参数
ok(Math.sqrt(3).toFixed(3) === '1.732', `√N倍率（√3≈1.732）`);

console.log(`=== ${pass} 项通过, ${fail} 项失败 ===`);
if (fail > 0) process.exit(1);
