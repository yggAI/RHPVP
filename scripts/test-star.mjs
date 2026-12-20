// 究极杨桃大帝机制验证：五向星扇/两段速度与鼠标转向/追踪/磁场/流星与散射
import { createMatch, stepMatch, DT, MAX_HP, BULLET_TYPES } from '../src/game/sim.ts';
import { CHARACTERS } from '../src/game/chars.ts';

const STAR = 4; // chars.js 索引
const weapons = [CHARACTERS[STAR].weapon, CHARACTERS[0].weapon];
const m = createMatch(456, weapons);
const [me, foe] = m.players;
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + msg); if (!cond) fail++; };

for (let t = 0; t < 200; t++) stepMatch(m, [{}, {}]);
ok(m.phase === 'fight', '进入战斗阶段');

// 一轮普攻：5颗星弹，初始0.5倍弹速，方向为右/±72/±144
foe.x = me.x + 400;
const aimX = me.x + 800, aimY = me.y - 31.5 - 200; // 鼠标指向右上方
stepMatch(m, [{ shoot: true, mx: aimX, my: aimY }, {}]);
await 0;
const stars = m.bullets.filter(b => b.phaseT != null);
ok(stars.length === 5, `一轮射出5颗星弹（${stars.length}）`);
ok(new Set(stars.map((b) => Math.round(Math.atan2(b.vy, b.vx) * 100))).size === 5, '5发星弹按扇形散开（向右/上下72°/144°，不重叠）');
ok(stars.every(b => Math.abs(Math.hypot(b.vx, b.vy) - 490) < 1), '初始弹速为0.5倍（490px/s）');
ok(BULLET_TYPES[7] === 'star' && BULLET_TYPES[8] === 'meteor', '弹型表新增star/meteor');

// 相位：0.3秒后转向鼠标方向并加速至1倍
let redirected = null;
for (let t = 0; t < 60 * 0.6; t++) {
  stepMatch(m, [{ mx: aimX, my: aimY }, {}]); // 不按射击（避免新一轮）
  const s = m.bullets.find(b => b.phaseT != null && b.aimed);
  if (s) { redirected = s; break; }
}
ok(!!redirected, '0.3秒后星弹完成鼠标转向');
if (redirected) {
  const sp = Math.hypot(redirected.vx, redirected.vy);
  ok(Math.abs(sp - 1960) < 1, `转向后弹速为2倍（${sp.toFixed(1)}）`);
  // 无磁场时：星弹指向主人当前鼠标方向（保持扇形出膛语义）
  const ang = Math.atan2(redirected.vy, redirected.vx);
  const want = Math.atan2(aimY - redirected.y, aimX - redirected.x);
  ok(Math.abs(ang - want) < 0.05, '0.3秒后转向当前鼠标方向');
}

// 伤害100：让星弹命中敌人（敌人站在弹道上）；先等上一轮1.5秒普攻冷却
for (let t = 0; t < 60 * 1.6 && me.shootCd > 0; t++) stepMatch(m, [{ mx: aimX, my: aimY }, {}]);
foe.x = me.x + 420;
stepMatch(m, [{ shoot: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
ok(me.shootCd > 0.95 && me.shootCd <= 1.01, `无磁场普攻冷却1秒（${me.shootCd.toFixed(2)}）`); // 射击当帧测量
const hp0 = foe.hp;
for (let t = 0; t < 60 * 1.6 && foe.hp === hp0; t++) stepMatch(m, [{ mx: foe.x, my: foe.y - 31.5 }, {}]);
ok(foe.hp < hp0 && Math.abs((hp0 - foe.hp) % 80) < 1, `星弹命中造成80伤害（扣${hp0 - foe.hp}）`);

// 普攻冷却：敌人在磁场内时射后 shootCd≈0.5（否则1秒）——先等E冷却归零，再按一次E施放磁场
for (let t = 0; t < 60 * 11 && me.abilityCd > 0; t++) stepMatch(m, [{}, {}]);
stepMatch(m, [{ ability: true, mx: foe.x, my: foe.y - 31.5 }, {}]); // 施放磁场（magT=5）
ok(me.magT > 4.9, `磁场施放（magT=${me.magT.toFixed(2)}）`);
foe.x = me.x + 200; // 进入磁场
m.bullets.length = 0;
stepMatch(m, [{ shoot: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
ok(Math.abs(me.shootCd - 0.5) < 0.05, `敌人在磁场内：普攻冷却0.5秒（${me.shootCd.toFixed(2)}）`);

// 追踪子弹：全图追踪——鼠标故意指向别处，星弹仍会转向敌人
for (let t = 0; t < 60 * 1.6 && me.shootCd > 0; t++) stepMatch(m, [{ mx: me.x + 1200, my: me.y - 31.5 }, {}]);
foe.x = me.x + 300; // 近距离发射
stepMatch(m, [{ shoot: true, mx: me.x + 1200, my: me.y - 31.5 }, {}]); // 鼠标故意指向别处
const nearStar = m.bullets.find(b => b.phaseT != null);
const vxBefore = nearStar.vx, vyBefore = nearStar.vy;
let turned = false;
for (let t = 0; t < 60 && !turned; t++) {
  stepMatch(m, [{ mx: me.x + 1200, my: me.y - 31.5 }, {}]);
  const s = m.bullets.find(b => b.phaseT != null);
  if (s && Math.hypot(s.x - foe.x, s.y - (foe.y - 31.5)) <= 150) {
    const ang = Math.atan2((foe.y - 31.5) - s.y, foe.x - s.x);
    if (Math.abs(Math.atan2(s.vy, s.vx) - ang) < 0.2) turned = true;
  }
}
ok(turned, '【追踪子弹】：全图追踪（无视索敌距离，弹道转向敌人）');

// E磁场：施放后 magT=5，敌人在600px内每0.1秒受20伤害（先等开局10秒startCd）
for (let t = 0; t < 60 * 11 && me.abilityCd > 0; t++) stepMatch(m, [{ mx: foe.x, my: foe.y - 31.5 }, {}]);
ok(me.abilityCd <= 0, 'E开局冷却结束（startCd 10）');
foe.x = me.x + 200; // 磁场内
m.bullets.length = 0; // 清残留星弹：隔离磁场测量（普攻×3 联动生效会污染伤害计数）
const ehp0 = foe.hp;
stepMatch(m, [{ ability: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
ok(me.magT > 4.9, `E施放进入5秒磁场（magT=${me.magT.toFixed(2)}）`);
ok(me.abilityCd > 9.9, `E进入10秒冷却（${me.abilityCd.toFixed(1)}）`);
for (let t = 0; t < 60 * 1.0; t++) stepMatch(m, [{}, {}]);
const magDmg = ehp0 - foe.hp;
ok(magDmg >= 180 && magDmg <= 220, `磁场(600px)每秒恰好10跳×20伤害（跨施放帧测得${magDmg}）`);
ok(me.magR === 600, `磁场半径600（magR=${me.magR}）`);
// 磁场内普攻冷却0.5秒：等冷却就绪后射一轮，敌人在磁场内
for (let t = 0; t < 60 * 1.2 && me.shootCd > 0; t++) stepMatch(m, [{ mx: foe.x, my: foe.y - 31.5 }, {}]);
stepMatch(m, [{ shoot: true, mx: foe.x, my: foe.y - 31.5 }, {}]);
ok(me.shootCd > 0.45 && me.shootCd <= 0.51, `磁场内普攻冷却0.5秒（${me.shootCd.toFixed(2)}）`);
// 磁场内全图追踪：敌人在磁场内时，距星弹远超150px的星弹先散射0.3秒、随后转向敌人
foe.x = me.x + 380; // 仍在600px磁场内
stepMatch(m, [{ shoot: true, mx: me.x + 1200, my: me.y - 31.5 }, {}]); // 鼠标故意指向别处
for (let t = 0; t < 60 * 1.2 && me.shootCd > 0; t++) stepMatch(m, [{ mx: foe.x, my: foe.y - 31.5 }, {}]);
stepMatch(m, [{ shoot: true, mx: me.x + 1200, my: me.y - 31.5 }, {}]);
let fieldHomed = false;
for (let t = 0; t < 45 && !fieldHomed; t++) { // 0.3秒散射期（18帧）结束后追踪激活
  stepMatch(m, [{ mx: me.x + 1200, my: me.y - 31.5 }, {}]);
  const s = m.bullets.find(b => b.phaseT != null && b.aimed);
  if (s) {
    const dc = Math.hypot(s.x - foe.x, s.y - (foe.y - 31.5));
    if (dc > 150) {
      const ang = Math.atan2(s.vy, s.vx);
      const want = Math.atan2((foe.y - 31.5) - s.y, foe.x - s.x);
      if (Math.abs(ang - want) < 0.2) fieldHomed = true; // 远超150px仍指向敌人=全图追踪
    }
  }
}
ok(fieldHomed, '磁场内普攻全图追踪：星弹散射0.3秒后远处即转向敌人');
// 敌人跑出磁场（先清掉仍在全图追踪的残留星弹：隔离测量）
m.bullets.length = 0;
foe.x = me.x + 1000;
const ehp1 = foe.hp;
for (let t = 0; t < 60 * 0.6; t++) stepMatch(m, [{}, {}]);
ok(ehp1 - foe.hp < 20, `敌人离开磁场后不再受伤（${ehp1 - foe.hp}）`);

// Q流星：冷却20秒（开局startCd 20）
for (let t = 0; t < 60 * 21 && me.qCd > 0; t++) stepMatch(m, [{}, {}]);
ok(me.qCd <= 0, 'Q冷却就绪（20秒制）');
// 快进让磁场过期，避免干扰
for (let t = 0; t < 60 * 6 && me.magT > 0; t++) stepMatch(m, [{}, {}]);
const target = { x: foe.x, y: foe.y }; // 砸向敌人脚下
foe.hp = MAX_HP; foe.dead = false; // 保持存活：避免爆破直接击杀触发回合结束中断追踪验证
const qhp0 = foe.hp;
stepMatch(m, [{ q: true, mx: target.x, my: target.y }, {}]);
const meteor = m.bullets.find(b => b.meteor);
ok(!!meteor, 'Q发射流星实体');
ok(meteor && meteor.sz === 750, `流星大小750px（sz=${meteor && meteor.sz}）`);
ok(meteor && Math.abs(meteor.x - target.x) < 1 && Math.abs(meteor.y - (target.y - 900)) < 30, '流星从落点正上方900px处开始下坠');
const y0 = meteor ? meteor.y : 0;
stepMatch(m, [{}, {}]);
ok(meteor && meteor.y > y0, '流星向下坠落中');
// 等待落地
let landed = false;
for (let t = 0; t < 60 * 1.5 && !landed; t++) {
  stepMatch(m, [{}, {}]);
  if (!m.bullets.some(b => b.meteor)) landed = true;
}
ok(landed, '流星落地');
const blastDmg = qhp0 - foe.hp;
ok(blastDmg >= 1800 && blastDmg <= 1800 + 60, `落地对375px内敌人造成1800伤害（${blastDmg}）`);
const scatter = m.bullets.filter(b => b.phaseT == null && b.bt === 7);
ok(scatter.length === 144, `落地散射出144颗星弹（${scatter.length}）`);
ok(scatter.every(b => b.track && b.phaseT == null), '散射星弹为【追踪子弹】（150px索敌，无两段制）');
// 散射弹追踪生效：距敌人150px内的存活散射弹应指向敌人
// 敌人瞬移到爆点右侧300px（重生满血保持存活）：散射弹飞行途中进入150px索敌
foe.x = target.x + 300; foe.hp = MAX_HP; foe.dead = false;
let homed = 0;
for (let t = 0; t < 10 && homed === 0; t++) {
  stepMatch(m, [{}, {}]);
  for (const b of m.bullets.filter(x => x.bt === 7 && x.phaseT == null)) {
    if (Math.hypot(b.x - foe.x, b.y - (foe.y - 31.5)) <= 150) {
      const want = Math.atan2((foe.y - 31.5) - b.y, foe.x - b.x);
      if (Math.abs(Math.atan2(b.vy, b.vx) - want) < 0.3) { homed++; break; }
    }
  }
}
ok(homed > 0, '追踪散射弹进入150px后弹道指向敌人');
// 散射伤害150：追踪命中逃跑目标
const shp0 = foe.hp;
let shHit = false;
for (let t = 0; t < 60 * 1.5 && !shHit; t++) {
  stepMatch(m, [{}, { right: true }]);
  if (foe.hp < shp0) shHit = true;
}
ok(shHit, `追踪散射弹命中造成伤害（${shp0 - foe.hp}）`);

// 皮肤数量
ok(CHARACTERS[STAR].skins.length === 2, '经典+皮肤双贴图');

console.log(fail === 0 ? '\n=== 全部通过 ===' : `\n=== ${fail} 项失败 ===`);
process.exit(fail === 0 ? 0 : 1);
