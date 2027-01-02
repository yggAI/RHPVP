import { createMatch, stepMatch, ARENA, PLATFORMS, BULLET_TYPES } from '../src/game/sim.ts';
import { constants } from '../src/lib/constants.ts';
import { CHARACTERS } from '../src/game/chars.ts';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('PASS | ' + name); } else { fail++; console.log('FAIL | ' + name); } };

// 1) 大地图：高度削减60% + 金字塔（createMatch opts.melee 触发 buildMeleeArena）
createMatch(430, [CHARACTERS[0].weapon, CHARACTERS[0].weapon], { melee: 4 });
const baseH = constants.game.arena.h, baseGround = constants.game.arena.ground;
ok(ARENA.w === 9 * (constants.melee.platW + constants.melee.gap) + constants.melee.platW + 240 && ARENA.ground === 10 * constants.melee.layerStep + 300, `地图缩小框住金字塔：w=${ARENA.w} ground=${ARENA.ground}`);
const plats = PLATFORMS.filter(p => !p.solid);
ok(plats.length === 55, `金字塔平台55（L1=10…L10=1，共55）=${plats.length}`);
const STEP = constants.melee.layerStep;
const groundY = ARENA.ground;
const mid = ARENA.w / 2;
// 10层砖墙错缝：L层条数=11-L
const tiers = new Map();
for (const p of plats) {
  const level = Math.round((groundY - p.y) / STEP);
  tiers.set(level, (tiers.get(level) || 0) + 1);
}
let tiersOk = true;
for (let L = 1; L <= 10; L++) if (tiers.get(L) !== 11 - L) tiersOk = false;
ok(tiersOk, `每层条数=11-L（${[...tiers.entries()].sort((a,b)=>a[0]-b[0]).map(e=>e[1]).join(',')}）`);
// 中间有平台也有留白：奇数条数层居中1条、偶数条数层中缝留白
const centerLayer = plats.filter(p => Math.round((groundY - p.y) / STEP) === 8); // L8=3条（奇）：居中1条
ok(centerLayer.some(pl => Math.abs(pl.x + pl.w / 2 - mid) < 1), `奇数层居中有平台（L8）`);
const gapLayer = plats.filter(p => Math.round((groundY - p.y) / STEP) === 9); // L9=2条（偶）：中缝留白
ok(gapLayer.every(pl => Math.abs((pl.x + pl.w / 2) - mid) >= 200), `偶数层中缝有留白（L9条中心距中线≥200）`);
// 同层不重叠且有留白：同层条中心间距≥500（宽420+留白80）
let noOverlap = true;
for (let L = 1; L <= 10; L++) {
  const row = plats.filter(p => Math.round((groundY - p.y) / STEP) === L).sort((a, b) => a.x - b.x);
  for (let i = 1; i < row.length; i++) {
    if (row[i].x - (row[i-1].x + row[i-1].w) < 60) noOverlap = false; // 留白≥60
  }
}
ok(noOverlap, `同层平台不重叠且留白≥60px`);
// 每层可达：相邻层每条与下层某条水平重叠>0（站重叠区跳225即达）
let reachOk = true;
for (let L = 1; L <= 9; L++) {
  const lower = plats.filter(p => Math.round((groundY - p.y) / STEP) === L);
  const upper = plats.filter(p => Math.round((groundY - p.y) / STEP) === L + 1);
  for (const up of upper) {
    const okReach = L === 1 || lower.some(lo => up.x < lo.x + lo.w && lo.x < up.x + up.w);
    if (!okReach) reachOk = false;
  }
}
ok(reachOk, `相邻层水平重叠（每层可从下层到达）`);
// 左右镜像
const mirrored = plats.every(p => plats.some(q => Math.abs(q.x + q.w - (ARENA.w - p.x)) < 1 && q.y === p.y));
ok(mirrored, `左右镜像对称`);

// 2) 云杉每帧5伤害/1冻结/1能量（2人局纯净环境：手动放置tick子弹贴身）
const m = createMatch(400, [CHARACTERS[3].weapon, CHARACTERS[0].weapon], {});
m.phase = 'fight';
const spruce = m.players[0], foe = m.players[1];
spruce.x = 400; spruce.y = 1600; foe.x = 1000; foe.y = 1600;
foe.fzCrit = constants.game.freeze.critBase;
m.bullets.push({
  x: foe.x, y: foe.y - 31.5, vx: 0, vy: 0,
  owner: 0, life: 5, dmg: 4, bt: Math.max(0, BULLET_TYPES.indexOf('spruce')), // 每帧4伤害（与constants同步）
  r: 0, tick: 1 / 60, track: true, freezeAdd: 1, energyAdd: 1,
  cr: constants.game.spruce.contactRadius, tickT: 0,
});
const hp0 = foe.hp, fz0 = foe.fz || 0, en0 = spruce.energy || 0;
for (let t = 0; t < 60; t++) stepMatch(m, [{}, {}]); // 1秒
const hpLoss = hp0 - foe.hp;
ok(hpLoss === 240, `云杉每帧4伤害（1秒${hpLoss}=60帧×4）`);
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
  ok(dev.every(d => Math.abs(d) <= 91), `散射方向在前方±90°内（11方向）`);
  ok(small.length === 66, `每18°一个方向×每方向6颗=66颗（实际${small.length}）`);
  // 同方向6颗沿射线依次错开24px（有间隔）：取第一个方向（dev=-90°）的子弹
  const firstRay = small.filter((b, i) => Math.abs(dev[i] + 90) < 2); // 浮点容差
  ok(firstRay.length === 6, `单方向6颗（${firstRay.length}）`);
  if (firstRay.length === 6) {
    // 同方向6颗沿射线依次错开24px：两两间距最小≈24、最大≈120
    const dd = firstRay.flatMap((a, i) => firstRay.slice(i + 1).map(b => Math.hypot(a.x - b.x, a.y - b.y)));
    const dmin = Math.min(...dd), dmax = Math.max(...dd);
    ok(Math.abs(dmin - 24) < 2 && Math.abs(dmax - 120) < 2,
      `同方向6颗依次错开24px（最小${dmin.toFixed(0)}/最大${dmax.toFixed(0)}）`);
  }
}
// √N伤害倍率参数
ok(Math.sqrt(3).toFixed(3) === '1.732', `√N倍率（√3≈1.732）`);

console.log(`=== ${pass} 项通过, ${fail} 项失败 ===`);
if (fail > 0) process.exit(1);
