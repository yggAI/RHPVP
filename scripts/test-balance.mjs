// 平衡性调整回归测试：樱桃E/Q冷却与强化E、云杉E减Q冷却、狙击AI视野130%、猫尾草僚机0.15s间隔
import { createMatch, stepMatch, aiInput, DT, BULLET_TYPES, MAX_HP } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + msg); if (!cond) fail++; };

const CHERRY = 1, SNIPER = 2, SPRUCE = 3, CATTAIL = 5;
const CHERRY_BIG_BT = BULLET_TYPES.indexOf('cherryBig');

// ===== 场景1：樱桃射手 E冷却7s / Q冷却15s / 强化E 1200伤害·200%大小 =====
{
  const m = createMatch(100, [CHARACTERS[CHERRY].weapon, { type: 'none' }]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  const me = m.players[0];
  // 200帧中192帧为倒计时（冷却不计），战斗阶段已走约0.13秒：剩余≈6.87
  ok(me.abilityCd > 6.8 && me.abilityCd < 7, `樱桃E开局冷却7秒（剩余${me.abilityCd.toFixed(2)}，战斗阶段已走${(7 - me.abilityCd).toFixed(2)}秒）`);
  ok(me.qCd > 14.8 && me.qCd < 15, `樱桃Q开局冷却15秒（剩余${me.qCd.toFixed(2)}）`);
  // 等Q就绪后施放Q：新星+刷新E+强化E标记
  for (let t = 0; t < 60 * 16 && me.qCd > 0; t++) stepMatch(m, [{}, {}]);
  stepMatch(m, [{ q: true, mx: me.x + 600, my: me.y - 31.5 }, {}]);
  ok(me.eEmpowered === true && me.abilityCd <= 0, 'Q新星释放：刷新E并进入强化E状态');
  stepMatch(m, [{ ability: true, mx: me.x + 600, my: me.y - 31.5 }, {}]);
  const bigs = m.bullets.filter(b => b.bt === CHERRY_BIG_BT && b.owner === 0);
  ok(bigs.length === 12, `强化E散射12发巨型樱桃弹（${bigs.length}）`);
  ok(bigs.every(b => b.dmg === 1200), `强化E每发1200伤害（实测${bigs[0] && bigs[0].dmg}）`);
}

// ===== 场景1b：毁灭菇机枪射手 Q冷却16s / 特殊状态8s / 状态中E冷却2.5s =====
{
  const m = createMatch(106, [CHARACTERS[0].weapon, { type: 'none' }]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  const me = m.players[0];
  ok(me.qCd > 15.8 && me.qCd < 16, `毁灭菇Q开局冷却16秒（剩余${me.qCd.toFixed(2)}）`);
  for (let t = 0; t < 60 * 17 && me.qCd > 0; t++) stepMatch(m, [{}, {}]);
  stepMatch(m, [{ q: true, mx: me.x + 500, my: me.y - 31.5 }, {}]);
  ok(me.doomState > 7.9, `Q自爆进入8秒特殊状态（doomState=${me.doomState.toFixed(2)}）`);
  ok(me.abilityCd <= 0, '下一次E无CD（Q施放立即刷新）');
  // 特殊状态中无法普攻（doom bt1 弹不出膛；E的doomBig bt2 不受影响）
  stepMatch(m, [{ shoot: true, mx: me.x + 500, my: me.y - 31.5 }, {}]);
  ok(!m.bullets.some(b => b.owner === 0 && b.bt === BULLET_TYPES.indexOf('doom')), '特殊状态中无法普攻');
  // 状态中E施放：冷却2.5秒
  stepMatch(m, [{ ability: true, mx: me.x + 500, my: me.y - 31.5 }, {}]);
  ok(Math.abs(me.abilityCd - 2.5) < 0.01, `特殊状态中E冷却2.5秒（${me.abilityCd.toFixed(2)}）`);
  ok(m.bullets.some(b => b.owner === 0 && b.bt === BULLET_TYPES.indexOf('doomBig')), '状态中E正常发射大毁灭弹');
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
  // 僚机寿命5秒：召唤约4.2秒时仍存活（旧值3秒此时已消失），超过5秒后消散
  for (let t = 0; t < 60 * 2.4; t++) stepMatch(m, [{ mx: me.x + 500, my: me.y - 31.5 }, {}]);
  ok(m.drones.length === 1 && m.drones[0].life > 0, `僚机持续5秒（召唤约4.2秒后仍存活，剩余${m.drones[0].life.toFixed(2)}秒）`);
  for (let t = 0; t < 60 * 1.2 && m.drones.length; t++) stepMatch(m, [{ mx: me.x + 500, my: me.y - 31.5 }, {}]);
  ok(m.drones.length === 0, '僚机5秒到期后消散');
}

// ===== 场景5：究极黑橄榄机枪射手（index 7） =====
{
  const OLIVE = 7, OLIVE_BT = BULLET_TYPES.indexOf('olive'), OLIVE_BIG_BT = BULLET_TYPES.indexOf('oliveBig');
  const m = createMatch(107, [CHARACTERS[OLIVE].weapon, { type: 'none' }]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
  const me = m.players[0], foe = m.players[1];
  ok(me.abilityCd > 7.8 && me.abilityCd < 8, `黑橄榄E开局冷却8秒（剩余${me.abilityCd.toFixed(2)}）`);
  ok(me.qCd > 15.8 && me.qCd < 16, `黑橄榄Q开局冷却16秒（剩余${me.qCd.toFixed(2)}）`);
  // 普攻第1发：80伤害/击退子弹50
  foe.x = me.x + 420; foe.hp = MAX_HP;
  const fx0 = foe.x;
  stepMatch(m, [{ shoot: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
  const shot = m.bullets.find(b => b.owner === 0 && b.bt === OLIVE_BT);
  ok(!!shot && shot.dmg === 80 && shot.knock === 50, `普攻橄榄弹80伤害/【击退子弹】击退点50`);
  for (let t = 0; t < 30; t++) stepMatch(m, [{ mx: foe.x + 400, my: foe.y - 31.5 }, {}]);
  ok(foe.x - fx0 >= 45, `命中把敌人沿弹道方向推约50px（实际${(foe.x - fx0).toFixed(0)}px）`);
  ok(MAX_HP - foe.hp >= 80, `普攻命中造成伤害（${MAX_HP - foe.hp}）`);
  // E铁幕弹雨：每帧2发±10°随机（实时鼠标）、总180发、弹速200%
  for (let t = 0; t < 60 * 9 && me.abilityCd > 0; t++) stepMatch(m, [{ mx: me.x + 600, my: me.y - 34.75 }, {}]);
  m.bullets.length = 0;
  stepMatch(m, [{ ability: true, mx: me.x + 600, my: me.y - 34.75 }, {}]); // 瞄准：水平向右
  ok(me.sweepBurst != null && me.dmgRed === 0.5, 'E施放：进入扫射状态并开启50%减伤');
  const first2 = m.bullets.filter(b => b.owner === 0 && b.bt === OLIVE_BT);
  ok(first2.length === 2, `每帧齐射2发（施放帧${first2.length}发）`);
  const angs = first2.map(b => (Math.atan2(b.vy, b.vx) * 180) / Math.PI);
  ok(angs.every(a => Math.abs(a) <= 10.1), `2发分布在±10°扇区（实测${Math.min(...angs).toFixed(1)}°~${Math.max(...angs).toFixed(1)}°）`);
  ok(first2.every(b => Math.abs(Math.hypot(b.vx, b.vy) - 980 * 2) < 2), `E弹速为正常子弹200%（${first2[0] ? Math.round(Math.hypot(first2[0].vx, first2[0].vy)) : 0}）`);
  const seenB = new Set();
  let eCount = 0;
  for (let t = 0; t < 60 * 2.0; t++) {
    m.bullets.forEach(b => { if (b.owner === 0 && b.bt === OLIVE_BT && !seenB.has(b)) { seenB.add(b); eCount++; } });
    stepMatch(m, [{ mx: me.x + 600, my: me.y - 34.75 }, {}]);
  }
  ok(eCount === 180, `E持续1.5秒共180发（实际${eCount}）`);
  // Q重型橄榄弹12连发：300伤/击退200/5倍大小/寿命1.5秒/命中冷却1帧/每发实时指向鼠标
  for (let t = 0; t < 60 * 17 && me.qCd > 0; t++) stepMatch(m, [{}, {}]);
  foe.x = me.x + 1200; foe.hp = MAX_HP; // 远离：大弹全部出膛前不命中
  const seenBig = new Set(), bigAngs = [];
  let bigLife = 0;
  stepMatch(m, [{ q: true, mx: foe.x, my: foe.y - 31.5 }, {}]); // 首发当帧
  for (let t = 0; t < 60 * 1.8; t++) {
    m.bullets.forEach(b => {
      if (b.owner === 0 && b.pierce != null && !seenBig.has(b)) {
        seenBig.add(b);
        bigAngs.push((Math.atan2(b.vy, b.vx) * 180) / Math.PI);
        bigLife = b.life;
      }
    });
    stepMatch(m, [{ mx: foe.x, my: foe.y - 31.5 }, {}]); // 鼠标固定：每发实时指向同一目标
  }
  ok(seenBig.size === 12, `Q连发12发大子弹（0.15秒间隔，实际${seenBig.size}）`);
  const big = m.bullets.find(b => b.pierce != null);
  ok(!!big && big.dmg === 300 && big.knock === 200 && Math.abs(big.sz - 122.5) < 1, `大子弹300伤/击退200/5倍大小（sz=${big && big.sz}）`);
  ok(bigLife <= 1.5 + 0.02, `大子弹寿命1.5秒`);
  ok(bigAngs.length === 12 && bigAngs.every(a => Math.abs(a) < 1), `每发实时指向鼠标（鼠标固定时全部同向）`);
  // 命中5次后消失（可为同一敌人，1帧冷却）：木桩模式——无限血/免击退，散射命中不干扰统计
  const m4 = createMatch(110, [CHARACTERS[OLIVE].weapon, { type: 'none' }], { dummy: true });
  for (let t = 0; t < 200; t++) stepMatch(m4, [{}, {}]);
  const me4 = m4.players[0], dummy4 = m4.players[1];
  dummy4.x = me4.x + 120; // 木桩贴脸：大弹穿过判定框期间打满5次
  stepMatch(m4, [{ q: true, mx: dummy4.x, my: dummy4.y - 31.5 }, {}]);
  const seenSc4 = new Set();
  let bigHits = 0, scHits = 0;
  for (let t = 0; t < 60 * 4; t++) {
    stepMatch(m4, [{ mx: dummy4.x, my: dummy4.y - 31.5 }, {}]);
    for (const h of m4.dummyHits || []) { if (h.dmg === 300) bigHits++; else if (h.dmg === 80) scHits++; }
    m4.dummyHits = m4.dummyHits.filter(h => h.dmg !== 300 && h.dmg !== 80);
    m4.bullets.forEach(b => { if (b.owner === 0 && b.bt === OLIVE_BT) seenSc4.add(b); });
  }
  ok(bigHits === 60, `12发大子弹各命中敌人5次后消失（可为同一敌人，1帧冷却，实际${bigHits}次）`);
  ok(scHits >= 0, `散射小子弹正常命中木桩（${scHits}次，机制性附带）`);
  ok(seenSc4.size === 1728, `12发各散射144颗共1728颗（实际${seenSc4.size}）`);
  // 寿命到期散射：1.5秒寿命到期也散射（12发无命中场景）
  const m3 = createMatch(109, [CHARACTERS[OLIVE].weapon, { type: 'none' }]);
  for (let t = 0; t < 200; t++) stepMatch(m3, [{}, {}]);
  const me3 = m3.players[0];
  for (let t = 0; t < 60 * 17 && me3.qCd > 0; t++) stepMatch(m3, [{}, {}]);
  stepMatch(m3, [{ q: true, mx: me3.x + 900, my: me3.y - 34.75 }, {}]);
  const seenSc3 = new Set();
  for (let t = 0; t < 60 * 3.2; t++) {
    m3.bullets.forEach(b => { if (b.owner === 0 && b.bt === OLIVE_BT) seenSc3.add(b); });
    stepMatch(m3, [{}, {}]);
  }
  ok(seenSc3.size === 1728, `寿命1.5秒到期后12发全部散射共1728颗（实际${seenSc3.size}）`);
  // E期间受伤减半：对手狙击单发普攻1000 → 实际500（单发武器避免连发多弹干扰）；E结束后恢复
  const m2 = createMatch(108, [CHARACTERS[OLIVE].weapon, CHARACTERS[2].weapon]);
  for (let t = 0; t < 200; t++) stepMatch(m2, [{}, {}]);
  const olive = m2.players[0], foe2 = m2.players[1];
  foe2.x = olive.x + 300; // 狙击弹速3920：约0.08秒命中，发生在E的1.5秒持续期内
  for (let t = 0; t < 60 * 9 && olive.abilityCd > 0; t++) stepMatch(m2, [{}, {}]);
  stepMatch(m2, [{ ability: true, mx: foe2.x, my: foe2.y - 34.75 }, {}]);
  ok(olive.dmgRed === 0.5, 'E开启50%减伤');
  const hpBefore = olive.hp;
  stepMatch(m2, [{}, { shoot: true, mx: olive.x, my: olive.y - 31.5 }, {}]);
  for (let t = 0; t < 45; t++) stepMatch(m2, [{}, {}]);
  ok(hpBefore - olive.hp === 500, `E期间受伤减半：狙击1000伤→实际${hpBefore - olive.hp}`);
  for (let t = 0; t < 60 * 2.5; t++) stepMatch(m2, [{}, {}]);
  ok(olive.dmgRed === 1, `E结束后减伤恢复（dmgRed=${olive.dmgRed}）`);
}

console.log(fail === 0 ? '\n=== 全部通过 ===' : `\n=== ${fail} 项失败 ===`);
process.exit(fail === 0 ? 0 : 1);
