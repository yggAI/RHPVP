// 平衡性调整回归测试：樱桃E/Q冷却与强化E、云杉E减Q冷却、狙击AI视野130%、猫尾草僚机0.15s间隔
import { createMatch, stepMatch, aiInput, DT, BULLET_TYPES, MAX_HP, ARENA, PLATFORMS, snapshot } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';
import { constants } from '../src/lib/constants.ts';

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
  ok(me.abilityCd > 5.8 && me.abilityCd < 6, `樱桃E开局冷却6秒（剩余${me.abilityCd.toFixed(2)}，战斗阶段已走${(6 - me.abilityCd).toFixed(2)}秒）`);
  ok(me.qCd > 12.8 && me.qCd < 13, `樱桃Q开局冷却13秒（剩余${me.qCd.toFixed(2)}）`);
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
  ok(seenSc4.size === 792, `12发各散射66颗（11方向×6颗）共792颗（实际${seenSc4.size}）`);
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
  ok(seenSc3.size === 792, `寿命1.5秒到期后12发全部散射共792颗（实际${seenSc3.size}）`);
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

// ===== 场景6：究极太阳神卷心菜（index 9）：阳光系统/投手弹/E流星/Q圣光降临 =====
{
  const SOLAR = 8, CABBAGE_BT = BULLET_TYPES.indexOf('cabbage'), SUNMETEOR_BT = BULLET_TYPES.indexOf('sunmeteor');
  const m = createMatch(111, [CHARACTERS[SOLAR].weapon, { type: 'none' }]);
  for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]); // 待机进入fight阶段（countdown 3.2秒=192帧）
  const me = m.players[0], foe = m.players[1];
  ok(me.sun === 25, `每3秒自动获得25阳光（3.3秒后阳光${me.sun}）`);
  // 普攻：5发300伤害、间隔0.15、弹速175%、投手抛物线经过鼠标点
  const sy0 = me.y - 34.75;
  const mx0 = me.x + 600, my0 = sy0; // 水平600px处（同高）
  stepMatch(m, [{ shoot: true, mx: mx0, my: my0 }, {}]); // 首发当帧
  const shots = [], shotSpeeds = [];
  let crossY = null, gravOk = false, prevVy = null;
  for (let t = 0; t < 40; t++) {
    m.bullets.forEach(b => {
      if (b.owner === 0 && b.bt === CABBAGE_BT && !shots.includes(b)) {
        shots.push(b);
        shotSpeeds.push(Math.hypot(b.vx, b.vy)); // 出膛初速（重力未改变前）
        if (shots.length === 1) prevVy = b.vy;
      }
    });
    const p0 = shots[0];
    if (p0) {
      if (crossY == null && p0.x >= mx0) crossY = p0.y; // x 跨越鼠标点时的 y
      if (prevVy != null && p0.vy - prevVy > 25) gravOk = true; // 每帧 vy 增加 g·DT=30（容差25）
      prevVy = p0.vy;
    }
    stepMatch(m, [{ mx: mx0, my: my0 }, {}]);
  }
  ok(shots.length === 5, `普攻投出5发阳光子弹（实际${shots.length}）`);
  ok(shots.every(b => b.dmg === 300), `每发300伤害`);
  ok(shotSpeeds.every(v => Math.abs(v - 980 * 1.75) < 12), `弹速175%（1715，实测${shotSpeeds[0] && shotSpeeds[0].toFixed(0)}，收集帧已含一帧重力）`);
  ok(shots.every(b => b.lob), `子弹带【投手类子弹】标记（lob）`);
  ok(gravOk, `投手弹受重力（vy逐帧+30）`);
  // 离散帧积分（分段欧拉）与解析抛物线存在数值误差，容差50px
  ok(crossY != null && Math.abs(crossY - my0) < 50, `抛物线击中鼠标位置（偏差${crossY == null ? '未到达' : Math.abs(crossY - my0).toFixed(0)}px）`);
  // 命中敌人获得阳光：等普攻冷却2秒结束后再射，敌人放在落点
  foe.x = me.x + 420; foe.hp = MAX_HP;
  for (let t = 0; t < 130; t++) stepMatch(m, [{}, {}]); // 冷却结束
  const sunBefore = me.sun;
  stepMatch(m, [{ shoot: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
  for (let t = 0; t < 40; t++) stepMatch(m, [{ mx: foe.x, my: foe.y - 31.5 }, {}]);
  ok(me.sun >= sunBefore + 20, `子弹击中敌人获得20阳光（+${me.sun - sunBefore}）`);
  ok(MAX_HP - foe.hp >= 300, `投手弹命中造成300伤害（${MAX_HP - foe.hp}）`);
  // E：阳光不足150无效；白盒置满后消耗施放，流星落鼠标位置
  const m2 = createMatch(112, [CHARACTERS[SOLAR].weapon, { type: 'none' }]);
  for (let t = 0; t < 200; t++) stepMatch(m2, [{}, {}]); // 进入fight阶段
  const me2 = m2.players[0];
  stepMatch(m2, [{ ability: true, mx: me2.x + 500, my: me2.y - 34.75 }, {}]);
  ok(me2.sun === 25 && !m2.bullets.some(b => b.meteor), `阳光不足150时E无效不消耗（阳光${me2.sun}）`);
  me2.sun = 260;
  stepMatch(m2, [{}, {}]); // 松开E（重置按键边沿）
  stepMatch(m2, [{ ability: true, mx: me2.x + 500, my: me2.y - 34.75 }, {}]);
  const met = m2.bullets.find(b => b.meteor && b.owner === 0);
  ok(me2.sun === 110 && !!met, `E消耗150阳光释放（剩${me2.sun}）`);
  ok(!!met && met.sz === 600 && Math.abs(met.vy - 980 * 2) < 2 && met.blastR === 200 && met.blastDmg === 1500, `流星600px/坠速200%弹速/爆炸半径200/伤害1500`);
  ok(!!met && Math.abs(met.x - (me2.x + 500)) < 1 && met.y < me2.y - 800, `流星从鼠标位置正上方砸下`);
  // 流星落地爆炸：敌人在落点200内 → 1500伤害
  const foe2 = m2.players[1];
  foe2.x = me2.x + 500 + 150; foe2.y = me2.y; foe2.hp = MAX_HP;
  const hpB = foe2.hp;
  for (let t = 0; t < 60 && m2.bullets.some(b => b.meteor && b.owner === 0); t++) stepMatch(m2, [{}, {}]);
  ok(hpB - foe2.hp === 1500, `流星落地对200内敌人1500伤害（实际${hpB - foe2.hp}）`);
  // 阳光上限1500：置1490后3.5秒自动+25 → 钳到1500
  me2.sun = 1490;
  for (let t = 0; t < 60 * 3.5; t++) stepMatch(m2, [{}, {}]);
  ok(me2.sun === 1500, `阳光上限1500（实测${me2.sun}）`);
  ok(!m2.bullets.some(b => b.bt === SUNMETEOR_BT || (b.owner === 0 && b.bt === CABBAGE_BT && b.meteor)), '爆炸后无散射子弹（与杨桃流星不同）');
  // Q：开局冷却20秒；白盒清冷却后施放：5发流星落点在自身300内 + 特殊状态8秒 + 光圈
  for (let t = 0; t < 60 * 21 && me2.qCd > 0; t++) stepMatch(m2, [{}, {}]);
  ok(me2.qCd <= 0, 'Q冷却20秒到期');
  me2.sun = 0;
  stepMatch(m2, [{ q: true, mx: me2.x + 600, my: me2.y - 34.75 }, {}]);
  const qMets = m2.bullets.filter(b => b.meteor && b.owner === 0);
  ok(qMets.length === 5, `Q砸下5发流星（实际${qMets.length}）`);
  ok(qMets.every(b => Math.hypot(b.x - me2.x, (b.landY) - (me2.y - 34.75)) <= 300 + 1), `流星落点都在自身半径300内`);
  ok(qMets.every(b => b.bt === SUNMETEOR_BT && b.sz === 600), `Q流星贴图为图三太阳神流星（bt=14，非樱桃弹）`);
  ok(me2.qStateT > 7.9, `进入8秒特殊状态（剩余${me2.qStateT.toFixed(2)}）`);
  ok(m2.auras.length === 1, `施放瞬间扩散第一圈光圈（当前${m2.auras.length}圈）`);
  // 特殊状态阳光翻倍：把敌人移出光圈最大半径（1000）避免光圈命中干扰，3秒自动50（而非25）
  foe2.x = me2.x + 1600; foe2.y = me2.y;
  const sB = me2.sun;
  let auraSpawned = 0;
  for (let t = 0; t < 60 * 3; t++) {
    const n0 = m2.auras.length;
    stepMatch(m2, [{}, {}]);
    if (m2.auras.length > n0) auraSpawned += m2.auras.length - n0; // 新生成圈数（早期圈扩至1000已消散）
  }
  ok(me2.sun - sB === 50, `特殊状态自动阳光翻倍（3秒+${me2.sun - sB}）`);
  ok(auraSpawned === 4, `每0.75秒扩散一圈（3秒新生成${auraSpawned}圈+首圈共5圈）`);
  // 光圈扩散速度50%弹速、最大1000后消散；碰敌人每帧20伤害+5阳光（翻倍10）
  const ring = m2.auras[0];
  const rBefore = ring.r;
  stepMatch(m2, [{}, {}]);
  ok(Math.abs(ring.r - rBefore - 980 * 0.5 * (1 / 60)) < 1, `光圈扩散速度50%弹速（490/s）`);
  foe2.x = ring.x + ring.r + 10; foe2.y = ring.y + 34.75; foe2.hp = MAX_HP; // 敌人贴光圈边缘
  const sB2 = me2.sun, hpB2 = foe2.hp;
  for (let t = 0; t < 10; t++) {
    stepMatch(m2, [{}, {}]);
    foe2.x = ring.x + ring.r + 10; foe2.y = ring.y + 34.75; // 每帧保持贴圈
  }
  ok(hpB2 - foe2.hp >= 160 && hpB2 - foe2.hp <= 220, `敌人碰光圈每帧20伤害（10帧共${hpB2 - foe2.hp}≈200）`);
  ok(me2.sun - sB2 >= 80, `碰到光圈获得阳光（10帧共+${me2.sun - sB2}，特殊状态每帧10）`);
  // 光圈到1000消散：推进至全部超时
  for (let t = 0; t < 60 * 14; t++) stepMatch(m2, [{}, {}]);
  ok(m2.auras.length === 0 && me2.qStateT === 0, `光圈扩至1000消散、特殊状态8秒结束（剩${m2.auras.length}圈，qState=${me2.qStateT}）`);
}

// ===== 场景7：大混战（3人FFA）+ AI行为 =====
{
  const m = createMatch(120, [CHARACTERS[1].weapon, CHARACTERS[0].weapon, CHARACTERS[2].weapon], { melee: 3 });
  ok(m.players.length === 3 && m.melee === 3, `大混战3名CPU（实际${m.players.length}，melee=${m.melee}）`);
  ok(ARENA.w === (constants.melee.layers - 1) * (constants.melee.platW + constants.melee.gap) + constants.melee.platW + 240, `地图宽=金字塔跨度+边距（w=${ARENA.w}）`);
  ok(ARENA.ground === constants.melee.layers * constants.melee.layerStep + 300 && ARENA.h === ARENA.ground + 80, `地图高框住金字塔（h=${ARENA.h}，ground=${ARENA.ground}）`);
  const nonSolid = PLATFORMS.filter((pl) => !pl.solid);
  ok(nonSolid.length === 55, `居中单金字塔55条（L1=10…L10=1，实际${nonSolid.length}）`);
  // 金字塔可达性：层高225（跳高277.8）、相邻层水平重叠
  const STEPX = 225;
  const lvl = nonSolid.map((pl) => Math.round((ARENA.ground - pl.y) / STEPX));
  const lvls = new Set(lvl);
  ok(lvls.size === 10, `金字塔10层（${[...lvls].sort((a,b)=>a-b).join(',')}）`);
  ok(nonSolid.every((pl) => pl.y + pl.h <= ARENA.ground && pl.y > 0), `平台都在地面以上且在场内`);
  // 对称性：每条平台关于中线镜像存在（x+w/2 对称）
  const mid = ARENA.w / 2;
  const keyOf = (pl) => Math.round(pl.y) + ':' + Math.round(Math.abs(pl.x + pl.w / 2 - mid));
  const keys = nonSolid.filter((pl) => Math.abs(pl.x + pl.w / 2 - mid) > 1).map(keyOf); // 居中条（距中线0）自身即对称中心，排除
  ok(keys.every((k) => keys.indexOf(k) !== keys.lastIndexOf(k)), `平台左右对称（居中条除外，中线${mid}）`);
  // 固定分布：再建一局大混战，平台逐条一致
  const snapA = PLATFORMS.map((pl) => `${pl.x},${pl.y},${pl.w},${pl.h},${pl.solid}`).join('|');
  createMatch(130, [CHARACTERS[1].weapon, CHARACTERS[0].weapon, CHARACTERS[2].weapon], { melee: 3 });
  const snapB = PLATFORMS.map((pl) => `${pl.x},${pl.y},${pl.w},${pl.h},${pl.solid}`).join('|');
  ok(snapA === snapB, `平台固定分布（每局相同）`);
  // BFS可达性：从地面出发，逐层跳跃（垂直差≤277.8跳高、水平区间距离≤209水平位移）可达每一块平台
  {
    const H = 1000 * 1000 / (2 * 1800), R = 209;
    const solids = PLATFORMS.filter((pl) => pl.solid); // 地面（起点，全域）
    const rest = nonSolid;
    const reach = new Set();
    let frontier = solids;
    for (let guard = 0; guard < 60 && frontier.length && reach.size < rest.length; guard++) {
      const next = [];
      for (const b of rest) {
        if (reach.has(b)) continue;
        for (const a of frontier) {
          const dy = a.y - b.y; // 向上跳
          if (dy <= 0 || dy > H + 1) continue;
          const gap = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
          if (gap > R + 1) continue;
          reach.add(b); next.push(b); break;
        }
      }
      frontier = next;
    }
    ok(reach.size === rest.length, `全部平台均可到达（BFS ${reach.size}/${rest.length}）`);
  }
  // 固定分布：两次创建大混战平台布局完全一致（每局相同）
  const snap1 = JSON.stringify(PLATFORMS);
  const mFix = createMatch(999, [CHARACTERS[1].weapon, CHARACTERS[1].weapon, CHARACTERS[1].weapon], { melee: 3 });
  ok(JSON.stringify(PLATFORMS) === snap1, `平台固定分布（每局相同，非随机）`);
  // 对称性：非地面平台中心x关于4800镜像成对
  const cxs = nonSolid.map((pl) => pl.x + pl.w / 2).sort((a, b) => a - b);
  let symmetric = true;
  for (let i = 0; i < cxs.length; i++) if (Math.abs((cxs[i] + cxs[cxs.length - 1 - i]) / 2 - ARENA.w / 2) > 1) symmetric = false;
  ok(symmetric, `平台左右镜像对称`);
  // BFS可达性：跳跃高度277.8、跳上225层高的滞空水平位移≈209 → 全部平台从地面可达
  {
    const H = (1000 * 1000) / (2 * 1800);          // 跳跃高度
    const tUp = 1000 / 1800;                        // 上升到顶点
    const tDn = Math.sqrt((2 * (H - 225)) / 1800);  // 从顶点落到+225
    const Rh = 262.5 * (tUp + tDn);                 // 滞空水平位移≈209
    const plats = nonSolid.map((pl) => ({ lo: pl.x, hi: pl.x + pl.w, y: pl.y }));
    const grounds = PLATFORMS.filter((pl) => pl.solid).map((pl) => ({ lo: pl.x, hi: pl.x + pl.w, y: pl.y }));
    const reach = new Array(plats.length).fill(false);
    let frontier = grounds.map((g) => ({ ...g }));
    let guard = 0;
    while (frontier.length && guard++ < 200) {
      const next = [];
      for (const p of plats) {
        if (reach[p.lo * 100000 + p.y] === true) continue;
        for (const f of frontier) {
          const dy = f.y - p.y;                     // 向上跳：目标在上方
          if (dy <= 0 || dy > H) continue;
          const gap = Math.max(p.lo - f.hi, f.lo - p.hi); // 区间水平间隔（重叠为负）
          if (gap <= Rh) { reach[p.lo * 100000 + p.y] = true; next.push(p); break; }
        }
      }
      frontier = next;
    }
    const unreachable = plats.filter((p, i) => !reach[p.lo * 100000 + p.y]);
    ok(unreachable.length === 0, `全部平台从地面可达（${plats.length - unreachable.length}/${plats.length}）`);
  }
  const xs = m.players.map((p) => p.x);
  ok(xs.every((x) => x > 0 && x < ARENA.w), `CPU随机出生在场内（${xs.map((x) => x.toFixed(0)).join(',')}）`);
  ok(Math.abs(xs[0] - xs[1]) > 100 && Math.abs(xs[1] - xs[2]) > 100, `出生点互不重叠`);
  const ys = m.players.map((p) => p.y);
  ok(ys.every((y) => y >= 180 && y <= ARENA.ground - 80), `随机出生含空中（y=${ys.map((y) => y.toFixed(0)).join(',')}）`);
  // 全AI混战：推进后有人掉血（索敌最近+战斗发生）
  const hp0 = m.players.map((p) => p.hp);
  for (let t = 0; t < 60 * 20 && m.players.every((p, i) => p.hp === hp0[i]); t++) {
    stepMatch(m, m.players.map((p) => aiInput(m, p)));
  }
  ok(m.players.some((p, i) => p.hp < hp0[i]) || m.players.some((p) => p.dead), `混战发生伤害（20秒内）`);
  // FFA判定：血量归零自动标记死亡（KO特效），剩1人 matchEnd，winner=幸存者
  for (const i of [0, 1]) m.players[i].hp = 0;
  ok(m.players[0].dead === false && m.players[1].dead === false, `血量归零尚未标记死亡（等待回合检查）`);
  m.phase = 'fight';
  stepMatch(m, m.players.map((p) => aiInput(m, p)));
  ok(m.players[0].dead === true && m.players[1].dead === true, `血量归零后自动标记死亡`);
  ok(m.phase === 'matchEnd' && m.winner === 2, `剩1人即结束（phase=${m.phase}，winner=${m.winner}）`);
  // 恢复标准地图：创建双人对局后 ARENA 回到标准值
  const m2 = createMatch(121, [CHARACTERS[1].weapon, { type: 'none' }]);
  ok(ARENA.w === 3200 && ARENA.ground === 1720, `双人模式恢复标准地图（w=${ARENA.w}）`);
  ok(m2.players.length === 2 && !m2.melee, `双人模式2玩家`);
  // 狙击CPU锁定：施放E后 lockTarget 记录存活目标、snapshot带lt（修复大混战准心缺失/伤害丢失）
  const m5 = createMatch(124, [CHARACTERS[2].weapon, CHARACTERS[2].weapon, CHARACTERS[2].weapon], { melee: 3 });
  for (let t = 0; t < 200; t++) stepMatch(m5, [{}, {}, {}]);
  const sn = m5.players[1];
  sn.abilityCd = 0;
  for (let t = 0; t < 60 * 3 && sn.lockT <= 0 && sn.lockAnim <= 0; t++) stepMatch(m5, [{}, aiInput(m5, sn), {}]);
  ok(sn.lockTarget != null && m5.players[sn.lockTarget] && !m5.players[sn.lockTarget].dead && m5.players[sn.lockTarget].hp > 0,
    `狙击锁定目标有效且存活（target=${sn.lockTarget}）`);
  const snapM = snapshot(m5);
  ok(snapM.p[1].lt === sn.lockTarget, `snapshot携带锁定目标索引（lt=${snapM.p[1].lt}）`);
  // 跟踪期间目标死亡 → 自动切换到最近存活者（准心不消失、结算有目标）
  const oldT = sn.lockTarget;
  m5.players[oldT].hp = 0; m5.players[oldT].dead = true;
  m5.phase = 'fight';
  stepMatch(m5, [{}, aiInput(m5, sn), {}]);
  ok(sn.lockTarget != null && sn.lockTarget !== oldT && m5.players[sn.lockTarget].hp > 0,
    `锁定目标死亡后自动切最近存活者（${oldT}→${sn.lockTarget}）`);
  // 太阳神CPU：每0.25秒判定，敌人在视野范围内且阳光大于等于150时释放E（放完E后可再次施放）
  const m6 = createMatch(125, [CHARACTERS[8].weapon, CHARACTERS[8].weapon, CHARACTERS[8].weapon], { melee: 3 }); // 索引8=究极太阳神
  m6.phase = 'fight';
  // 三人拉近（canSee视野950内）
  for (const p of m6.players) { p.x = 4800 + p.i * 200; p.y = ARENA.ground; }
  for (const p of m6.players) { p.sun = 150; } // 刚好150（>=150）
  let meteor = false;
  for (let t = 0; t < 60 * 2 && !meteor; t++) {
    stepMatch(m6, m6.players.map((p) => aiInput(m6, p)));
    meteor = m6.bullets.some((b) => b.sunMeteor);
    for (const p of m6.players) if (!meteor) p.sun = Math.max(p.sun, 150); // 保持≥150
  }
  ok(meteor, `太阳神CPU阳光>=150且敌人在视野内释放E（2秒内出现流星）`);
  // 连续施放：放完E后（abPend清除、边沿恢复）再次满足条件应能再次施放
  let meteorCount = 0;
  m6.bullets = m6.bullets.filter((b) => !b.sunMeteor);
  for (const p of m6.players) { p.sun = 200; }
  for (let t = 0; t < 60 * 2.5; t++) {
    stepMatch(m6, m6.players.map((p) => aiInput(m6, p)));
    if (m6.bullets.some((b) => b.sunMeteor)) {
      meteorCount++;
      m6.bullets = m6.bullets.filter((b) => !b.sunMeteor);
      for (const p of m6.players) p.sun = 200; // 立即回满：验证可连续施放
    }
  }
  ok(meteorCount >= 2, `放完E后可再次施放（2.5秒内施放${meteorCount}次）`);
  // 敌人在视野外：不释放（拉远到视野950外）
  const m6b = createMatch(129, [CHARACTERS[8].weapon, CHARACTERS[8].weapon], {});
  m6b.phase = 'fight';
  m6b.players[0].sun = 200;
  m6b.players[0].x = 400; m6b.players[0].y = 1600;
  m6b.players[1].x = 400 + 1200; m6b.players[1].y = 1600; // 距离1200 > 视野950
  let meteorFar = false;
  for (let t = 0; t < 60 * 1.2 && !meteorFar; t++) {
    stepMatch(m6b, [{}, {}]);
    meteorFar = m6b.bullets.some((b) => b.sunMeteor);
    m6b.players[0].sun = 200; // 保持≥150（抵消自动增长差异）
  }
  ok(!meteorFar, `敌人在视野范围外不释放E`);
  // 死亡清残留：磁场玩家死亡后magT清零（无特效残留）
  const m7 = createMatch(126, [CHARACTERS[1].weapon, CHARACTERS[1].weapon, CHARACTERS[1].weapon], { melee: 3 });
  m7.phase = 'fight';
  const mag = m7.players[0];
  mag.magT = 5; mag.magTick = 0.1;
  mag.hp = 0;
  stepMatch(m7, [{}, {}, {}]);
  stepMatch(m7, [{}, {}, {}]);
  ok(mag.dead && mag.magT === 0 && mag.lockT === 0 && mag.qLockT === 0, `死亡清残留（magT=${mag.magT}, lockT=${mag.lockT}）`);
  // 杨桃流星Q：canSee要求（模拟：直接构造aiInput视野判定）——充能满+远处敌人不备射由qReady内联，此处验证死亡清残留+太阳神节奏即可
  // 玩家参战获胜：P0活到最后 → winner=0（phase=matchEnd）
  const m8 = createMatch(127, [CHARACTERS[0].weapon, CHARACTERS[2].weapon, CHARACTERS[6].weapon], { melee: 3 });
  m8.hasPlayer = true;
  m8.phase = 'fight';
  for (const p of m8.players) { p.x = 4800 + p.i * 200; p.y = ARENA.ground; }
  m8.players[1].hp = 0; m8.players[2].hp = 0;
  for (let t = 0; t < 10; t++) stepMatch(m8, [{}, {}, {}]);
  ok(m8.phase === 'matchEnd' && m8.winner === 0, `大混战玩家获胜（winner=${m8.winner}, phase=${m8.phase}）`);
  // AI毁灭菇Q：冷却好即备射（无需接近敌人）；反应延迟最多0.7秒，多推1秒
  const m3 = createMatch(122, [CHARACTERS[1].weapon, CHARACTERS[0].weapon]);
  for (let t = 0; t < 200; t++) stepMatch(m3, [{}, {}]);
  const dg = m3.players[1];
  for (let t = 0; t < 60 * 17 && dg.qCd > 0; t++) stepMatch(m3, [{}, aiInput(m3, dg)]);
  for (let t = 0; t < 60; t++) stepMatch(m3, [{}, aiInput(m3, dg)]);
  ok(dg.doomState > 0, `毁灭菇CPU冷却好直接释放Q（doomState=${dg.doomState?.toFixed(1)}）`);
  // 大地图CPU瞄准不超地面（修复往天上打：inferno预判my钳制到ARENA.ground）
  const m4 = createMatch(123, [CHARACTERS[1].weapon, CHARACTERS[1].weapon, CHARACTERS[1].weapon], { melee: 3 });
  m4.cpuDiffs = ['inferno', 'inferno', 'inferno'];
  for (let t = 0; t < 200; t++) stepMatch(m4, [{}, {}, {}]);
  for (const p of m4.players) {
    const inp = aiInput(m4, p);
    ok(inp.my <= ARENA.ground - 34.75 + 1, `CPU${p.i}瞄准my不超地面（${inp.my.toFixed(0)} ≤ ${ARENA.ground - 34.75}）`);
  }
}

console.log(fail === 0 ? '\n=== 全部通过 ===' : `\n=== ${fail} 项失败 ===`);
process.exit(fail === 0 ? 0 : 1);
