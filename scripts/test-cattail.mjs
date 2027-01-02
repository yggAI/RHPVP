// 魔法猫尾草专项：普攻两连发追踪/E僚机降落与齐射方向/Q命中召唤+特殊状态会结束/体力25/练习页木桩入口已删
import { createMatch, stepMatch, DT, aiInput, snapshot } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + msg); if (!cond) fail++; };
const CATTAIL = 5; // 数组索引

// ===== 场景：猫尾草（玩家） vs 木桩 =====
const m = createMatch(5001, [CHARACTERS[CATTAIL].weapon, { type: 'none' }], { dummy: true });
const [me, dummy] = m.players;
ok(m.weapons[0].type === 'burst' && m.weapons[0].count === 2 && m.weapons[0].track === true, '普攻配置：两连发追踪');
ok(me.abilityCd === 0 && me.qCd === 0, '木桩模式开局无冷却');
for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
dummy.x = me.x + 420;

// 闪避消耗25
{
  const m9 = createMatch(5002, [CHARACTERS[CATTAIL].weapon, CHARACTERS[0].weapon]);
  for (let t = 0; t < 200; t++) stepMatch(m9, [{}, {}]);
  m9.players[0].stam = 100;
  stepMatch(m9, [{ dodge: true }, {}]);
  ok(m9.players[0].stam <= 99 && m9.players[0].stam > 50, `普通模式闪避消耗25（stam=${m9.players[0].stam.toFixed(1)}）`);
}
me.stam = 100;
const du = m.players[1];
du.stam = 100;
stepMatch(m, [{ dodge: true, mx: me.x + 100, my: me.y - 31.5 }, {}]);
stepMatch(m, [{}, {}]);
ok(me.stam > 70 && me.stam < 80, `木桩模式下玩家闪避正常消耗体力（stam=${me.stam.toFixed(1)}）`);
ok(du.stam > 99, `打靶木桩闪避仍免费（stam=${du.stam.toFixed(1)}）`);

// ===== 普攻：两连发追踪命中160 =====
me.abilityCd = 99; me.qCd = 99;
stepMatch(m, [{ shoot: true, mx: dummy.x, my: dummy.y - 31.5 }, {}]);
let shot2 = false;
for (let t = 0; t < 30; t++) { stepMatch(m, [{}, {}]); if (m.bullets.length >= 2) { shot2 = true; break; } }
ok(shot2, '两连发出膛（间隔0.15秒）');
for (let t = 0; t < 90; t++) stepMatch(m, [{}, {}]);
ok(m.dummyHits.some(h => h.dmg === 160), `子弹命中160（${m.dummyHits.filter(h => h.dmg === 160).length}次）`);

// ===== E：僚机降落，每0.2秒向鼠标指针方向一列3发 =====
me.abilityCd = 0;
stepMatch(m, [{ ability: true, mx: dummy.x, my: dummy.y - 31.5 }, {}]);
ok(m.drones.length === 1, 'E召唤僚机');
ok(m.drones[0].y <= dummy.y - 34.75 - 180 && m.drones[0].state === 'fall', `僚机从头顶上方生成（y=${m.drones[0].y.toFixed(0)}）`);
me.qCd = 99; me.abilityCd = 99;
let colSeen = 0, maxCol = 0, horiz = true, sp150 = true;
for (let t = 0; t < 60 * 2.5; t++) { // 2.5秒观察窗（僚机寿命3秒，窗口内保持在场）
  stepMatch(m, [{}, {}]);
  const catt = m.bullets.filter(b => b.bt === 9);
  if (catt.length >= 3) { colSeen++; maxCol = Math.max(maxCol, catt.length); }
  for (const b of m.bullets.filter(b => b.bt === 9)) {
    if (Math.abs(b.vy) > 1) horiz = false;
    if (Math.abs(Math.hypot(b.vx, b.vy) - 980 * 1.5) > 30) sp150 = false;
  }
}
ok(colSeen >= 10, `僚机每0.2秒齐射（2.5秒内密集覆盖${colSeen}帧）`);
ok(maxCol >= 3, `一列三个（同屏${maxCol}颗）`);
ok(horiz, '僚机子弹纯水平');
ok(sp150, '僚机弹速150%（1470px/s）');
ok(m.drones.length >= 1 && m.drones[0].state === 'hover', '僚机降落完成进入跟随');

// ===== E方向：指向鼠标指针（可斜向）+ 冻结中仍攻击 =====
{
  const m2 = createMatch(5003, [CHARACTERS[CATTAIL].weapon, { type: 'none' }], { dummy: true });
  const [p, d2] = m2.players;
  for (let t = 0; t < 200; t++) stepMatch(m2, [{}, {}]);
  p.abilityCd = 0;
  stepMatch(m2, [{ ability: true, mx: d2.x, my: d2.y - 31.5 }, {}]);
  for (let t = 0; t < 60; t++) stepMatch(m2, [{ mx: d2.x + 400, my: d2.y - 600 }, {}]); // 瞄向右上（明显斜向）
  let diag = false, colPerp = false;
  for (let t = 0; t < 60; t++) {
    stepMatch(m2, [{ mx: d2.x + 400, my: d2.y - 600 }, {}]);
    const db = m2.bullets.filter(b => b.bt === 9);
    if (db.some(b => b.vx > 1000 && b.vy < -200)) diag = true;
    // 一列三个：同一轮齐射（同vx同vy）的三发，沿垂直于弹道方向排列，总跨度≈52px
    const groups = {};
    for (const b of db) {
      const k = b.vx.toFixed(1) + '|' + b.vy.toFixed(1);
      (groups[k] = groups[k] || []).push(b);
    }
    for (const k in groups) {
      const g = groups[k];
      if (g.length >= 3) {
        const ux = Math.hypot(g[0].vx, g[0].vy) ? g[0].vx / Math.hypot(g[0].vx, g[0].vy) : 1;
        const uy = Math.hypot(g[0].vx, g[0].vy) ? g[0].vy / Math.hypot(g[0].vx, g[0].vy) : 0;
        const proj = g.map(b => (-uy) * b.x + ux * b.y).sort((a, b) => a - b); // 投影到垂直轴
        if (Math.abs(proj[proj.length - 1] - proj[0] - 52) < 6) colPerp = true;
      }
    }
  }
  ok(diag, '僚机子弹斜向射向鼠标指针（右上）');
  ok(colPerp, '一列三个沿垂直于弹道方向排列');
  const snapDiag = snapshot(m2);
  ok(snapDiag.dr[0][3] === 1, `僚机方向随鼠标同步（横向分量向右，f=${snapDiag.dr[0][3]}）`);
  // 主人完全冻结中僚机仍攻击
  p.fzT = 1.0;
  for (let t = 0; t < 30; t++) stepMatch(m2, [{ mx: d2.x + 400, my: d2.y - 600 }, {}]);
  ok(p.fzT > 0 && p.fzT < 1, `主人处于完全冻结（fzT=${p.fzT.toFixed(2)}）`);
  const fired = m2.bullets.filter(b => b.fromDrone).length;
  ok(fired >= 3, `冻结中僚机仍攻击（在飞僚机弹${fired}发）`);
  // 瞄向左侧：等冻结结束→重新召唤僚机（寿命3秒，前段已到期）→验证方向同步翻转
  for (let t = 0; t < 45 && p.fzT > 0; t++) stepMatch(m2, [{ mx: p.x - 400, my: p.y - 40 }, {}]); // 等冻结结束
  p.abilityCd = 0;
  stepMatch(m2, [{ ability: true, mx: p.x - 400, my: p.y - 40 }, {}]);
  for (let t = 0; t < 50; t++) stepMatch(m2, [{ mx: p.x - 400, my: p.y - 40 }, {}]); // 等降落
  let sawLeftB = false;
  for (let t = 0; t < 40; t++) {
    stepMatch(m2, [{ mx: p.x - 400, my: p.y - 40 }, {}]);
    if (m2.bullets.some(b => b.fromDrone && b.vx < -500)) sawLeftB = true;
  }
  ok(sawLeftB, '僚机向左（鼠标左瞄）射击');
  const snapLeft = snapshot(m2);
  const fLeft = snapLeft.dr.length ? snapLeft.dr[0][3] : 'none';
  ok(snapLeft.dr.length > 0 && snapLeft.dr[0][3] === -1, `僚机方向随鼠标左瞄同步（f=${fLeft}）`);
}

// ===== 等E僚机到期（3秒寿命，消除跨段干扰），再测Q =====
me.qCd = 99; me.abilityCd = 99;
for (let t = 0; t < 60 * 3.5; t++) stepMatch(m, [{}, {}]);
ok(m.drones.length === 0, `E僚机3秒后消散（剩余${m.drones.length}架）`);

// ===== Q：特殊状态 + 每命中4次召唤僚机 + 状态会结束 =====
me.qCd = 0;
stepMatch(m, [{ q: true, mx: dummy.x, my: dummy.y - 31.5 }, {}]);
ok(me.drs > 7.5, `Q进入特殊状态8秒（drs=${me.drs.toFixed(1)}）`);
ok(me.qCd > 14, `Q冷却重置15（qCd=${me.qCd.toFixed(1)}）`);
const dronesBefore = m.drones.length;
const hitsBefore = m.dummyHits.length;
me.abilityCd = 99;
let maxDrones = m.drones.length;
for (let t = 0; t < 60 * 4 && m.drones.length < dronesBefore + 1; t++) {
  stepMatch(m, [{ shoot: true, mx: dummy.x, my: dummy.y - 31.5 }, {}]);
  maxDrones = Math.max(maxDrones, m.drones.length);
}
ok(m.drones.length >= dronesBefore + 1, `命中3次召唤僚机（${dronesBefore}→${m.drones.length}，累计命中${m.dummyHits.length - hitsBefore}次）`);
ok(me.dronHits >= 0 && me.dronHits < 3, `命中计数归零重计（当前${me.dronHits}）`);
// 特殊状态8秒后结束（回归：衰减不丢失）+ 防爆炸（僚机子弹不计入召唤，数量有界）
me.qCd = 99;
for (let t = 0; t < 60 * 8.2; t++) {
  stepMatch(m, [{}, {}]);
  maxDrones = Math.max(maxDrones, m.drones.length);
}
ok(me.drs === 0, `特殊状态8秒后结束（drs=${me.drs.toFixed(2)}）`);
ok(m.drones.length === 0, `僚机寿命3秒消散（剩余${m.drones.length}架）`);
ok(maxDrones <= 6, `防爆炸：僚机数量有界（峰值${maxDrones}，上限8）`);

// ===== AI：猫尾草能用E与Q（猫尾草放player1，AI才能驱动它）=====
const m3 = createMatch(5004, [CHARACTERS[3].weapon, CHARACTERS[CATTAIL].weapon]);
const cpu = m3.players[1];
for (let t = 0; t < 200; t++) stepMatch(m3, [{}, {}]);
cpu.x = m3.players[0].x + 320;
let aiE = false, aiQ = false;
for (let t = 0; t < 60 * 20 && !(aiE && aiQ); t++) { // 20秒窗口：E起手冷却10s、Q起手冷却15s都够转好
  stepMatch(m3, [{}, aiInput(m3, cpu)]);
  if (m3.drones.some(d => d.ow === 1)) aiE = true;
  if (cpu.drs > 0) aiQ = true;
}
ok(aiE, 'AI猫尾草会施放E召唤僚机');
ok(aiQ, 'AI猫尾草会施放Q特殊状态');

console.log(fail === 0 ? '\n=== 全部通过 ===' : `\n=== ${fail} 项失败 ===`);
process.exit(fail === 0 ? 0 : 1);
