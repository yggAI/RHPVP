// 木桩模式验证：无限血/不移动免击退/30秒统计（平均、最大、最后）/回合永不结束 + 云杉弹寿命5秒 + 杨桃流星/散射统计
import { createMatch, stepMatch, DT, MAX_HP } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + msg); if (!cond) fail++; };

// ===== 场景A：云杉 vs 木桩 =====
const m = createMatch(3141, [CHARACTERS[3].weapon, { type: 'none' }], { dummy: true });
const [me, dummy] = m.players;
ok(dummy.dummy === true && m.dummyMode === true, '木桩标志就位');
ok(me.abilityCd === 0 && me.qCd === 0, `开局技能无冷却（E=${me.abilityCd}, Q=${me.qCd}）`);
for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
ok(m.phase === 'fight', '进入战斗阶段');

// 玩家闪避正常消耗体力（实战木桩模式玩家正常体力）
me.stam = 40;
const xBefore = me.x;
stepMatch(m, [{ dodge: true, mx: me.x + 100, my: me.y - 31.5 }, {}]);
stepMatch(m, [{}, {}]);
ok(me.stam > 10 && me.stam < 17, `玩家闪避正常消耗体力（stam=${me.stam.toFixed(1)}，40-25+回体）`);
ok(Math.abs(me.x - xBefore) > 10, `闪避位移正常（位移${Math.abs(me.x - xBefore).toFixed(0)}px）`);

// 弹寿命5秒
stepMatch(m, [{ shoot: true, mx: dummy.x, my: dummy.y - 31.5 }, {}]);
const spr = m.bullets.find(b => b.bt === 6);
ok(spr && Math.abs(spr.life - 5) < 0.1, `云杉普攻弹存在5秒（life=${spr && spr.life.toFixed(2)}）`);

// 贴身持续输出20秒：木桩血量保持满、位置不动、回合不结束
dummy.x = me.x + 420;
const x0 = dummy.x;
for (let t = 0; t < 60 * 20; t++) {
  stepMatch(m, [{ shoot: true, mx: dummy.x, my: dummy.y - 31.5 }, {}]);
}
ok(dummy.hp === MAX_HP, `木桩无限血（20秒输出后hp=${dummy.hp}/${MAX_HP}）`);
ok(Math.abs(dummy.x - x0) < 0.01, `木桩不移动免击退（位移${Math.abs(dummy.x - x0).toFixed(3)}px）`);
ok(m.phase === 'fight', `回合永不结束（phase=${m.phase}）`);
ok(m.dummyHits.length > 300, `伤害记录大量累积（${m.dummyHits.length}条）`);

// 统计：窗口内平均DPS、最大=4（云杉tick每帧4）、最后=4
{
  const now = m.time;
  const hits = m.dummyHits.filter(h => h.t >= now - 30);
  const total = hits.reduce((s, h) => s + h.dmg, 0);
  const dps = total / Math.max(1, now);
  const mx = hits.reduce((a, h) => Math.max(a, h.dmg), 0);
  const last = hits.length ? hits[hits.length - 1].dmg : 0;
  ok(mx === 4, `窗口最大伤害=4（云杉tick每帧4，实测${mx}）`);
  ok(last === 4, `最后一次伤害=4（实测${last}）`);
  ok(dps > 200 && dps < 1200, `平均DPS合理（${dps.toFixed(1)}/s，持续tick输出）`);
}

// 30秒滚动窗口：静置35秒后窗口清空
for (let t = 0; t < 60 * 35; t++) stepMatch(m, [{}, {}]);
{
  const now = m.time;
  const hits = m.dummyHits.filter(h => h.t >= now - 30);
  ok(hits.length === 0, `35秒无输出后30秒窗口内无记录（${hits.length}条）`);
}

// ===== 场景B：杨桃 vs 木桩（流星爆破1800 + 追踪散射75入统计） =====
const m2 = createMatch(3142, [CHARACTERS[4].weapon, { type: 'none' }], { dummy: true });
const [me2, dummy2] = m2.players;
for (let t = 0; t < 200; t++) stepMatch(m2, [{}, {}]);
dummy2.x = me2.x + 380;
me2.qCd = 0;
stepMatch(m2, [{ q: true, mx: dummy2.x, my: dummy2.y }, {}]);
ok(m2.bullets.some(b => b.meteor), '杨桃流星发射');
let landed = false;
for (let t = 0; t < 60 * 1.5 && !landed; t++) {
  stepMatch(m2, [{}, {}]);
  if (!m2.bullets.some(b => b.meteor)) landed = true;
}
ok(landed, '流星落地');
for (let t = 0; t < 45; t++) stepMatch(m2, [{}, {}]); // 让散射弹跑起来（追踪+命中）
ok(dummy2.hp === MAX_HP, `流星爆破后木桩血量仍满（${dummy2.hp}）`);
{
  const now = m2.time;
  const hits = m2.dummyHits.filter(h => h.t >= now - 30);
  const mx = hits.reduce((a, h) => Math.max(a, h.dmg), 0);
  const last = hits.length ? hits[hits.length - 1].dmg : 0;
  ok(mx === 1800, `流星爆破1800为窗口最大伤害（实测${mx}）`);
  ok(hits.some(h => h.dmg === 75), `追踪散射弹75伤害计入统计`);
  const dps = hits.reduce((s, h) => s + h.dmg, 0) / Math.max(1, now);
  ok(dps > 50, `平均伤害统计有效（${dps.toFixed(1)}/s）`);
}

// ===== 对照：普通模式伤害照常、可击杀 =====
const m3 = createMatch(3143, [CHARACTERS[3].weapon, CHARACTERS[0].weapon]);
for (let t = 0; t < 200; t++) stepMatch(m3, [{}, {}]);
m3.players[1].hp = 100;
stepMatch(m3, [{ shoot: true, mx: m3.players[1].x, my: m3.players[1].y - 31.5 }, {}]);
for (let t = 0; t < 60 * 4; t++) stepMatch(m3, [{ shoot: true, mx: m3.players[1].x, my: m3.players[1].y - 31.5 }, {}]);
ok(m3.phase !== 'fight' || m3.players[1].hp < 100, '对照：普通模式伤害照常生效');
// 对照：普通模式闪避照常消耗体力
{
  const p3 = m3.phase === 'fight' ? m3.players[0] : null;
  if (p3) {
    p3.stam = 100;
    stepMatch(m3, [{ dodge: true }, {}]);
    ok(p3.stam < 100, `对照：普通模式闪避消耗体力（stam=${p3.stam}）`);
  } else ok(true, '对照：普通模式闪避消耗体力（回合已结束跳过）');
}

console.log(fail === 0 ? '\n=== 全部通过 ===' : `\n=== ${fail} 项失败 ===`);
process.exit(fail === 0 ? 0 : 1);
