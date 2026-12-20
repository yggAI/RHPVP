// 平衡性调整回归测试：樱桃E/Q冷却与强化E、云杉E减Q冷却、狙击AI视野130%、猫尾草僚机0.15s间隔
import { createMatch, stepMatch, aiInput, DT, BULLET_TYPES } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + msg); if (!cond) fail++; };

const CHERRY = 1, SNIPER = 2, SPRUCE = 3, CATTAIL = 5;
const CHERRY_BIG_BT = BULLET_TYPES.indexOf('cherryBig');

// ===== 场景1：樱桃射手 E冷却7.5s / Q冷却17s / 强化E 900伤害 =====
{
  const m = createMatch(100, [CHARACTERS[CHERRY].weapon, { type: 'none' }]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  const me = m.players[0];
  // 200帧中192帧为倒计时（冷却不计），战斗阶段已走约0.13秒：剩余≈7.37
  ok(me.abilityCd > 7.3 && me.abilityCd < 7.5, `樱桃E开局冷却7.5秒（剩余${me.abilityCd.toFixed(2)}，战斗阶段已走${(7.5 - me.abilityCd).toFixed(2)}秒）`);
  ok(me.qCd > 16.8 && me.qCd < 17, `樱桃Q开局冷却17秒（剩余${me.qCd.toFixed(2)}）`);
  // 等Q就绪后施放Q：新星+刷新E+强化E标记
  for (let t = 0; t < 60 * 18 && me.qCd > 0; t++) stepMatch(m, [{}, {}]);
  stepMatch(m, [{ q: true, mx: me.x + 600, my: me.y - 31.5 }, {}]);
  ok(me.eEmpowered === true && me.abilityCd <= 0, 'Q新星释放：刷新E并进入强化E状态');
  stepMatch(m, [{ ability: true, mx: me.x + 600, my: me.y - 31.5 }, {}]);
  const bigs = m.bullets.filter(b => b.bt === CHERRY_BIG_BT && b.owner === 0);
  ok(bigs.length === 12, `强化E散射12发巨型樱桃弹（${bigs.length}）`);
  ok(bigs.every(b => b.dmg === 900), `强化E每发900伤害（实测${bigs[0] && bigs[0].dmg}）`);
}

// ===== 场景2：云杉 E 为 Q 减少 ceil(能量/200) 秒冷却 =====
{
  const m = createMatch(101, [CHARACTERS[SPRUCE].weapon, { type: 'none' }]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  const me = m.players[0];
  for (let t = 0; t < 60 * 7 && me.abilityCd > 0; t++) stepMatch(m, [{}, {}]);
  // 能量500：ceil(500/200)=3秒
  me.energy = 500; me.qCd = 12;
  stepMatch(m, [{ ability: true, mx: me.x + 500, my: me.y - 31.5 }, {}]);
  ok(Math.abs(me.qCd - 9) < 0.02, `云杉E后Q冷却 12−ceil(500/200)=9秒（${me.qCd.toFixed(2)}）`);
  // 能量1000：ceil(1000/200)=5秒；剩余2秒降为负数→0（立刻冷却完成）
  for (let t = 0; t < 60 * 7 && me.abilityCd > 0; t++) stepMatch(m, [{}, {}]);
  me.energy = 1000; me.qCd = 2;
  stepMatch(m, [{ ability: true, mx: me.x + 500, my: me.y - 31.5 }, {}]);
  ok(me.qCd === 0, `云杉E后Q冷却 2−5降负→0（${me.qCd}）`);
}

// ===== 场景3：狙击AI视野130%（1000px处可开火；其他角色视野950不开火）=====
{
  const m = createMatch(102, [CHARACTERS[SNIPER].weapon, { type: 'none' }]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  const me = m.players[0], foe = m.players[1];
  foe.x = me.x + 1000; // 超出基础视野950，在狙击130%视野1235内
  let shot = false;
  for (let t = 0; t < 60 * 4 && !shot; t++) {
    const inp = aiInput(m, me);
    if (inp.shoot) shot = true;
    stepMatch(m, [inp, {}]);
  }
  ok(shot, '狙击AI在1000px处开火（视野130%=1235px，普攻判定同步扩大）');

  const m2 = createMatch(103, [CHARACTERS[CHERRY].weapon, { type: 'none' }]);
  for (let t = 0; t < 200; t++) stepMatch(m2, [{}, {}]);
  const me2 = m2.players[0];
  m2.players[1].x = me2.x + 1000;
  let shot2 = false;
  // 只调 aiInput 不推进仿真（AI 不移动，距离保持 1000px）：对照基础视野 950 下的开火判定
  for (let t = 0; t < 240 && !shot2; t++) {
    const inp = aiInput(m2, me2);
    if (inp.shoot) shot2 = true;
  }
  ok(!shot2, '对照：樱桃AI在1000px处不开火（基础视野950）');
}

// ===== 场景4：猫尾草僚机 0.15 秒一轮齐射（一列三发）=====
{
  const m = createMatch(104, [CHARACTERS[CATTAIL].weapon, { type: 'none' }]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  const me = m.players[0];
  for (let t = 0; t < 60 * 11 && me.abilityCd > 0; t++) stepMatch(m, [{}, {}]);
  stepMatch(m, [{ ability: true, mx: me.x + 500, my: me.y - 31.5 }, {}]);
  ok(m.drones.length === 1, '僚机已召唤');
  for (let t = 0; t < 45 && m.drones[0].state !== 'hover'; t++) stepMatch(m, [{ mx: me.x + 500, my: me.y - 31.5 }, {}]);
  ok(m.drones[0].state === 'hover', '僚机降落完成');
  // 统计齐射轮数（每轮 fireDroneColumn 恰好产生1个僚机位置 muzzle fx，stepMatch 每帧清空 fx）
  let volleys = 0;
  for (let t = 0; t < 60 * 1.2; t++) {
    stepMatch(m, [{ mx: me.x + 500, my: me.y - 31.5 }, {}]);
    if (m.fx.some(f => f.t === 'muzzle' && Math.abs(f.x - m.drones[0].x) < 30)) volleys++;
  }
  ok(volleys >= 7 && volleys <= 9, `僚机0.15秒一轮齐射（1.2秒${volleys}轮，旧值0.2秒为6轮）`);
}

console.log(fail === 0 ? '\n=== 全部通过 ===' : `\n=== ${fail} 项失败 ===`);
process.exit(fail === 0 ? 0 : 1);
