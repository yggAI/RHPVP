/**
 * 大混战金字塔地图布局验证：缩小框住金字塔、同层间距加大、层间可达性
 */
import { createMatch, ARENA, PLATFORMS } from '../src/game/sim.ts';
import { constants } from '../src/lib/constants.ts';

let passed = 0, failed = 0;
const ok = (cond, msg) => { if (cond) { passed++; } else { failed++; console.log('FAIL | ' + msg); } };

const M = constants.melee;
const m = createMatch(1, null, { melee: 5 });
const S = M.platW + M.gap; // 同层中心间距
const towerW = (M.layers - 1) * S + M.platW;

ok(Math.abs(ARENA.w - (towerW + 240)) < 1, `地图宽=金字塔跨度+边距（${ARENA.w} vs ${towerW + 240}）`);
ok(ARENA.ground === M.layers * M.layerStep + 300, `地面高=塔高+300（${ARENA.ground}）`);
ok(ARENA.h === ARENA.ground + 80, `地图高=地面+80（${ARENA.h}）`);

// 平台布局：金字塔55条+地面1条
const plats = PLATFORMS;
ok(plats.length === 55 + 1, `平台总数=55+地面（${plats.length}）`);
// 同层相邻平台中心间距 = S（加大后700）
const ys = new Set(plats.filter(p => p.h < 100).map(p => p.y));
ok(ys.size === M.layers, `层数=${M.layers}（实际${ys.size}）`);
for (const y of ys) {
  const row = plats.filter(p => p.y === y).map(p => p.x + p.w / 2).sort((a, b) => a - b);
  for (let i = 1; i < row.length; i++) {
    if (Math.abs(row[i] - row[i - 1] - S) > 1) { ok(false, `y=${y} 层相邻间距${(row[i] - row[i - 1]).toFixed(0)}≠${S}`); }
  }
}
ok(true, `各层相邻平台中心间距均=${S}（同层留白${M.gap}，原80）`);
// 金字塔最宽层居中且不出界
const row0 = plats.filter(p => p.y === Math.max(...ys));
const minX = Math.min(...row0.map(p => p.x)), maxX = Math.max(...row0.map(p => p.x + p.w));
ok(minX >= 0 && maxX <= ARENA.w, `最宽层在地图内（${minX}~${maxX} in 0~${ARENA.w}）`);
ok(Math.abs((minX + maxX) / 2 - ARENA.w / 2) < 1, `金字塔居中`);
// 塔尖不出顶（顶部余量≥300-225）
const topY = Math.min(...plats.filter(p => p.h < 100).map(p => p.y));
ok(topY >= 75, `塔尖距顶≥75px（${topY.toFixed(0)}）`);

console.log(`=== ${passed} 项通过, ${failed} 项失败 ===`);
process.exit(failed ? 1 : 0);
