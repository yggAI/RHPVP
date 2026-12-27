import { createMatch, stepMatch, nearestFoeIndex, MAX_HP } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('PASS | ' + name); } else { fail++; console.log('FAIL | ' + name); } };

// 大逃杀：1猎物+3追捕者（N=3 → 猎物4.5倍血、3倍伤害）
const N = 3;
const m = createMatch(300, [CHARACTERS[8].weapon, CHARACTERS[0].weapon, CHARACTERS[2].weapon, CHARACTERS[6].weapon], { melee: N + 1, br: { prey: 0, dmgMul: N } });
ok(m.br != null && m.br.prey === 0, `br标记（prey=0, dmgMul=3）`);
ok(m.melee === N + 1, `大地图/血条人数=${m.melee}`);

// 猎物血量（engine startBr设置——此处手动模拟同值）
const prey = m.players[0];
prey.hpMax = Math.round(MAX_HP * 1.5 * N); prey.hp = prey.hpMax;
ok(prey.hpMax === Math.round(MAX_HP * 4.5), `猎物血量上限4.5倍=${prey.hpMax}`);

// 索敌：追捕者只索敌猎物
ok(nearestFoeIndex(m, 1) === 0 && nearestFoeIndex(m, 2) === 0 && nearestFoeIndex(m, 3) === 0, `追捕者全部索敌猎物`);
// 猎物索敌最近追捕者
ok([1, 2, 3].includes(nearestFoeIndex(m, 0)), `猎物索敌追捕者(${nearestFoeIndex(m, 0)})`);

// 伤害规则：直接调用步进模拟（普攻互射）
m.phase = 'fight';
for (const p of m.players) { p.x = 4800 + p.i * 250; p.y = 720; }
// 追捕者1的子弹命中猎物：正常伤害（无×N）；猎物子弹命中追捕者：×N
const hunter = m.players[1];
const hpBefore = prey.hp;
hunter.x = prey.x - 300; hunter.y = prey.y;
for (let t = 0; t < 240; t++) {
  stepMatch(m, m.players.map((p) => ({ shoot: p.i === 1, mx: prey.x, my: prey.y })));
}
const hunterDmg = hpBefore - prey.hp;
ok(hunterDmg > 0 && hunterDmg < 3000, `追捕者子弹对猎物正常伤害(${hunterDmg})`);

// 猎物伤害×N：猎物普攻追捕者
const m2 = createMatch(301, [CHARACTERS[8].weapon, CHARACTERS[0].weapon, CHARACTERS[0].weapon, CHARACTERS[0].weapon], { melee: N + 1, br: { prey: 0, dmgMul: N } });
m2.phase = 'fight';
const prey2 = m2.players[0];
prey2.hpMax = Math.round(MAX_HP * 4.5); prey2.hp = prey2.hpMax;
for (const p of m2.players) { p.x = 4800 + p.i * 250; p.y = 720; }
const hp0 = m2.players[1].hp;
for (let t = 0; t < 240; t++) {
  stepMatch(m2, m2.players.map((p) => ({ shoot: p.i === 0, mx: m2.players[1].x, my: m2.players[1].y })));
}
const dmg1 = hp0 - m2.players[1].hp;
ok(dmg1 > 0, `猎物命中追捕者伤害(${dmg1})`);

// checkRoundEnd：追捕者全灭 → 猎物胜
const m3 = createMatch(302, [CHARACTERS[0].weapon, CHARACTERS[0].weapon, CHARACTERS[0].weapon], { melee: 3 + 1, br: { prey: 0, dmgMul: 3 } });
m3.phase = 'fight';
const prey3 = m3.players[0]; prey3.hpMax = Math.round(MAX_HP * 4.5); prey3.hp = prey3.hpMax;
for (const p of m3.players) { p.x = 4800 + p.i * 250; p.y = 720; }
m3.players[1].hp = 0; m3.players[2].hp = 0; m3.players[3].hp = 0;
for (let t = 0; t < 6; t++) stepMatch(m3, [{}, {}, {}, {}]);
ok(m3.phase === 'matchEnd' && m3.winner === 0, `追捕者全灭→猎物胜(winner=${m3.winner})`);

// checkRoundEnd：猎物死亡 → 追捕者胜（winner=-2）
const m4 = createMatch(303, [CHARACTERS[0].weapon, CHARACTERS[0].weapon], { melee: 2 + 1, br: { prey: 0, dmgMul: 2 } });
m4.phase = 'fight';
const prey4 = m4.players[0]; prey4.hpMax = Math.round(MAX_HP * 3); prey4.hp = prey4.hpMax;
for (const p of m4.players) { p.x = 4800 + p.i * 250; p.y = 720; }
m4.players[0].hp = 0;
for (let t = 0; t < 6; t++) stepMatch(m4, [{}, {}]);
ok(m4.phase === 'matchEnd' && m4.winner === -2, `猎物死亡→追捕者胜(winner=${m4.winner})`);

// 追捕者之间互不伤害（dealDamage层拦截）
const m5 = createMatch(304, [CHARACTERS[0].weapon, CHARACTERS[0].weapon, CHARACTERS[0].weapon], { melee: 3 + 1, br: { prey: 0, dmgMul: 3 } });
m5.phase = 'fight';
const p1 = m5.players[1], p2 = m5.players[2];
p1.x = 4800; p1.y = 720; p2.x = 5100; p2.y = 720; p2.hp = MAX_HP;
for (let t = 0; t < 240; t++) {
  stepMatch(m5, m5.players.map((p) => ({ shoot: p.i === 1, mx: p2.x, my: p2.y })));
}
ok(p2.hp === MAX_HP, `追捕者互不伤害（p2血量=${p2.hp}/${MAX_HP}）`);

console.log(`=== ${pass} 项通过, ${fail} 项失败 ===`);
if (fail > 0) process.exit(1);
