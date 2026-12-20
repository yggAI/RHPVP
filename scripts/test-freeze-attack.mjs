// 冰冻只封锁新攻击：进行中的连发/弹幕/已施放技能不暂停；已发弹道不受影响
import { createMatch, stepMatch, MAX_HP } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + msg); if (!cond) fail++; };

// 场景1：樱桃射手连发中途被冰冻——剩余3发继续打出
{
  const m = createMatch(789, [CHARACTERS[1].weapon, CHARACTERS[2].weapon]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  const c = m.players[0];
  stepMatch(m, [{ shoot: true, mx: 9999, my: 0 }, {}]); // 第1发出膛，burstLeft=3
  const first = m.bullets.filter(b => b.owner === 0).length;
  ok(first === 1, `连发第1发出膛（${first}）`);
  c.fz = 600; c.fzT = 3; // 立即完全冰冻
  const b0 = m.bullets.length;
  for (let t = 0; t < 40; t++) stepMatch(m, [{}, {}]); // 0.67秒 > 剩余3发×0.15s间隔
  ok(m.bullets.length >= b0 + 3, `连发中途冰冻：剩余3发不暂停继续打出（+${m.bullets.length - b0}）`);
}

// 场景2：樱桃E弹幕中途被冰冻——剩余列继续打出（4列×3发共12颗）
{
  const m = createMatch(790, [CHARACTERS[1].weapon, CHARACTERS[2].weapon]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  for (let t = 0; t < 60 * 9 && m.players[0].abilityCd > 0; t++) stepMatch(m, [{}, {}]); // 等开局E冷却（7.5秒+余量）
  const c = m.players[0];
  c.y = 1500; // 抬高射手：避免向下偏移列碰地面消失干扰计数
  stepMatch(m, [{ ability: true, mx: 9999, my: c.y - 34.75 }, {}]); // 第1列出膛（3颗），剩余3列排队
  const first = m.bullets.filter(b => b.owner === 0).length;
  ok(first === 3, `E弹幕第1列出膛（${first}颗）`);
  c.fz = 600; c.fzT = 3; // 立即完全冰冻
  for (let t = 0; t < 40; t++) stepMatch(m, [{}, {}]); // 0.67秒 > 剩余3列×0.15s
  const total = m.bullets.filter(b => b.owner === 0).length;
  ok(total === 12, `E弹幕中途冰冻：剩余列不暂停，共12颗（${total}）`);
}

// 场景3：冰冻中不能发起新攻击（回归确认）
{
  const m = createMatch(791, [CHARACTERS[1].weapon, CHARACTERS[3].weapon]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  const c = m.players[0];
  c.fz = 600; c.fzT = 3; // 冰冻
  const b0 = m.bullets.length;
  for (let t = 0; t < 30; t++) stepMatch(m, [{ shoot: true, ability: true, q: true, mx: 9999, my: 0 }, {}]);
  ok(m.bullets.length === b0, `冰冻中新普攻被封（子弹数${m.bullets.length - b0}新增）`);
  // 解冻后恢复攻击
  for (let t = 0; t < 60 * 3.2 && c.fzT > 0; t++) stepMatch(m, [{}, {}]);
  stepMatch(m, [{ shoot: true, mx: 9999, my: 0 }, {}]);
  ok(m.bullets.length > b0, '解冻后普攻恢复');
}

// 场景4：已发弹道与已施放技能不暂停——杉叶Q追踪弹在主人被冰冻后继续追踪伤害
{
  const m = createMatch(792, [CHARACTERS[3].weapon, CHARACTERS[0].weapon]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  const me = m.players[0], foe = m.players[1];
  me.qCd = 0; foe.x = me.x + 400;
  stepMatch(m, [{ q: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
  ok(m.bullets.some(b => b.trackAlways), '杉叶Q追踪弹已发射');
  me.fz = 600; me.fzT = 3; // 主人立即被冰冻
  const hp0 = foe.hp;
  let ticked = false;
  for (let t = 0; t < 60 * 2 && !ticked; t++) {
    stepMatch(m, [{}, {}]);
    if (foe.hp < hp0) ticked = true;
  }
  ok(ticked, `主人冰冻中Q弹道继续追踪并伤害（${hp0 - foe.hp}）`);
}

console.log(fail === 0 ? '\n=== 全部通过 ===' : `\n=== ${fail} 项失败 ===`);
process.exit(fail === 0 ? 0 : 1);
