// 回归：CPU冻结期间不备射，解冻后普攻/E/Q全部恢复
import { createMatch, stepMatch, DT } from '../src/game/sim.ts';
import { aiInput } from '../src/game/sim.ts';

// 固定 Math.random：AI 行为随机确定性化（createMatch 的 seed 只覆盖仿真内随机，AI 的随机走全局 Math.random）
let _rs = 20241221;
Math.random = () => { _rs = (_rs * 1664525 + 1013904223) >>> 0; return _rs / 4294967296; };
import { CHARACTERS } from '../src/game/chars.ts';

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + msg); if (!cond) fail++; };

// CPU(玩家1) = 毁灭菇机枪射手（burst型普攻+E毁灭菇弹+Q自爆，全部依赖触发边沿，冻结前最容易卡死）
const m = createMatch(2024, [CHARACTERS[2].weapon, CHARACTERS[0].weapon]);
const [me, cpu] = m.players;
for (let t = 0; t < 200; t++) stepMatch(m, [{}, aiInput(m, cpu)]);
ok(m.phase === 'fight', '进入战斗阶段');

// CPU贴近（自爆Q要求<380px），并把E/Q冷却清到临零：复现原BUG条件（就绪状态下被冻结）
cpu.x = me.x + 300;
cpu.abilityCd = 0.05;
cpu.qCd = 0.05;
const cd0 = cpu.abilityCd, qcd0 = cpu.qCd;

// 冻结CPU 1.5秒（冻结发生在CPU反应延迟结束前，模拟实战中被云杉冻结）
cpu.fz = 520;
cpu.fzT = 1.5;
let foeBulletsDuring = 0;
let eCastDuring = false, qCastDuring = false;
for (let t = 0; t < 90 && cpu.fzT > 0; t++) { // 1.5秒冻结窗口
  stepMatch(m, [{}, aiInput(m, cpu)]);
  foeBulletsDuring = Math.max(foeBulletsDuring, m.bullets.filter(b => b.owner === 1).length);
  if (cpu.abilityCd > cd0 + 0.01) eCastDuring = true;   // E施放会重置为7.5
  if (cpu.qCd > qcd0 + 0.01) qCastDuring = true;        // Q施放会重置为15
}
ok(!eCastDuring, '冻结期间CPU未施放E');
ok(!qCastDuring, '冻结期间CPU未施放Q');

// 解冻后：CPU应在反应延迟内恢复普攻/E/Q施放（冷却跳变检测：E先施放→7.5；Q先施放→进入特殊状态后E冷却变2秒制，两者都视为施放）
let shot = false, eCast = false, qCast = false;
let prevE = cpu.abilityCd, prevQ = cpu.qCd;
for (let t = 0; t < 60 * 4 && !(shot && eCast && qCast); t++) {
  cpu.x = Math.min(cpu.x, me.x + 340); // 保持自爆半径内
  stepMatch(m, [{}, aiInput(m, cpu)]);
  if (m.bullets.some(b => b.owner === 1)) shot = true;
  if (cpu.abilityCd > prevE + 0.3) eCast = true; // E冷却跳升=施放
  if (cpu.qCd > prevQ + 0.3) qCast = true;       // Q冷却跳升=施放
  prevE = cpu.abilityCd; prevQ = cpu.qCd;
}
ok(shot, `解冻后CPU恢复普攻（burst连发出膛）`);
ok(eCast, `解冻后CPU恢复施放E（abilityCd重置）`);
ok(qCast, `解冻后CPU恢复施放Q（qCd重置）`);

// 对照组：未冻结的CPU一切正常（保证修复没有破坏正常施放节奏）
const m2 = createMatch(2025, [CHARACTERS[2].weapon, CHARACTERS[0].weapon]);
const cpu2 = m2.players[1];
cpu2.x = m2.players[0].x + 300;
for (let t = 0; t < 200; t++) stepMatch(m2, [{}, aiInput(m2, cpu2)]);
let eCast2 = false;
for (let t = 0; t < 60 * 6 && !eCast2; t++) {
  stepMatch(m2, [{}, aiInput(m2, cpu2)]);
  if (cpu2.abilityCd > 4.9) eCast2 = true;
}
ok(eCast2, '对照组：正常CPU照常施放E');

console.log(fail === 0 ? '\n=== 全部通过 ===' : `\n=== ${fail} 项失败 ===`);
process.exit(fail === 0 ? 0 : 1);
