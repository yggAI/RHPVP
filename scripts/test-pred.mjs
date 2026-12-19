/** 本地预测保真度测试：pred.js 复刻 sim.stepPlayer 运动学的正确性验证.
 *
 * 1) 权威轨迹 vs 预测轨迹：同输入逐tick比对（移动/跳跃/闪避/摩擦停止/冻结减速）
 *    —— 若复刻有偏差，预测位置会与快照持续失步，误差断言立即失败
 * 2) 调和：人为偏移后误差平滑收敛；大偏移硬同步
 * 3) 跟随模式：非战斗阶段/死亡/异常状态退化为快照跟随
 */
import assert from 'node:assert';
import { createMatch, stepMatch, snapshot, ARENA, DT } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';
import { createPred, predTick, predReconcile } from '../src/game/pred.ts';

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log(`PASS | ${msg}`); }
  else { fail++; console.log(`FAIL | ${msg}`); }
}

/* 首拍同步：预测状态完整继承权威状态（原始浮点，无快照取整） */
function rawSync(P, pl) {
  Object.assign(P, {
    x: pl.x, y: pl.y, vx: pl.vx || 0, vy: pl.vy || 0, onGround: !!pl.onGround,
    facing: pl.facing || 1, stam: pl.stam ?? 100, fz: pl.fz || 0, fzT: pl.fzT || 0,
    follow: false, lastHp: pl.hp, errX: 0, errY: 0,
  });
}

/* ---------- 场景1：移动+跳跃+闪避+摩擦（300tick） ---------- */
{
  const m = createMatch(9101, [CHARACTERS[0].weapon, CHARACTERS[1].weapon], {});
  m.phase = 'fight';
  m.countdown = 0;
  const seq = [];
  for (let i = 0; i < 300; i++) {
    const inp = { left: false, right: false, jump: false, dodge: false, shoot: false };
    if (i < 60) inp.right = true;           // 向右加速
    if (i === 60) inp.jump = true;          // 跳跃（边沿）
    if (i > 60 && i < 120) inp.right = true; // 空中继续右移
    if (i === 150) inp.dodge = true;        // 闪避瞬移（边沿，向右趋势）
    if (i >= 180 && i < 240) inp.left = true; // 向左急停折返
    seq.push(inp);
  }
  const syncP = (P, me) => Object.assign(P, {
    x: me.x, y: me.y, vx: me.vx || 0, vy: me.vy || 0, onGround: !!me.og,
    facing: me.f || 1, stam: me.sm ?? 100, fz: me.fz || 0, fzT: me.fzn || 0,
    follow: false, lastHp: me.hp, errX: 0, errY: 0,
  });
  const P = createPred({ x: m.players[1].x, y: m.players[1].y });
  rawSync(P, m.players[1]);
  let maxErr = 0, maxBacklog = 0;
  for (let i = 0; i < seq.length; i++) {
    stepMatch(m, [{}, seq[i]]);
    predTick(P, seq[i], DT);
    const me = snapshot(m).p[1];
    const fid = Math.hypot(me.x - P.x, me.y - P.y); // 复刻保真度：调和前的纯预测误差（含快照取整±0.5）
    maxErr = Math.max(maxErr, fid);
    predReconcile(P, me, 'fight');
    maxBacklog = Math.max(maxBacklog, Math.abs(P.errX) + Math.abs(P.errY)); // 渲染平滑偏移积压
  }
  ok(maxErr < 1.5, `运动学复刻：全程最大保真误差 ${maxErr.toFixed(2)}px < 1.5（移动/跳跃/闪避/摩擦）`);
  ok(maxBacklog < 10, `渲染平滑偏移积压 ${maxBacklog.toFixed(2)}px < 10（视觉无感）`);
}

/* ---------- 场景2：冻结减速复刻（fz=100 时移速75%仍精确跟track） ---------- */
{
  const m = createMatch(9102, [CHARACTERS[0].weapon, CHARACTERS[1].weapon], {});
  m.phase = 'fight';
  m.countdown = 0;
  const syncP = (P, me) => Object.assign(P, {
    x: me.x, y: me.y, vx: me.vx || 0, vy: me.vy || 0, onGround: !!me.og,
    facing: me.f || 1, stam: me.sm ?? 100, fz: me.fz || 0, fzT: me.fzn || 0,
    follow: false, lastHp: me.hp, errX: 0, errY: 0,
  });
  const P = createPred({ x: m.players[1].x, y: m.players[1].y });
  rawSync(P, m.players[1]);
  let maxErr = 0;
  for (let i = 0; i < 180; i++) {
    const inp = { left: false, right: i % 2 === 0, jump: false, dodge: false, shoot: false };
    if (i === 30) m.players[1].fz = 100; // 权威侧：中途冻结（来自子弹，快照携带）
    stepMatch(m, [{}, inp]);
    predTick(P, inp, DT);
    const me = snapshot(m).p[1];
    maxErr = Math.max(maxErr, Math.hypot(me.x - P.x, me.y - P.y));
    predReconcile(P, me, 'fight');
  }
  ok(maxErr < 1.5, `冻结减速复刻：冻结值100（移速75%）下最大保真误差 ${maxErr.toFixed(2)}px < 1.5`);
}

/* ---------- 场景3：平台跳跃落顶 + 向下穿透检测 ---------- */
{
  const m = createMatch(9103, [CHARACTERS[0].weapon, CHARACTERS[1].weapon], {});
  m.phase = 'fight';
  m.countdown = 0;
  m.players[1].x = 1600; // 场地中央附近
  m.players[1].y = ARENA.ground;
  const P = createPred({ x: 1600, y: ARENA.ground });
  rawSync(P, m.players[1]);
  let maxErr = 0;
  for (let i = 0; i < 240; i++) {
    const inp = { left: false, right: false, jump: i === 0, dodge: false, shoot: false }; // 原地跳上平台
    stepMatch(m, [{}, inp]);
    predTick(P, inp, DT);
    const me = snapshot(m).p[1];
    maxErr = Math.max(maxErr, Math.hypot(me.x - P.x, me.y - P.y));
    predReconcile(P, me, 'fight');
  }
  ok(maxErr < 1.5, `垂直/平台碰撞复刻：原地跳跃落顶最大保真误差 ${maxErr.toFixed(2)}px < 1.5`);
}

/* ---------- 场景4：调和收敛（人为偏移40px → 0.5秒内收敛）+ 大偏移硬同步 ---------- */
{
  const m = createMatch(9104, [CHARACTERS[0].weapon, CHARACTERS[1].weapon], {});
  m.phase = 'fight';
  m.countdown = 0;
  const me0 = snapshot(m).p[1];
  const P = createPred(me0);
  Object.assign(P, { x: me0.x, y: me0.y, follow: false, lastHp: me0.hp });
  P.x += 40; // 预测领先40px
  const idle = { left: false, right: false, jump: false, dodge: false, shoot: false };
  let converged = -1;
  for (let i = 0; i < 60; i++) {
    stepMatch(m, [{}, idle]);
    const me = snapshot(m).p[1];
    predTick(P, idle, DT);
    predReconcile(P, me, 'fight');
    if (converged < 0 && Math.abs(me.x - (P.x + P.errX)) < 1) converged = i;
  }
  ok(converged >= 0 && converged < 40, `误差平滑收敛：40px偏移 ${converged}tick(<0.7秒)内收敛到1px内`);
  P.x += 500; // 大偏移：下一次调和应硬同步
  stepMatch(m, [{}, idle]);
  const me = snapshot(m).p[1];
  predTick(P, idle, DT);
  predReconcile(P, me, 'fight');
  ok(Math.abs(me.x - (P.x + P.errX)) < 0.5 && P.errX === 0, '大偏移(500px)硬同步：立即吸附且误差清零');
}

/* ---------- 场景5：跟随模式（非战斗/死亡/毁灭菇/磁场） ---------- */
{
  const m = createMatch(9105, [CHARACTERS[0].weapon, CHARACTERS[1].weapon], {});
  m.phase = 'countdown';
  const me0 = snapshot(m).p[1];
  const P = createPred(me0);
  const idle = { left: false, right: false, jump: false, dodge: false, shoot: false };
  predReconcile(P, me0, 'countdown');
  ok(P.follow === true, '非战斗阶段：进入跟随模式');
  predTick(P, idle, DT);
  m.phase = 'fight'; m.countdown = 0;
  const me1 = snapshot(m).p[1];
  predReconcile(P, me1, 'fight');
  ok(P.follow === false, '战斗阶段恢复：退出跟随模式');
  predReconcile(P, { ...me1, hp: 0 }, 'fight');
  ok(P.follow === true, '死亡：进入跟随模式');
  predReconcile(P, { ...me1, ds: 3 }, 'fight');
  ok(P.follow === true, '毁灭菇特殊状态：进入跟随模式');
  predReconcile(P, { ...me1, mg: 2 }, 'fight');
  ok(P.follow === true, '磁场作用中：进入跟随模式');
}

/* ---------- 场景6：受击硬同步（hp下降触发） ---------- */
{
  const m = createMatch(9106, [CHARACTERS[0].weapon, CHARACTERS[1].weapon], {});
  m.phase = 'fight';
  m.countdown = 0;
  const me0 = snapshot(m).p[1];
  const P = createPred(me0);
  Object.assign(P, { x: me0.x, y: me0.y, follow: false, lastHp: me0.hp });
  P.x = me0.x + 30; // 预测漂移30px（未超96阈值）
  const idle = { left: false, right: false, jump: false, dodge: false, shoot: false };
  stepMatch(m, [{}, idle]);
  m.players[1].hp -= 500; // 权威侧：受击掉血（模拟对方子弹命中）
  const me = snapshot(m).p[1];
  predTick(P, idle, DT);
  predReconcile(P, me, 'fight');
  ok(Math.abs(me.x - (P.x + P.errX)) < 0.5 && P.errX === 0, '受击硬同步：hp下降立即吸附快照位置');
}

console.log(`\n${pass} 项通过, ${fail} 项失败`);
process.exit(fail ? 1 : 0);
