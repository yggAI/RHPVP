/** Deterministic, host-authoritative simulation.
 * Runs at a fixed 60 Hz step; the same code powers practice mode and the online host.
 */

export interface Platform { x: number; y: number; w: number; h: number; solid?: boolean }

export interface InputState { [key: string]: any }

export interface Player { [key: string]: any }

export interface Bullet { [key: string]: any }

export interface Fx { t: string; x: number; y: number; dir?: number; [key: string]: any }

export interface Match { [key: string]: any }

export interface WeaponDef { [key: string]: any }
export const ARENA = { w: 3200, h: 1800, ground: 1720 }; // 4倍面积：宽高各为原来的2倍，视野(1600x900)由相机负责
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

// 运动学常量（本地预测已移除，仅供 sim 内部与外部参考使用）
export const GRAVITY = 1800; // 原2400，降低25%
export const MOVE_SPEED = 262.5; // 原350，降低25%
export const ACCEL = 2250; // 原3000，随移速同步
export const FRICTION = 2400; // 原3200，随移速同步
export const JUMP_V = -1000;
export const COYOTE = 0.1;
export const JUMP_BUFFER = 0.12;
export const MAX_FALL = 1500;
export const STAM_MAX = 100;   // 体力上限（每0.1秒恢复1点）
export const STAM_REGEN = 10;  // 恢复速率：10点/秒 = 每0.1秒1点
export const STAM_COST = 25;  // 闪避消耗（木桩模式闪避不消耗体力）
export const PW = 24;      // half width (hitbox is slightly narrower than the 70px ring)
export const PH = 63;      // height (matches the ring diameter)
const BULLET_SPEED = 980;
const RING_R = 34.75; // 植物光环半径（与 sprite.js: TARGET_MAX/2 + RING_PAD 一致）
export const BULLET_TYPES = ['orb', 'doom', 'doomBig', 'cherry', 'snipe', 'cherryBig', 'spruce', 'star', 'meteor', 'cattail', 'cactus', 'olive', 'oliveBig'];
const SPRUCE_TICK_CR = 18;      // 杉叶子弹接触判定半径（贴图36.75的一半）
const SPRUCE_TRACK_R = 150;     // 追踪子弹索敌半径：自身半径150像素内有敌人则追踪
const FREEZE_DUR = 1.5;         // 【冻结】持续1.5秒
const STAR_CR = 12;             // 星弹接触判定半径（贴图30px的一半）
const METEOR_FALL_SPEED = 1100; // 流星下坠速度（约0.8秒落地）
const METEOR_DROP_H = 900;      // 流星从落点正上方900像素处开始下坠
const DEFAULT_WEAPONS: WeaponDef[] = [
  { type: 'auto', dmg: 8, cooldown: 0.16, bullet: 'orb' },
  { type: 'auto', dmg: 8, cooldown: 0.16, bullet: 'orb' },
];
const MAX_HP = 24000;
export { MAX_HP };
const ROUNDS_TO_WIN = 2;

export const PLATFORMS: Platform[] = [
  { x: 0, y: ARENA.ground, w: ARENA.w, h: 120, solid: true },
  // 下层平台（地面+180，全部间距可跳），左右对称
  { x: 190, y: 1540, w: 280, h: 26, solid: false },
  { x: 610, y: 1540, w: 280, h: 26, solid: false },
  { x: 1090, y: 1540, w: 280, h: 26, solid: false },
  { x: 1830, y: 1540, w: 280, h: 26, solid: false },
  { x: 2310, y: 1540, w: 280, h: 26, solid: false },
  { x: 2730, y: 1540, w: 280, h: 26, solid: false },
  // 中层平台（下层+120）
  { x: 660, y: 1420, w: 280, h: 26, solid: false },
  { x: 1150, y: 1420, w: 280, h: 26, solid: false },
  { x: 1770, y: 1420, w: 280, h: 26, solid: false },
  { x: 2260, y: 1420, w: 280, h: 26, solid: false },
  // 上层平台（中层+170）
  { x: 440, y: 1250, w: 200, h: 24, solid: false },
  { x: 970, y: 1250, w: 200, h: 24, solid: false },
  { x: 1500, y: 1250, w: 200, h: 24, solid: false },
  { x: 2030, y: 1250, w: 200, h: 24, solid: false },
  { x: 2560, y: 1250, w: 200, h: 24, solid: false },
  // 高层狙击台与连接台（上层+170）
  { x: 760, y: 1080, w: 200, h: 24, solid: false },
  { x: 1150, y: 1080, w: 200, h: 24, solid: false },
  { x: 1850, y: 1080, w: 200, h: 24, solid: false },
  { x: 2240, y: 1080, w: 200, h: 24, solid: false },
  // 顶层中央王座（高层+170）
  { x: 1450, y: 910, w: 300, h: 24, solid: false },
];

export function createMatch(seed = 1, weapons?: WeaponDef[], opts: Record<string, any> = {}): Match {
  const rnd = mulberry32(seed);
  const m: Match = {
    seed,
    weapons: (Array.isArray(weapons) && weapons.length === 2 ? weapons : DEFAULT_WEAPONS).map((w) => ({
      type: 'auto', dmg: 8, cooldown: 0.16, bullet: 'orb', count: 1, spread: 0, ...w,
      bt: Math.max(0, BULLET_TYPES.indexOf(w.bullet || 'orb')),
      finisher: w.finisher
        ? { ...w.finisher, bt: Math.max(0, BULLET_TYPES.indexOf(w.finisher.bullet || 'doomBig')) }
        : null,
      bigBt: Math.max(0, BULLET_TYPES.indexOf(w.bigBullet || 'doomBig')), // 每4次普攻末发的大毁灭弹弹型
      ability: w.ability
        ? { ...w.ability, bt: Math.max(0, BULLET_TYPES.indexOf(w.ability.bullet || 'cherry')) }
        : null,
      ult: w.ult
        ? {
          ...w.ult,
          bt: Math.max(0, BULLET_TYPES.indexOf(w.ult.bullet || 'cherry')),   // 新星弹型
          ebt: Math.max(0, BULLET_TYPES.indexOf(w.ult.eBullet || 'cherryBig')), // 强化E弹型
          scbt: Math.max(0, BULLET_TYPES.indexOf(w.ult.scBullet || 'olive')), // 消失散射弹型（究极黑橄榄Q）
        }
        : null,
    })),
    tick: 0,
    phase: 'countdown',
    phaseTimer: 3.2,
    round: 1,
    scores: [0, 0],
    winner: -1,
    players: [makePlayer(0), makePlayer(1)],
    bullets: [],
    drones: [], // 僚机（魔法猫尾草E/Q）：{ow, x, y, state, fireT, life}
    fx: [],
    rnd,
    countdown: 3,
    time: 0, // 战斗阶段累计时长（木桩30秒统计窗口用）
  };
  // 木桩模式：玩家2为僵尸火红莲木桩——不移动、不攻击、血量无限
  if (opts && opts.dummy) {
    m.dummyMode = true;
    m.dummyHits = []; // 每次对木桩造成伤害的记录 {t, dmg}
    m.players[1].dummy = true;
  }
  // 开局冷却：E与Q各带与其冷却相等的startCd（狙击E 10s、樱桃E 6.5s、樱桃Q新星15s）；首回合直接生效
  applyStartCd(m);
  return m;
}

function makePlayer(i: number): Player {
  return {
    i,
    x: i === 0 ? 250 : ARENA.w - 250,
    y: ARENA.ground,
    vx: 0,
    vy: 0,
    hp: MAX_HP,
    stam: STAM_MAX, // 体力：闪避消耗，0.1秒恢复1点
    facing: i === 0 ? 1 : -1,
    onGround: true,
    coyote: 0,
    jumpBuf: 0,
    shootCd: 0,
    shootBuf: 0,
    burstLeft: 0,
    burstTick: 0,
    abilityCd: 0,
    abilityBuf: 0,
    abilityQueue: 0,
    abilityTick: 0,
    lockT: 0,       // 狙击锁定：剩余追踪时间（>0 表示准心追踪中）
    lockAnim: 0,    // 狙击锁定：剩余消失动画时间（放大→缩小→结算伤害）
    qCharges: 0,        // Q大招充能：普攻或E命中+1，Q释放消耗全部
    qCd: 0,             // Q大招冷却（樱桃新星15秒）
    eEmpowered: false,  // 强化E标记：Q新星释放后下一次E为强化E
    qBuf: 0,
    qLockT: 0,          // Q准心追踪剩余时间
    qLockAnim: 0,       // Q准心消失动画
    qDmg: 0,
    doomState: 0,   // 毁灭菇特殊状态剩余时间（>0：无法普攻、E冷却降为1.5秒）
    atkN: 0,        // 普攻计数：每4次普攻的第4次末发为大毁灭弹
    burstBig: false,
    fz: 0,          // 冻结值：>0移速75%，>【冻结临界】触发【冻结】后清空
    fzT: 0,         // 【冻结】剩余时间（>0：移速0、禁跳禁攻，可闪避）
    fzCrit: 500,    // 冻结临界：初始500，每【冻结】一次+100（每回合随玩家重置）
    energy: 0,      // 能量：杉叶子弹接触敌人积攒，E消耗全部恢复等量血量
    drs: 0,         // 魔法猫尾草Q特殊状态剩余时间（>0：每命中4次召唤僚机）
    dronHits: 0,    // 特殊状态中已命中计数（满4清零并召唤僚机）
    magT: 0,        // 杨桃磁场剩余时间（>0：自身周围磁场生效中）
    magR: 0,        // 磁场半径（施放时取自技能配置，当前275）
    magTick: 0,     // 磁场伤害tick计时
    dmgRed: 1,      // 受伤减免系数（究极黑橄榄E期间0.5=受伤减50%，其余为1）
    dmgRedT: 0,     // 受伤减免剩余时间（>0时 dmgRed 生效，到时恢复1）
    sweepBurst: null as any, // 究极黑橄榄E扫射状态：{tick, left, base}（每0.1秒一轮×8发，持续2秒）
    lastInp: null,  // 最近一帧输入（星弹0.3秒后按当前鼠标方向转向用）
    aimVec: null,
    invuln: 0,
    hurtTimer: 0,
    kick: 0,
    dead: false,
    animState: 'idle',
    prev: { left: false, right: false, jump: false, shoot: false, ability: false },
    name: i === 0 ? 'P1' : 'P2',
  };
}

/** 应用开局冷却：E与Q各按配置 startCd 进入冷却（战斗阶段才开始计时） */
function applyStartCd(m: Match) {
  if (m.dummyMode) return; // 木桩模式：开局技能无冷却（E/Q立即可用）
  for (let i = 0; i < 2; i++) {
    const w = m.weapons[i];
    const ab = w && w.ability;
    const ult = w && w.ult;
    if (ab && ab.startCd) m.players[i].abilityCd = ab.startCd;
    if (ult && ult.startCd) m.players[i].qCd = ult.startCd; // Q开局冷却（樱桃新星15秒）；充能型Q无冷却不适用
  }
}

export function resetRound(m: Match) {
  m.players[0] = makePlayer(0);
  m.players[1] = makePlayer(1);
  m.bullets.length = 0;
  if (m.drones) m.drones.length = 0;
  m.phase = 'countdown';
  m.phaseTimer = 3.2;
  m.countdown = 3;
  // 开局冷却：E与Q各按配置 startCd 进入冷却
  applyStartCd(m);
}

export function stepMatch(m: Match, inputs: InputState[]) {
  m.tick++;
  m.fx.length = 0;

  if (m.phase === 'countdown') {
    m.phaseTimer -= DT;
    m.countdown = Math.max(1, Math.ceil(m.phaseTimer - 0.2));
    if (m.phaseTimer <= 0) {
      m.phase = 'fight';
      m.phaseTimer = 0;
    }
  } else if (m.phase === 'roundEnd') {
    m.phaseTimer -= DT;
    if (m.phaseTimer <= 0) {
      if (m.scores[0] >= ROUNDS_TO_WIN || m.scores[1] >= ROUNDS_TO_WIN) {
        m.phase = 'matchEnd';
        m.winner = m.scores[0] > m.scores[1] ? 0 : 1;
      } else {
        m.round++;
        resetRound(m);
      }
    }
  }

  if (m.phase === 'fight' || m.phase === 'countdown' || m.phase === 'roundEnd') {
    if (m.phase === 'fight') m.time += DT;
    for (let i = 0; i < 2; i++) {
      const p = m.players[i];
      const inp = m.phase === 'fight' ? inputs[i] : { left: false, right: false, jump: false, shoot: false };
      stepPlayer(m, p, inp);
    }
    stepBullets(m);
    stepDrones(m); // 僽机（魔法猫尾草）：跟随/降落/齐射
    checkRoundEnd(m);
    if (m.dummyMode) m.players[1].hp = MAX_HP; // 木桩无限血：每帧回满（受击仍有闪白反馈）
  }
}

/** 究极杉叶追踪子弹出膛后的公共字段 */
function applyTickFields(w: WeaponDef, bullet: Bullet) {
  if (w.tick) {
    bullet.tick = w.tick;
    bullet.track = !!w.track;
    bullet.freezeAdd = w.freezeAdd != null ? w.freezeAdd : 5;
    bullet.energyAdd = w.energyAdd != null ? w.energyAdd : 5;
    bullet.cr = SPRUCE_TICK_CR;
    bullet.tickT = 0;
  }
  return bullet;
}

/** 究极仙人掌扫射角度序列：0..45 → 45,40..0（顶点双发）→ -5..-45 → -40..0，共38发 */
export const SWEEP_ANGLES = (() => {
  const a: number[] = [];
  for (let x = 0; x <= 45; x += 5) a.push(x);            // 0..45（10发）
  a.push(45); for (let x = 40; x >= 0; x -= 5) a.push(x); // 45,40..0（10发，顶点停顿双发）
  for (let x = -5; x >= -45; x -= 5) a.push(x);           // -5..-45（9发）
  for (let x = -40; x <= 0; x += 5) a.push(x);            // -40..0（9发）
  return a; // 10+10+9+9 = 38
})();

/** 建立扫射状态：duration 秒内均速打完38发，基准方向在发动瞬间捕捉鼠标 */
function buildSweep(dur: number, inp: InputState, p: Player) {
  let base = p.facing > 0 ? 0 : Math.PI;
  const sy = p.y - RING_R;
  if (Number.isFinite(inp.mx) && Number.isFinite(inp.my)) base = Math.atan2(inp.my - sy, inp.mx - p.x);
  return { idx: 0, tick: 0, iv: dur / SWEEP_ANGLES.length, base };
}

/** 扫射单发：自光环圆心按 基准角+序列角 发射水晶尖刺（150%大小，500伤害+35冻结值；E/Q扫射共用本函数，规格取 ability 配置） */
function fireSweepShot(m: Match, p: Player, w: WeaponDef, sw: any) {
  const ab = w.ability || {};
  const ang = sw.base + (SWEEP_ANGLES[sw.idx] * Math.PI) / 180;
  m.bullets.push({
    x: p.x, y: p.y - RING_R,
    vx: Math.cos(ang) * BULLET_SPEED, vy: Math.sin(ang) * BULLET_SPEED,
    owner: p.i, life: 1.25, dmg: ab.dmg || 500, bt: ab.bt, r: 14, sz: 36.75,
    freezeAdd: ab.freezeAdd != null ? ab.freezeAdd : 50, // 每发附加冻结值（配置35）
  });
  m.fx.push({ t: 'muzzle', x: p.x, y: p.y - RING_R, dir: Math.sign(Math.cos(ang)) || p.facing });
  p.kick = 1;
}

/** 究极黑橄榄E扫射单轮：向基准方向±15°扇区均匀齐射8发铁橄榄弹（【击退子弹】，击退点50） */
function fireSweepBurst(m: Match, p: Player, w: WeaponDef, base: number) {
  const ab = w.ability || {};
  const count = ab.count || 8, spread = ((ab.spread || 15) * Math.PI) / 180;
  for (let k = 0; k < count; k++) {
    const ang = base - spread + (2 * spread * k) / Math.max(1, count - 1); // -15°..+15°均匀分布
    m.bullets.push({
      x: p.x, y: p.y - RING_R,
      vx: Math.cos(ang) * BULLET_SPEED, vy: Math.sin(ang) * BULLET_SPEED,
      owner: p.i, life: 1.25, dmg: ab.dmg || 80, bt: ab.bt, r: 0,
      knock: ab.knock || 50, // 【击退子弹】击退点50
    });
  }
  m.fx.push({ t: 'muzzle', x: p.x, y: p.y - RING_R, dir: Math.sign(Math.cos(base)) || p.facing });
  p.kick = 1;
}

/** 单发出膛：自植物光环圆心射向鼠标指针（isFin 为末发；大毁灭连射时该发为大毁灭弹） */
function fireShot(m: Match, p: Player, w: WeaponDef, isFin: boolean, inp: InputState) {
  p.kick = 1;
  // 每4次普攻的第4次：第4发改为大毁灭子弹（伤害1800，体积为普通子弹200%），该发出膛后4.5秒不能普攻
  const fin = isFin && p.burstBig ? { dmg: w.bigDmg || 1800, bt: w.bigBt, r: w.bigR || 24.5 } : null;
  if (fin) p.shootCd = Math.max(p.shootCd, w.bigCd || 4.5); // 大毁灭弹出膛后进入4.5秒普攻锁定
  const sx = p.x;
  const sy = p.y - RING_R;
  const speed = w.speed || BULLET_SPEED; // 狙击豌豆等武器可自定义弹速
  let vx = p.facing * speed;
  let vy = 0;
  if (Number.isFinite(inp.mx) && Number.isFinite(inp.my)) {
    const dx = inp.mx - sx;
    const dy = inp.my - sy;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      vx = (dx / len) * speed;
      vy = (dy / len) * speed;
    }
  }
  const bullet: Bullet = {
    x: sx, y: sy,
    vx, vy,
    owner: p.i,
    dmg: fin ? fin.dmg : w.dmg,
    bt: fin ? fin.bt : w.bt,
    r: fin ? (fin.r || 0) : 0,
    life: fin ? 1.25 : (w.life || 1.25), // 狙击豌豆等远程武器可自定义弹道存活时间
  };
  // 究极杉叶追踪子弹：接触不消失，接触时每0.1秒结算一次（伤害+冻结值+能量），75像素内索敌
  if (w.tick) {
    bullet.tick = w.tick;
    bullet.track = !!w.track;
    bullet.freezeAdd = w.freezeAdd != null ? w.freezeAdd : 5;
    bullet.energyAdd = w.energyAdd != null ? w.energyAdd : 5;
    bullet.cr = SPRUCE_TICK_CR;
    bullet.tickT = 0;
  }
  if (w.freezeAdd && !bullet.tick) bullet.freezeAdd = w.freezeAdd; // 究极仙人掌：普攻命中附加50冻结值
  if (w.track && !bullet.tick) bullet.track = true; // 魔法猫尾草：连发型【追踪子弹】（150像素索敌，命中即消失）
  if (w.knock && !bullet.tick) bullet.knock = w.knock; // 【击退子弹】（究极黑橄榄普攻）：命中把敌人沿弹道方向推移
  m.bullets.push(bullet);
  m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: Math.sign(vx) || p.facing });
}

/** 究极杨桃五向星扇：固定向右侧及上下72°/144°各1发（0.5倍弹速，0.3秒后转向鼠标并加速） */
function fireStarFan(m: Match, p: Player, w: WeaponDef) {
  p.kick = 1;
  const sx = p.x, sy = p.y - RING_R;
  const sp0 = BULLET_SPEED * 0.5;
  for (const deg of [0, 72, -72, 144, -144]) {
    const ang = (deg * Math.PI) / 180;
    const bullet = {
      x: sx, y: sy,
      vx: Math.cos(ang) * sp0, vy: Math.sin(ang) * sp0,
      owner: p.i, life: 1.25, dmg: w.dmg, bt: w.bt, r: STAR_CR,
      sz: 36.75,
      phaseT: w.phaseT || 0.3,           // 0.5倍弹速阶段剩余时间
      aimSpd: BULLET_SPEED * (w.aimSpdMul != null ? w.aimSpdMul : 1), // 二阶段弹速
      aimed: false,                      // 是否已完成鼠标转向
      track: !!w.track,                  // 追踪子弹：150像素索敌（磁场内普攻星弹全图追踪，见 stepBullets）
      basic: true,                       // 普攻弹标记：磁场内普攻伤害×3/全图追踪 判定用
    };
    m.bullets.push(bullet);
  }
  m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: 1 });
}

/** 瞄准单位向量 + 垂直方向（列内堆叠轴），无鼠标输入时水平朝向 */
function aimUnit(p: Player, inp: InputState) {
  let ax = p.facing, ay = 0;
  if (Number.isFinite(inp.mx) && Number.isFinite(inp.my)) {
    const dx = inp.mx - p.x;
    const dy = inp.my - (p.y - RING_R);
    const len = Math.hypot(dx, dy);
    if (len > 1) { ax = dx / len; ay = dy / len; }
  }
  return { ax, ay, qx: -ay, qy: ax };
}

/** E 技能：打出一列 3 发樱桃弹（沿垂直于瞄准方向堆叠） */
function fireAbilityColumn(m: Match, p: Player, ab: WeaponDef) {
  p.kick = 1;
  const a = p.aimVec || { ax: p.facing, ay: 0, qx: 0, qy: 1 };
  const sx = p.x, sy = p.y - RING_R;
  for (let i = 0; i < ab.perColumn; i++) {
    const o = (i - (ab.perColumn - 1) / 2) * 36.75; // 列内间距随樱桃弹150%同步放大，保持三颗相接
    m.bullets.push({
      x: sx + a.qx * o, y: sy + a.qy * o,
      vx: a.ax * BULLET_SPEED, vy: a.ay * BULLET_SPEED,
      owner: p.i, life: 1.25, dmg: ab.dmg, bt: ab.bt, r: 0,
    });
  }
  m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: Math.sign(a.ax) || p.facing });
}

/** 强化E（Q樱桃新星赋予）：沿瞄准方向上下 ±10/20/30/40/50/60° 各射出2发巨型樱桃弹 */
function fireEmpoweredVolleys(m: Match, p: Player, ult: WeaponDef) {
  const a = p.aimVec || { ax: p.facing, ay: 0 };
  const base = Math.atan2(a.ay, a.ax);
  const sx = p.x, sy = p.y - RING_R;
  for (const deg of (ult.angles || [10, 20, 30, 40, 50, 60])) {
    for (const sgn of [1, -1]) { // 上/下各1发（每角度2发）
      const ang = base + (sgn * deg * Math.PI) / 180;
      m.bullets.push({
        x: sx, y: sy,
        vx: Math.cos(ang) * BULLET_SPEED, vy: Math.sin(ang) * BULLET_SPEED,
        owner: p.i, life: 1.25, dmg: ult.eDmg || 1200, bt: ult.ebt, r: 0,
      });
    }
  }
  m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: Math.sign(a.ax) || p.facing });
  p.kick = 1;
}

function stepPlayer(m: Match, p: Player, inp: InputState) {
  if (p.dead) {
    p.kick *= 0.9;
    return;
  }

  p.hurtTimer = Math.max(0, p.hurtTimer - DT);
  // 受伤减免计时（究极黑橄榄E期间 dmgRed=0.5）：到时恢复为1
  p.dmgRedT = Math.max(0, (p.dmgRedT || 0) - DT);
  if (p.dmgRedT <= 0) p.dmgRed = 1;
  p.doomState = Math.max(0, (p.doomState || 0) - DT); // 毁灭菇特殊状态计时
  p.drs = Math.max(0, (p.drs || 0) - DT); // 猫尾草Q特殊状态计时
  // 冻结值（究极杉叶）：fzT>0 完全冰冻倒计时，结束后清空冻结值
  if (p.fzT > 0) {
    p.fzT -= DT;
    if (p.fzT <= 0) { p.fzT = 0; p.fz = 0; } // 持续3秒随后清空冻结值
  }
  const frozen = p.fzT > 0; // 完全冰冻：移速0、不能跳跃（可以闪避）
  p.shootCd = Math.max(0, p.shootCd - DT);
  // E冷却仅在战斗阶段计时：开局startCd（狙击10秒）在倒计时期间保持不动，战斗开始后才开始倒数
  if (m.phase === 'fight') p.abilityCd = Math.max(0, p.abilityCd - DT);
  p.abilityBuf = Math.max(0, p.abilityBuf - DT);
  p.shootBuf = Math.max(0, p.shootBuf - DT);
  p.kick = Math.max(0, p.kick - DT * 7);

  // 长按连跳：按住跳跃（W/空格/移动端摇杆上推）落地即再跳；落地面板时按住视为持续新按
  // （否则W与空格同按时无边沿、落地后按住不再起跳的严重UX问题）
  // 完全冰冻（fzT>0）时不能跳跃（可以闪避）
  const jumpPressed = inp.jump && (!p.prev.jump || p.onGround) && !frozen;
  if (jumpPressed) p.jumpBuf = JUMP_BUFFER;
  else p.jumpBuf = Math.max(0, p.jumpBuf - DT);

  // 体力恢复：每0.1秒回1点（10/秒），上限100
  p.stam = Math.min(STAM_MAX, p.stam + STAM_REGEN * DT);

  // 闪避（右键/Shift/移动端闪避键）：消耗40体力，仅向左/右瞬移
  // 距离 = (|当前水平速度| + 1倍走路速度) × 0.5秒；方向按"移动方向趋势"（角色希望向哪运动=当前
  // 按住的左/右输入，含摇杆；非当前速度，为后续冻结等机制留余地）偏左/偏右定；
  // 无移动趋势时：PC按鼠标位置偏左/偏右（正中向右）；移动端固定向右；
  // AI 经 ddx 直接指定方向。瞬移陷入平台/地面体内则浮出到表面
  const dashPressed = inp.dodge && !p.prev.dodge;
  if (dashPressed && p.stam >= STAM_COST) {
    let dir;
    if (inp.ddx !== undefined) dir = Math.sign(inp.ddx) || 1;   // AI指定方向
    else if (inp.right && !inp.left) dir = 1;                   // 移动趋势：希望向右
    else if (inp.left && !inp.right) dir = -1;                  // 移动趋势：希望向左
    else if (inp.mobile) dir = 1;                               // 移动端无趋势：向右
    else {                                                      // PC无趋势：按鼠标位置
      const aimdx = (inp.mx ?? p.x) - p.x;
      dir = aimdx > 0 ? 1 : aimdx < 0 ? -1 : 1;                 // 正中向右
    }
    const dist = (Math.abs(p.vx) + MOVE_SPEED) * 0.5;
    if (!m.dummyMode) p.stam -= STAM_COST; // 木桩模式：闪避不消耗体力
    p.x = clamp(p.x + dir * dist, PW, ARENA.w - PW);
    // 卡入地里/平台体：上浮到所在平台顶面
    for (const pl of PLATFORMS) {
      if (p.x + PW > pl.x && p.x - PW < pl.x + pl.w && p.y > pl.y + 0.01 && p.y - PH < pl.y + pl.h) {
        p.y = pl.y;
        p.vy = 0;
        p.onGround = true;
        break;
      }
    }
    m.fx.push({ t: 'dash', x: p.x, y: p.y, dir });
  }

  // 移动：冻结值>0移速75%；完全冰冻（fzT>0）移速为0（闪避不受影响）
  const spd = frozen ? 0 : (p.fz > 0 ? MOVE_SPEED * 0.75 : MOVE_SPEED);
  const dir = frozen ? 0 : (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  if (dir !== 0) {
    p.vx += dir * ACCEL * DT;
    p.vx = clamp(p.vx, -spd, spd);
    p.facing = dir;
  } else {
    const f = FRICTION * DT;
    if (Math.abs(p.vx) <= f) p.vx = 0;
    else p.vx -= Math.sign(p.vx) * f;
  }

  p.coyote = p.onGround ? COYOTE : Math.max(0, p.coyote - DT);
  if (p.jumpBuf > 0 && p.coyote > 0) {
    p.vy = JUMP_V;
    p.onGround = false;
    p.coyote = 0;
    p.jumpBuf = 0;
    m.fx.push({ t: 'jump', x: p.x, y: p.y, dir: p.facing });
  }

  p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * DT);

  // vertical move + landing
  const prevY = p.y;
  p.y += p.vy * DT;
  p.onGround = false;
  if (p.vy >= 0) {
    for (const pl of PLATFORMS) {
      if (p.x + PW > pl.x && p.x - PW < pl.x + pl.w) {
        if (prevY <= pl.y + 0.01 && p.y >= pl.y) {
          p.y = pl.y;
          if (p.vy > 700) m.fx.push({ t: 'land', x: p.x, y: p.y, dir: p.facing });
          p.vy = 0;
          p.onGround = true;
          break;
        }
      }
    }
  } else {
    for (const pl of PLATFORMS) {
      if (!pl.solid) continue;
      if (p.x + PW > pl.x && p.x - PW < pl.x + pl.w) {
        if (prevY - PH >= pl.y + pl.h - 0.01 && p.y - PH <= pl.y + pl.h) {
          p.y = pl.y + pl.h + PH;
          p.vy = 0;
          break;
        }
      }
    }
  }

  // horizontal
  p.x += p.vx * DT;
  p.x = clamp(p.x, PW, ARENA.w - PW);

  // shooting
  const w = m.weapons[p.i] || DEFAULT_WEAPONS[0];
  const shootPressed = inp.shoot && !p.prev.shoot;
  // 长按连射：连发型武器按住普攻键时，冷却一到自动再射一轮（点按的0.12秒缓冲行为不变）
  if (shootPressed || (inp.shoot && p.shootCd <= 0)) p.shootBuf = 0.12;
  if (m.phase === 'fight') {
    if (w.type === 'starburst') {
      // 究极杨桃：五向星扇（按冷却自动连发，与auto相同按住即射）；完全冰冻中不能攻击
      if (inp.shoot && p.shootCd <= 0 && !frozen) {
        // 敌人在【杨桃磁场】内：普攻冷却降为 fieldCooldown(0.5秒)，否则正常 cooldown(1秒)
        const foe = m.players[1 - p.i];
        const foeInField = !!(foe && !foe.dead && (p.magT || 0) > 0
          && Math.hypot(foe.x - p.x, foe.y - p.y) <= (p.magR || 600));
        p.shootCd = foeInField ? (w.fieldCooldown || w.cooldown) : w.cooldown;
        fireStarFan(m, p, w);
      }
    } else if (w.type === 'burst') {
      // 连发进行中：按帧计数逐发打出，同一点出膛后自然排成横向
      const ivTicks = Math.max(1, Math.round((w.interval || 0.15) / DT));
      if (p.burstLeft > 0) {
        p.burstTick--;
        if (p.burstTick <= 0) {
          p.burstTick = ivTicks;
          p.burstLeft--;
          fireShot(m, p, w, p.burstLeft === 0, inp); // 每4次普攻的第4次：末发为大毁灭弹；冰冻只封锁新攻击，进行中的连发不暂停
        }
      }
      if (p.shootBuf > 0 && p.shootCd <= 0 && !(p.doomState > 0) && !frozen) { // 特殊状态/完全冰冻中无法普攻
        p.shootBuf = 0;
        // 普攻计数：每4次普攻的第4次为"大毁灭连射"（末发大毁灭弹，该发出膛后冷却4.5秒）
        p.atkN = (p.atkN || 0) + 1;
        p.burstBig = !!w.bigEvery && p.atkN % w.bigEvery === 0;
        p.shootCd = w.cooldown;
        p.burstLeft = Math.max(1, w.count || 4) - 1;
        p.burstTick = ivTicks;
        fireShot(m, p, w, false, inp);
      }
    } else if (inp.shoot && p.shootCd <= 0 && !frozen) { // 完全冰冻中不能攻击
      p.shootCd = w.cooldown;
      fireShot(m, p, w, false, inp);
    }
    // E 技能：樱桃弹墙（4列 x 每列3发，列间隔0.15s）
    const ab = w.ability;
    // 究极杉叶：每 energyEvery 秒被动获得 energyGain 点能量（战斗阶段计时，顶层逻辑不依赖技能分支）
    if (ab && ab.energyEvery && m.phase === 'fight') {
      p.energyT = (p.energyT || 0) + DT;
      if (p.energyT >= ab.energyEvery) {
        p.energyT -= ab.energyEvery;
        p.energy = (p.energy || 0) + (ab.energyGain || 100);
      }
    }
    const abilityPressed = inp.ability && !p.prev.ability;
    if (abilityPressed) p.abilityBuf = 0.12;
    if (ab && ab.kind === 'lock') {
      // E狙击锁定：施放后准心在对手贴图上追踪 delay 秒（期间持续旋转），随后放大缩小消失并结算伤害
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        p.abilityCd = ab.cooldown || 20;
        p.lockT = ab.delay || 1;
        p.lockAnim = 0;
      }
      if (p.lockT > 0) {
        p.lockT -= DT;
        if (p.lockT <= 0) { p.lockT = 0; p.lockAnim = 0.4; } // 0.18s放大 + 0.22s缩小
      } else if (p.lockAnim > 0) {
        p.lockAnim -= DT;
        if (p.lockAnim <= 0) {
          p.lockAnim = 0;
          const foe = m.players[1 - p.i];
          if (!foe.dead) {
            dealDamage(m, foe, ab.dmg || 1000); // 应用受伤减免
            cattailHit(m, p);
            foe.hurtTimer = 0.11;
            p.qCharges++; // E命中积攒1点Q充能
            m.fx.push({ t: 'lockhit', x: foe.x, y: foe.y - 34.75, dir: 0 });
          }
        }
      }
    } else if (ab && ab.kind === 'heal') {
      // E寒霜回涌（究极杉叶）：5秒冷却，消耗全部能量，恢复等量血量的2倍（每点能量回2点血）；
      // 并为Q减少 ceil(消耗能量/200) 秒冷却（剩余冷却降为负数则立刻冷却完成）
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        p.abilityCd = ab.cooldown || 5;
        const energySpent = Math.floor(p.energy || 0);
        const amt = energySpent * 2; // 回血量翻倍
        const qCut = Math.ceil(energySpent / 200); // Q冷却减少秒数：充能(能量)/200向上取整
        p.qCd = Math.max(0, (p.qCd || 0) - qCut); // 剩余冷却降为负数则取0（立刻冷却完成）
        if (amt > 0) {
          p.energy = 0;
          p.hp = Math.min(MAX_HP, p.hp + amt);
          m.fx.push({ t: 'heal', x: p.x, y: p.y - 34.75, dir: 0 });
        }
      }
    } else if (ab && ab.kind === 'magnetfield') {
      // E杨桃磁场：10秒冷却，自身周围600px磁场持续5秒（随自身移动），敌人在场内每0.1秒受20伤害
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        p.abilityCd = ab.cooldown || 10;
        p.magT = ab.duration || 5;
        p.magR = ab.radius || 600;
        p.magTick = 0;
        p.kick = 1;
      }
    } else if (ab && ab.kind === 'drone') {
      // E魔法僚机（魔法猫尾草）：头顶上方200像素召唤僚机降落到角色高度，随后每0.15秒水平齐射一列3发
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        p.abilityCd = ab.cooldown || 10;
        summonDrone(m, p, 5); // 僚机持续5秒
        p.kick = 1;
      }
    } else if (ab && ab.kind === 'blastshell') {
      // E毁灭菇弹：向鼠标方向发射一发大毁灭子弹（本体不造成伤害），命中敌人或弹道消失时于该处触发[毁灭菇爆炸]
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        // 特殊状态中E冷却降为2.5秒，否则5秒
        p.abilityCd = (p.doomState > 0 && w.ult && w.ult.kind === 'selfblast') ? (w.ult.eCd || 2.5) : (ab.cooldown || 5);
        p.aimVec = aimUnit(p, inp);
        const a = p.aimVec;
        const sp = ab.speed || BULLET_SPEED;
        m.bullets.push({
          x: p.x, y: p.y - RING_R,
          vx: a.ax * sp, vy: a.ay * sp,
          owner: p.i, life: 1.25, dmg: ab.dmg || 1800, bt: ab.bt, r: ab.r || 36.8, sz: 73.5,
          shell: true, // 命中造成1800伤害并触发毁灭菇爆炸；弹道消失时也触发（体积为普通子弹300%）
        });
        m.fx.push({ t: 'muzzle', x: p.x, y: p.y - RING_R, dir: Math.sign(a.ax) || p.facing });
        p.kick = 1;
      }
    } else if (ab && ab.kind === 'sweep') {
      // E水晶扫射（究极仙人掌）：冷却10秒，1秒内向一个方向扇形扫射38发（0..45..0..-45..0，每发500伤害+50冻结值，150%大小）
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen) { // 完全冰冻中不能施放
        p.abilityBuf = 0;
        p.abilityCd = ab.cooldown || 10;
        p.sweepE = buildSweep(ab.duration || 1, inp, p); // E独立槽位：不覆盖进行中的Q扫射
        p.kick = 1;
      }
    } else if (ab && ab.kind === 'sweepburst') {
      // E铁幕弹雨（究极黑橄榄）：8秒冷却，2秒内每0.1秒向基准方向±15°扇区齐射8发铁橄榄弹（【击退子弹】）；期间受伤减少50%
      // 基准方向在施放瞬间捕捉鼠标；冻结只封锁新攻击，进行中的扫射不暂停（与仙人掌扫射同规则）
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen) { // 完全冰冻中不能施放
        p.abilityBuf = 0;
        p.abilityCd = ab.cooldown || 8;
        const dur = ab.duration || 2, iv = ab.interval || 0.1;
        let base = p.facing > 0 ? 0 : Math.PI;
        if (Number.isFinite(inp.mx) && Number.isFinite(inp.my)) base = Math.atan2(inp.my - (p.y - RING_R), inp.mx - p.x);
        p.sweepBurst = { tick: 0, left: Math.max(1, Math.round(dur / iv)), iv, base };
        p.dmgRed = ab.dmgRed || 0.5; // 期间受伤减少50%
        p.dmgRedT = dur;
        p.kick = 1;
      }
      // 扫射推进（主人死亡即终止；冻结不打断进行中的扫射）
      if (p.sweepBurst && !p.dead) {
        const sb = p.sweepBurst;
        sb.tick -= DT;
        while (sb.tick <= 0 && sb.left > 0) {
          sb.tick += sb.iv;
          sb.left--;
          fireSweepBurst(m, p, w, sb.base);
        }
        if (sb.left <= 0) p.sweepBurst = null;
      }
    } else if (ab) {
      const ivTicks = Math.max(1, Math.round((ab.interval || 0.15) / DT));
      if (p.abilityQueue > 0) {
        p.abilityTick--;
        if (p.abilityTick <= 0) {
          p.abilityTick = ivTicks;
          p.abilityQueue--;
          p.aimVec = aimUnit(p, inp); // 每列发射前实时瞄准：E持续瞄向鼠标方向；冰冻只封锁新攻击，进行中的弹幕不暂停
          fireAbilityColumn(m, p, ab);
        }
      }
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        p.abilityCd = ab.cooldown || 10;
        p.aimVec = aimUnit(p, inp);
        p.abilityQueue = Math.max(1, (ab.columns || 4) - 1);
        p.abilityTick = ivTicks;
        fireAbilityColumn(m, p, ab); // 第1列立即
        // 强化E（Q新星赋予）：额外在上下10~60°各射出1发子弹（共12发，1200伤害/200%），消耗一次
        if (p.eEmpowered && w.ult && w.ult.kind === 'nova') {
          p.eEmpowered = false;
          fireEmpoweredVolleys(m, p, w.ult);
        }
      }
    }

    // Q大招：普攻或E命中积攒充能，充能>2点可释放；消耗全部充能，准心追踪delay秒后结算 层数*3500-1000 伤害，无冷却
    const qPressed = inp.q && !p.prev.q;
    if (qPressed) p.qBuf = 0.12;
    p.qBuf = Math.max(0, p.qBuf - DT);
    const ult = w.ult;
    if (m.phase === 'fight') p.qCd = Math.max(0, (p.qCd || 0) - DT); // 樱桃新星：冷却15秒，战斗阶段才计时（开局startCd冻结至战斗开始）
    if (ult && ult.kind === 'dronstate') {
      // Q魔力共鸣（魔法猫尾草）：冷却15秒，进入6秒特殊状态；期间任何攻击每命中敌人4次召唤一架僚机
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen) { // 完全冰冻中不能攻击
        p.qBuf = 0;
        p.qCd = ult.cooldown || 15;
        p.drs = ult.stateDur || 8;
        p.dronHits = 0;
        m.fx.push({ t: 'muzzle', x: p.x, y: p.y - 34.75, dir: 0 });
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'selfblast') {
      // Q毁灭菇自爆：立即在自身处释放[毁灭菇爆炸]，并进入8秒特殊状态（无法普攻、E冷却降为2.5秒）；冷却16秒
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen) { // 完全冰冻中不能攻击
        p.qBuf = 0;
        p.qCd = ult.cooldown || 16;
        doomBlast(m, p.x, p.y - 34.75, p.i);
        p.doomState = ult.stateDur || 8;
        p.abilityCd = 0;          // 下一次E无CD：立即刷新E冷却，可马上施放
        p.burstLeft = 0;
        p.shootBuf = 0; // 特殊状态中无法普攻
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'nova') {
      // 樱桃新星：360°均匀散射10发樱桃子弹（900伤害/150%）；随后立即刷新E冷却，下一次E为强化E（上下各角度1发共12发，1200/200%）
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen) { // 完全冰冻中不能攻击
        p.qBuf = 0;
        p.qCd = ult.cooldown || 15;
        const n = ult.novaCount || 20;
        const sx = p.x, sy = p.y - RING_R;
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2;
          m.bullets.push({
            x: sx, y: sy,
            vx: Math.cos(ang) * BULLET_SPEED, vy: Math.sin(ang) * BULLET_SPEED,
            owner: p.i, life: 1.25, dmg: ult.novaDmg || 900, bt: ult.bt, r: 0,
          });
        }
        m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: 0 });
        p.abilityCd = 0;      // 立即刷新E冷却
        p.eEmpowered = true;  // 下一次E为强化E
      }
    } else if (ult && ult.kind === 'spruceQ') {
      // Q永冻霜叶（究极杉叶）：冷却20秒，发射一发存在15秒全程追踪的杉叶子弹
      // 接触不消失，接触时每0.1秒60伤害+5冻结值，为自身+5能量
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen) { // 完全冰冻中不能攻击
        p.qBuf = 0;
        p.qCd = ult.cooldown || 20;
        const foe = m.players[1 - p.i];
        const sx = p.x, sy = p.y - RING_R;
        let vx = p.facing * BULLET_SPEED, vy = 0;
        if (foe && !foe.dead) {
          const dx = foe.x - sx, dy = (foe.y - 31.5) - sy;
          const l = Math.hypot(dx, dy) || 1;
          vx = (dx / l) * BULLET_SPEED; vy = (dy / l) * BULLET_SPEED; // 出膛直指敌人（全程追踪）
        }
        m.bullets.push({
          x: sx, y: sy, vx, vy,
          owner: p.i, life: ult.life || 15, dmg: ult.tickDmg || 60, bt: ult.bt,
          r: 0, tick: ult.tick || 0.1, trackAlways: true, freezeAdd: 5, energyAdd: 5,
          cr: SPRUCE_TICK_CR, tickT: 0,
        });
        m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: 0 });
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'starmeteor') {
      // Q杨桃流星：冷却20秒，向鼠标位置砸下750px流星（正上方900px处坠下，落地前旋转）
      // 落地对375px内敌人1800伤害，并向360°每10°散射4颗星弹（直线，150伤害）
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen) { // 完全冰冻中不能攻击
        p.qBuf = 0;
        p.qCd = ult.cooldown || 20;
        const tx = Number.isFinite(inp.mx) ? clamp(inp.mx, 0, ARENA.w) : clamp(p.x + p.facing * 600, 0, ARENA.w);
        const ty = Number.isFinite(inp.my) ? clamp(inp.my, 100, ARENA.ground) : Math.min(p.y, ARENA.ground - 100);
        m.bullets.push({
          x: tx, y: ty - METEOR_DROP_H,
          vx: 0, vy: METEOR_FALL_SPEED,
          owner: p.i, life: 99, dmg: 0, bt: ult.bt, r: 0,
          sz: ult.size || 750,
          meteor: true, landY: ty,
          blastR: ult.blastR || 375, blastDmg: ult.blastDmg || 1800,
          rays: ult.rays || 36, perRay: ult.perRay || 4, scatterDmg: ult.scatterDmg || 150, sbt: ult.bt,
        });
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'sweepq') {
      // Q水晶风暴（究极仙人掌）：冷却30秒，相当于4秒内发动2次E的扫射（当前波结束后立即发动第二波并重新捕捉鼠标方向）
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen) { // 完全冰冻中不能施放
        p.qBuf = 0;
        p.qCd = ult.cooldown || 20;
        p.sweepQ = buildSweep(ult.duration || 1, inp, p); // Q独立槽位：不覆盖进行中的E扫射
        p.qWaves = 1; // 剩余波数：当前波打完后自动开始第二波
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'bigshot') {
      // Q重型橄榄弹（究极黑橄榄）：冷却16秒，向鼠标方向发射5倍大子弹（300伤害，【击退子弹】击退点200）；
      // 可命中同一敌人最多5次（穿透），消失时向360°内每10°散射4颗小橄榄弹（各80伤害/击退50）
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen) { // 完全冰冻中不能施放
        p.qBuf = 0;
        p.qCd = ult.cooldown || 16;
        const sx = p.x, sy = p.y - RING_R;
        let vx = p.facing * BULLET_SPEED, vy = 0;
        if (Number.isFinite(inp.mx) && Number.isFinite(inp.my)) {
          const dx = inp.mx - sx, dy = inp.my - sy, l = Math.hypot(dx, dy) || 1;
          vx = (dx / l) * BULLET_SPEED; vy = (dy / l) * BULLET_SPEED; // 直指鼠标方向
        }
        m.bullets.push({
          x: sx, y: sy, vx, vy,
          owner: p.i, life: ult.life || 3, dmg: ult.dmg || 300, bt: ult.bt, r: 61.25, sz: ult.size || 122.5,
          pierce: ult.pierce || 5,  // 可攻击敌人5次：命中后不消失，剩余命中次数
          hitT: 0,                  // 命中冷却：防止同一敌人在判定框内连续多帧重复结算
          knock: ult.knock || 200,  // 【击退子弹】击退点200
          scRays: ult.scRays || 36, scPer: ult.scPer || 4, scDmg: ult.scDmg || 80, scBt: ult.scbt, scKnock: ult.scKnock || 50,
        });
        m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: 0 });
        p.kick = 1;
      }
    } else if (p.qBuf > 0 && ult && p.qCharges >= ult.minCharges && p.qLockT <= 0 && p.qLockAnim <= 0 && !frozen) { // 完全冰冻中不能攻击
      p.qBuf = 0;
      const foe = m.players[1 - p.i];
      if (foe && !foe.dead) {
        p.qDmg = p.qCharges * ult.dmgPerCharge + ult.offset; // 充能层数*3500-1000
        p.qCharges = 0;
        p.qLockT = ult.delay || 1; // 准心追踪，动画与强化E一致
        p.qLockAnim = 0;
      }
    }
    // 究极仙人掌：扫射进行中——冻结不暂停进行中的弹幕，死亡即终止；Q第二波在当前波结束后立即发动
    // 究极仙人掌：E/Q扫射独立槽位各自推进（Q不会覆盖进行中的E）——冻结不暂停进行中的弹幕，死亡即终止
    for (const sweepKey of ['sweepE', 'sweepQ']) {
      const sw = p[sweepKey];
      if (!sw || p.dead) continue;
      sw.tick -= DT;
      while (sw.tick <= 0 && sw.idx < SWEEP_ANGLES.length) {
        fireSweepShot(m, p, w, sw);
        sw.idx++;
        sw.tick += sw.iv;
      }
      if (sw.idx >= SWEEP_ANGLES.length) {
        p[sweepKey] = null;
        if (sweepKey === 'sweepQ' && p.qWaves > 0) { // Q第二波：重新捕捉鼠标方向
          p.qWaves--;
          p.sweepQ = buildSweep((w.ult && w.ult.duration) || 1, inp, p);
        }
      }
    }
    if (p.qLockT > 0) {
      p.qLockT -= DT;
      if (p.qLockT <= 0) { p.qLockT = 0; p.qLockAnim = 0.4; } // 0.18s放大 + 0.22s缩小
    } else if (p.qLockAnim > 0) {
      p.qLockAnim -= DT;
      if (p.qLockAnim <= 0) {
        p.qLockAnim = 0;
        const foe = m.players[1 - p.i];
        if (foe && !foe.dead && p.qDmg > 0) {
          dealDamage(m, foe, p.qDmg); // 应用受伤减免
          cattailHit(m, p);
          foe.hurtTimer = 0.11;
          m.fx.push({ t: 'lockhit', x: foe.x, y: foe.y - 34.75, dir: 0 });
          m.fx.push({ t: 'lockbig', x: foe.x, y: foe.y - 34.75, dir: 0 });
        }
        p.qDmg = 0;
      }
    }
  }

  // 杨桃磁场：生效期间敌人在自身周围600px内每0.1秒受20伤害（磁场随自身移动；伤害取技能配置tickDmg）
  if (p.magT > 0) {
    p.magT -= DT;
    p.magTick -= DT;
    if (p.magTick <= 0) {
      p.magTick += 0.1; // 余量累加：抵消DT浮点漂移，保证精确每0.1秒一跳
      const foe2 = m.players[1 - p.i];
      if (foe2 && !foe2.dead) {
        const cx = p.x, cy = p.y - 34.75;
        const nx = Math.max(foe2.x - PW, Math.min(cx, foe2.x + PW));
        const ny = Math.max(foe2.y - PH, Math.min(cy, foe2.y));
        const dx = cx - nx, dy = cy - ny;
        const mr = p.magR || 600;
        if (dx * dx + dy * dy <= mr * mr) {
          const magDmg = (w.ability && w.ability.tickDmg) || 20;
          dealDamage(m, foe2, magDmg); // 应用受伤减免
          cattailHit(m, p);
          foe2.hurtTimer = 0.06;
          m.fx.push({ t: 'magtick', x: foe2.x, y: foe2.y - 34.75, dir: 0 });
        }
      }
    }
  }

  // animation state for the remote side / AI
  p.animState = !p.onGround ? (p.vy < 0 ? 'jump' : 'fall') : Math.abs(p.vx) > 40 ? 'run' : 'idle';
  p.lastInp = { mx: inp.mx, my: inp.my }; // 星弹0.3秒后按当前鼠标方向转向
  p.prev = { ...inp };
}

/** 木桩模式：记录一次对木桩造成的伤害（30秒滚动窗口统计用） */
function recordDummy(m: Match, target: Player, dmg: number) {
  if (m.dummyHits && target && target.dummy && dmg > 0) {
    m.dummyHits.push({ t: m.time || 0, dmg });
    if (m.dummyHits.length > 6000) m.dummyHits = m.dummyHits.filter((h) => h.t >= (m.time || 0) - 31);
  }
}

/** 统一伤害结算：应用受伤减免（究极黑橄榄E期间 dmgRed=0.5 → 实际伤害×50%），并记录木桩统计。
 * 所有对敌人的直接伤害都应经此函数（击退为位移不在此列）。 */
function dealDamage(m: Match, target: Player, dmg: number) {
  const real = Math.max(0, Math.round(dmg * (target.dmgRed || 1)));
  target.hp = Math.max(0, target.hp - real);
  recordDummy(m, target, real);
  return real;
}

/** 【击退子弹】：把敌人沿子弹移动方向（水平分量）推动 knock 像素；推入地面/平台体则上浮到表面 */
function applyKnock(p: Player, b: Bullet) {
  if (!b.knock || p.dummy) return;
  const dir = Math.sign(b.vx) || 1;
  p.x = clamp(p.x + dir * b.knock, PW, ARENA.w - PW);
  for (const pl of PLATFORMS) {
    if (p.x + PW > pl.x && p.x - PW < pl.x + pl.w && p.y > pl.y + 0.01 && p.y - PH < pl.y + pl.h) {
      p.y = pl.y; // 卡入平台体：上浮到平台顶面
      p.vy = Math.min(p.vy, 0);
      p.onGround = true;
      break;
    }
  }
}

/** 大子弹消失散射（究极黑橄榄Q）：360°内每10°共36方向、每方向4颗（沿射线错开24px），直线飞行的小橄榄弹 */
function scatterOnDeath(m: Match, b: Bullet) {
  const n = b.scRays || 36, per = b.scPer || 4;
  for (let a = 0; a < n; a++) {
    const ang = (a / n) * Math.PI * 2;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    for (let k = 0; k < per; k++) {
      m.bullets.push({
        x: b.x + ux * (k * 24), y: b.y + uy * (k * 24),
        vx: ux * BULLET_SPEED, vy: uy * BULLET_SPEED,
        owner: b.owner, life: 1.25, dmg: b.scDmg || 80, bt: b.scBt, r: 0,
        knock: b.scKnock || 50, // 散射小弹同为【击退子弹】（击退点50）
      });
    }
  }
  m.fx.push({ t: 'starmeteor', x: b.x, y: b.y, dir: 0 }); // 复用流星落地冲击环特效（蓝白环）
}

/* ---------------- 魔法猫尾草：僚机 ---------------- */
/** 召唤僚机：从召唤者头顶上方200像素处生成，降落到角色高度后跟随并水平射击，持续 life 秒 */
function summonDrone(m: Match, p: Player, life: number) {
  if (!m.drones) m.drones = [];
  if (m.drones.length >= 8) return; // 并发上限：僚机最多同时8架
  m.drones.push({
    ow: p.i,
    x: p.x,
    y: p.y - 34.75 - 200, // 头顶上方200像素
    state: 'fall',
    fireT: 0.15, // 首轮齐射计时（0.15秒一轮）
    life: life || 5, // 僚机持续5秒
    dir: p.facing || 1, // 攻击方向（跟随主人移动趋势，随齐射更新；贴图与悬停侧同步）
  });
  m.fx.push({ t: 'muzzle', x: p.x, y: p.y - 34.75 - 160, dir: 0 });
}

/** 僚机一轮齐射：向主人鼠标指针方向发射一列三个（垂直于弹道方向排列，间距26px），可斜向；弹速150%，伤害160 */
function fireDroneColumn(m: Match, d: any, ow: any) {
  const li = ow.lastInp || {};
  let ux, uy; // 单位弹道方向
  if (Number.isFinite(li.mx) && Number.isFinite(li.my)) {
    const dx = li.mx - d.x, dy = li.my - d.y;
    const len = Math.hypot(dx, dy) || 1;
    ux = dx / len; uy = dy / len;                 // 指向鼠标指针（AI的mx为预测敌位，同样适用）
  } else {
    ux = ow.facing || 1; uy = 0;                  // 无鼠标输入时水平朝向兜底
  }
  d.dir = Math.sign(ux) || d.dir || 1;            // 僚机贴图朝向/悬停侧随攻击方向（取横向分量）
  const sp = BULLET_SPEED * 1.5;                  // 普通子弹速度150%
  const bt = Math.max(0, BULLET_TYPES.indexOf('cattail'));
  const px = -uy, py = ux;                        // 垂直于弹道方向的排列轴（保持"一列三个"）
  for (let k = -1; k <= 1; k++) {
    m.bullets.push({
      x: d.x + px * 26 * k, y: d.y + py * 26 * k,
      vx: ux * sp, vy: uy * sp,
      owner: d.ow, life: 1.25, dmg: 160, bt, r: 12,
      fromDrone: true, // 僚机子弹：命中不计入Q召唤计数
    });
  }
  m.fx.push({ t: 'muzzle', x: d.x, y: d.y, dir: d.dir });
}

/** 僚机更新：降落→跟随→每0.15秒齐射一列三发；主人冻结/死亡时不射击；寿命到消散 */
function stepDrones(m: Match) {
  if (!m.drones || !m.drones.length) return;
  for (let i = m.drones.length - 1; i >= 0; i--) {
    const d = m.drones[i];
    const ow = m.players[d.ow];
    d.life -= DT;
    if (d.life <= 0 || !ow || ow.dead) { m.drones.splice(i, 1); continue; }
    const ty = Math.max(60, Math.min(ARENA.h - 60, ow.y - 34.75 - 6)); // 角色高度处（略高于身体中心，纵向夹紧）
    if (d.state === 'fall') {
      d.y += 360 * DT; // 降落约0.55秒
      d.x += (Math.max(40, Math.min(ARENA.w - 40, ow.x)) - d.x) * Math.min(1, 6 * DT);
      if (d.y >= ty) { d.state = 'hover'; d.fireT = 0.15; }
    } else {
      // 跟随：悬停在攻击方向一侧（随移动趋势同步）；贴墙时夹紧在场景内，避免僚机越界导致子弹出膛即被清除
      const tx = Math.max(40, Math.min(ARENA.w - 40, ow.x + (d.dir || ow.facing || 1) * 52));
      d.x += (tx - d.x) * Math.min(1, 8 * DT);
      d.y += (ty - d.y) * Math.min(1, 8 * DT);
      d.fireT -= DT;
      if (d.fireT <= 0) {
        // 僚机是自主单位：主人被完全冰冻时依然攻击（仅主人死亡/僚机寿命到期才停止）
        fireDroneColumn(m, d, ow);
        d.fireT += 0.15;
      }
    }
  }
}

/** 猫尾草Q特殊状态：命中计数，每满4次召唤一架僚机（主人的攻击命中计入；僚机自身的子弹不计，防止"弹生僚机"正反馈无限增殖） */
function cattailHit(m: Match, owner: any, src?: any) {
  if (!owner || !(owner.drs > 0)) return;
  if (src && src.fromDrone) return; // 僚机子弹命中不计入召唤计数
  owner.dronHits = (owner.dronHits || 0) + 1;
  if (owner.dronHits >= 3) { // 命中3次即召唤
    owner.dronHits = 0;
    summonDrone(m, owner, 5);
  }
}

function stepBullets(m: Match) {
  for (let i = m.bullets.length - 1; i >= 0; i--) {
    const b = m.bullets[i];
    b.life -= DT;
    const br = b.r || 0;
    let dead = b.life <= 0;

    // 杨桃流星：正上方坠下（旋转由渲染层处理），落地触发范围伤害+144星弹散射；下落途中不与敌人碰撞
    if (b.meteor) {
      b.y += b.vy * DT;
      if (b.y >= b.landY) {
        starMeteorBlast(m, b.x, b.landY, b.owner, b);
        dead = true;
      }
      if (dead) m.bullets.splice(i, 1);
      continue;
    }

    // 究极杨桃星弹制导：【追踪子弹】150像素索敌（普攻星弹与流星散射弹均适用）；
    // 普攻星弹另有两段速度：0.5倍弹速飞0.3秒→指向主人当前鼠标方向并加速（aimSpdMul倍弹速）
    if (b.phaseT != null || b.track) {
      const foeS = m.players[1 - b.owner];
      let sp;
      if (b.phaseT != null) {
        b.phaseT -= DT;
        sp = (b.phaseT > 0 ? BULLET_SPEED * 0.5 : b.aimSpd);
      } else {
        sp = Math.hypot(b.vx, b.vy) || BULLET_SPEED; // 散射弹：无两段制，追踪时保持原弹速
      }
      let homing = false;
      // 追踪：150像素索敌；究极杨桃磁场联动（b.basic 普攻星弹）：敌人在主人磁场内时全图追踪（无视距离），
      // 但先散射0.3秒（phaseT阶段保持扇形直线，否则5发出生即重叠），之后才转全图追踪
      if (b.track && foeS && !foeS.dead) {
        const dc = Math.hypot(b.x - foeS.x, b.y - (foeS.y - 31.5));
        const ow = m.players[b.owner];
        const foeInField = !!(b.basic && ow && (ow.magT || 0) > 0
          && (b.phaseT == null || b.phaseT <= 0) // 散射期（phaseT>0）不追踪；散射0.3秒结束后变为全图追踪
          && Math.hypot(foeS.x - ow.x, foeS.y - ow.y) <= (ow.magR || 600));
        if (foeInField || dc <= SPRUCE_TRACK_R) {
          const dx = foeS.x - b.x, dy = (foeS.y - 31.5) - b.y, l = Math.hypot(dx, dy) || 1;
          b.vx = (dx / l) * sp; b.vy = (dy / l) * sp;
          homing = true;
        }
      }
      if (b.phaseT != null && !b.aimed && b.phaseT <= 0) {
        b.aimed = true; // 0.3秒到：指向主人当前鼠标方向并加速（若正在索敌则保持追踪方向）
        if (!homing) {
          const ow = m.players[b.owner];
          const mx = ow && ow.lastInp && Number.isFinite(ow.lastInp.mx) ? ow.lastInp.mx : null;
          const my = ow && ow.lastInp && Number.isFinite(ow.lastInp.my) ? ow.lastInp.my : null;
          if (mx != null) {
            const dx = mx - b.x, dy = my - b.y, l = Math.hypot(dx, dy) || 1;
            b.vx = (dx / l) * b.aimSpd; b.vy = (dy / l) * b.aimSpd;
          } else {
            const cur = Math.hypot(b.vx, b.vy) || 1;
            b.vx = (b.vx / cur) * b.aimSpd; b.vy = (b.vy / cur) * b.aimSpd;
          }
        }
      }
    }

    // 究极杉叶追踪子弹：接触不消失，接触时每0.1秒结算一次（伤害+冻结值+能量）；
    // track：自身半径75像素内有敌人则转向追踪；trackAlways：全程追踪（Q）
    if (b.tick) {
      b.tickT = Math.max(0, (b.tickT || 0) - DT);
      const foe = m.players[1 - b.owner];
      const sp = Math.hypot(b.vx, b.vy) || BULLET_SPEED;
      if (foe && !foe.dead) {
        const cx = foe.x, cy = foe.y - 31.5; // 判定框中心
        const dc = Math.hypot(b.x - cx, b.y - cy);
        if (b.trackAlways || dc <= SPRUCE_TRACK_R) {
          const dx = cx - b.x, dy = cy - b.y, l = Math.hypot(dx, dy) || 1;
          b.vx = (dx / l) * sp; b.vy = (dy / l) * sp; // 弹速不变，方向指向敌人
        }
        const cr = b.cr || SPRUCE_TICK_CR;
        const nx = Math.max(foe.x - PW, Math.min(b.x, foe.x + PW));
        const ny = Math.max(foe.y - PH, Math.min(b.y, foe.y));
        const ddx = b.x - nx, ddy = b.y - ny;
        if (ddx * ddx + ddy * ddy <= cr * cr && b.tickT <= 0) {
          b.tickT += b.tick; // 余量累加：抵消DT浮点漂移，保证精确每0.1秒一跳
          dealDamage(m, foe, b.dmg); // 应用受伤减免
          cattailHit(m, m.players[b.owner], b);
          foe.hurtTimer = 0.06;
          foe.fz = (foe.fz || 0) + (b.freezeAdd || 5); // 每0.1秒+5冻结值
          if (foe.fz > (foe.fzCrit || 500) && foe.fzT <= 0) {
            foe.fzT = FREEZE_DUR;      // 超过冻结临界：冻结3秒
            foe.fzCrit = (foe.fzCrit || 500) + 100; // 每【冻结】一次临界+100
          }
          const owner = m.players[b.owner];
          if (owner) owner.energy = (owner.energy || 0) + (b.energyAdd || 5); // 为自身+5能量
          m.fx.push({ t: 'hit', x: b.x, y: b.y, dir: Math.sign(b.vx) || 0 });
        }
      }
      b.x += b.vx * DT; // 980px/s单步位移16.3px，小于判定框半宽，无需分段
      b.y += b.vy * DT;
      dead = dead || b.x < -60 - br || b.x > ARENA.w + 60 + br
        || b.y < -80 - br || b.y > ARENA.h + 80 + br
        || b.y >= ARENA.ground; // 打到地面/出界消失（寿命3秒/15秒自然到期）
      if (dead) m.bullets.splice(i, 1);
      continue;
    }

    if (!dead) {
      // 高速弹分段推进：每段位移不超过22px（小于判定框半宽24），确保3920px/s也不会穿透
      const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy || 0) * DT) / 22));
      for (let k = 0; k < n && !dead; k++) {
        b.x += (b.vx * DT) / n;
        b.y += ((b.vy || 0) * DT) / n;
        dead = b.x < -60 - br || b.x > ARENA.w + 60 + br
          || b.y < -80 - br || b.y > ARENA.h + 80 + br
          || b.y >= ARENA.ground; // 子弹打到地面消失（平台不拦截，直接穿过）；毁灭菇弹落地面时于该处触发爆炸
        if (dead) break;
        // 穿透弹命中冷却（究极黑橄榄大子弹）：hitT>0 期间不再结算命中，防止同一敌人在判定框内连续多帧重复触发
        if ((b.hitT || 0) > 0) b.hitT -= DT / n; // 分段推进按比例递减
        for (const p of m.players) {
          if (p.dead || p.i === b.owner) continue;
          if ((b.hitT || 0) > 0) break; // 命中冷却中：跳过全部敌人判定
          if (b.x + br > p.x - PW && b.x - br < p.x + PW && b.y + br > p.y - PH && b.y - br < p.y) {
            if (b.shell) {
              // 毁灭菇弹：命中造成1800伤害（同普通命中：击退+受击闪白），并触发[毁灭菇爆炸]
              dealDamage(m, p, b.dmg); // 应用受伤减免并记录木桩统计
              cattailHit(m, m.players[b.owner], b);
              p.hurtTimer = 0.11;
              if (!p.dummy) { p.vx += Math.sign(b.vx) * 60; p.vy = Math.min(p.vy, -140); } // 木桩不移动：免击退
              m.fx.push({ t: 'hit', x: b.x, y: b.y, dir: Math.sign(b.vx) });
              doomBlast(m, b.x, b.y, b.owner);
              b.shell = false;
            } else {
              // 究极杨桃磁场联动：普攻弹（basic）命中时，若敌人在自身磁场内则伤害×3
              let hitDmg = b.dmg;
              const ow0 = m.players[b.owner];
              if (b.basic && ow0 && (ow0.magT || 0) > 0) {
                const mr = ow0.magR || 600;
                if (Math.hypot(p.x - ow0.x, p.y - ow0.y) <= mr) hitDmg = b.dmg * 3;
              }
              dealDamage(m, p, hitDmg); // 应用受伤减免并记录木桩统计
              cattailHit(m, m.players[b.owner], b);
              p.hurtTimer = 0.11;
              // 【击退子弹】：把敌人沿子弹移动方向推动 knock 像素；其余子弹保持原有冲量反馈
              if (b.knock) applyKnock(p, b);
              else if (!p.dummy) { p.vx += Math.sign(b.vx) * 60; p.vy = Math.min(p.vy, -140); } // 木桩不移动：免击退
              if (b.freezeAdd) { // 一次性弹附加冻结值（究极仙人掌水晶尖刺：每发+50）
                p.fz = (p.fz || 0) + b.freezeAdd;
                if (p.fz > (p.fzCrit || 500) && p.fzT <= 0) {
                  p.fzT = FREEZE_DUR;                  // 超过冻结临界：冻结1.5秒
                  p.fzCrit = (p.fzCrit || 500) + 100;  // 每【冻结】一次临界+100
                }
              }
              const owner = m.players[b.owner];
              if (owner && owner.qCharges !== undefined) owner.qCharges++; // 普攻命中积攒1点Q充能（无上限）
              m.fx.push({ t: 'hit', x: b.x, y: b.y, dir: Math.sign(b.vx) });
            }
            // 穿透弹（究极黑橄榄大子弹）：命中后不消失，剩余次数-1；次数耗尽才消失
            if (b.pierce != null) {
              b.pierce--;
              b.hitT = 0.12; // 命中冷却：跳过判定框内的连续帧
              if (b.pierce <= 0) dead = true;
            } else {
              dead = true;
            }
            break;
          }
        }
      }
    }
    if (dead) {
      if (b.shell) doomBlast(m, Math.max(0, Math.min(ARENA.w, b.x)), Math.max(0, Math.min(ARENA.h, b.y)), b.owner); // 弹道消失（寿命/出界）也触发
      if (b.scBt) scatterOnDeath(m, b); // 消失散射（究极黑橄榄Q大子弹：寿命到期/出界/命中5次耗尽）
      m.bullets.splice(i, 1);
    }
  }
}

/** [毁灭菇爆炸]：半径400内对敌人造成1800伤害；视觉由 fx 'doomblast' 渲染（爆炸云图+半透明淡紫覆盖圈） */
function doomBlast(m: Match, x: number, y: number, owner: number) {
  const R = 400, DMG = 1800;
  for (const p of m.players) {
    if (p.i === owner || p.dead) continue;
    // 圆与敌人判定框相交：圆心到判定框最近点距离 ≤ R
    const cx = Math.max(p.x - PW, Math.min(x, p.x + PW));
    const cy = Math.max(p.y - PH, Math.min(y, p.y));
    const dx = x - cx, dy = y - cy;
    if (dx * dx + dy * dy <= R * R) {
      dealDamage(m, p, DMG); // 应用受伤减免
      cattailHit(m, m.players[owner]);
      p.hurtTimer = 0.11;
      m.fx.push({ t: 'hit', x: p.x, y: p.y - 34.75, dir: Math.sign(p.x - x) || 0 });
    }
  }
  m.fx.push({ t: 'doomblast', x, y, dir: 0 });
}

/** [杨桃流星]：落地时对375px内敌人1800伤害，并向360°每10°散射4颗星弹（直线，150伤害） */
function starMeteorBlast(m: Match, x: number, y: number, owner: number, b: Bullet) {
  for (const p of m.players) {
    if (p.i === owner || p.dead) continue;
    const cx = Math.max(p.x - PW, Math.min(x, p.x + PW));
    const cy = Math.max(p.y - PH, Math.min(y, p.y));
    const dx = x - cx, dy = y - cy;
    if (dx * dx + dy * dy <= b.blastR * b.blastR) {
      dealDamage(m, p, b.blastDmg); // 应用受伤减免
      cattailHit(m, m.players[b.owner], b);
      p.hurtTimer = 0.11;
      m.fx.push({ t: 'hit', x: p.x, y: p.y - 34.75, dir: Math.sign(p.x - x) || 0 });
    }
  }
  m.fx.push({ t: 'starmeteor', x, y, dir: 0 });
  // 360°内每10°共36个方向，每方向散射4颗（沿射线依次错开24px），只会直线移动
  const n = b.rays || 36, per = b.perRay || 4;
  for (let a = 0; a < n; a++) {
    const ang = (a / n) * Math.PI * 2;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    for (let k = 0; k < per; k++) {
      m.bullets.push({
        x: x + ux * (k * 24), y: y + uy * (k * 24),
        vx: ux * BULLET_SPEED, vy: uy * BULLET_SPEED,
        owner, life: 1.25, dmg: b.scatterDmg || 150, bt: b.sbt, r: STAR_CR, sz: 36.75,
        track: true, // 【追踪子弹】：150像素内有敌人则追踪
      });
    }
  }
}

function checkRoundEnd(m: Match) {
  if (m.phase !== 'fight') return;
  const [a, b] = m.players;
  const aDown = (a.hp <= 0 || a.dead) && !a.dummy; // 木桩无限血：永不判定倒下
  const bDown = (b.hp <= 0 || b.dead) && !b.dummy;
  if (aDown || bDown) {
    const winner = aDown && bDown ? (a.hp === b.hp ? -1 : (a.hp > b.hp ? 0 : 1)) : (aDown ? 1 : 0);
    if (winner >= 0) {
      m.scores[winner]++;
      m.winner = winner;
      m.players[1 - winner].dead = true;
      m.fx.push({ t: 'ko', x: m.players[1 - winner].x, y: m.players[1 - winner].y, dir: winner === 0 ? 1 : -1 });
    }
    m.phase = 'roundEnd';
    m.phaseTimer = 2.6;
  }
}

/** Compact snapshot for the remote player. */
export function snapshot(m: Match) {
  return {
    t: 'snap',
    tick: m.tick,
    phase: m.phase,
    round: m.round,
    scores: m.scores,
    cd: m.countdown,
    p: m.players.map((p) => ({
      x: Math.round(p.x), y: Math.round(p.y),
      vx: Math.round(p.vx), vy: Math.round(p.vy),
      hp: p.hp, sm: Math.round(p.stam), f: p.facing, og: p.onGround ? 1 : 0,
      inv: p.hurtTimer > 0 ? 1 : 0, k: Math.round(p.kick * 100) / 100,
      e: Math.round(p.abilityCd * 10) / 10,
      qd: Math.round((p.qCd || 0) * 10) / 10, // Q冷却（樱桃新星）；狙击充能型Q仍走 qc
      lk: Math.round((p.lockT || 0) * 100) / 100, la: Math.round((p.lockAnim || 0) * 100) / 100,
      qk: Math.round((p.qLockT || 0) * 100) / 100, qa: Math.round((p.qLockAnim || 0) * 100) / 100,
      qc: Math.round(p.qCharges || 0),
      ds: Math.round((p.doomState || 0) * 10) / 10, // 毁灭菇特殊状态剩余时间
      fz: Math.round(p.fz || 0), // 冻结值（究极杉叶）
      fzn: Math.round((p.fzT || 0) * 10) / 10, // 完全冰冻剩余秒数
      en: Math.round(p.energy || 0), // 能量
      mg: Math.round((p.magT || 0) * 10) / 10, // 杨桃磁场剩余秒数
      fzc: Math.round(p.fzCrit || 0), // 冻结临界
      mr: Math.round(p.magR || 0), // 磁场半径
      d: p.dead ? 1 : 0, st: p.animState,
      dm: p.dummy ? 1 : 0, // 木桩标记
      drn: Math.round((p.drs || 0) * 10) / 10, // 猫尾草Q特殊状态剩余秒数
    })),
    b: m.bullets.map((b) => [Math.round(b.x), Math.round(b.y), Math.round(b.vx), Math.round(b.vy), b.owner, b.bt, Math.round(b.sz || 0)]),
    dr: (m.drones || []).map((d) => [Math.round(d.x), Math.round(d.y), d.ow, d.dir || (m.players[d.ow] ? m.players[d.ow].facing : 1)]), // 僚机 [x, y, 主人索引, 攻击方向（随移动趋势）]
    fx: m.fx.map((f) => [f.t, Math.round(f.x), Math.round(f.y), f.dir || 0]),
  };
}

/* ---------------- practice AI ---------------- */
export function aiInput(m, me) {
  const foe = m.players[1 - me.i];
  const dx = foe.x - me.x;
  const dy = foe.y - me.y;
  const inp: InputState = { left: false, right: false, jump: false, shoot: false, ability: false, q: false, dodge: false, mx: foe.x, my: foe.y - 34.75 };
  if (m.phase !== 'fight') return inp;
  // 斗蛐蛐按侧取难度；单人练习为CPU难度
  const cpuDiff = m.cpuDiffs ? m.cpuDiffs[me.i] : (me.i === 1 ? m.cpuDiff : null);

  // 移动：围绕"实时调整的理想距离"逼近或拉开（距离参数随时间平滑漂移）；持续同向移动2秒后向反方向移动
  const EDGE = 90;
  me.escapeT = Math.max(0, (me.escapeT || 0) - DT);
  const w = m.weapons[me.i];
  const aiCfg = (w && w.ai) || { prefDist: 340, prefRange: 110 };
  if (me.aiPref == null) { me.aiPref = aiCfg.prefDist; me.aiPrefGoal = aiCfg.prefDist; me.aiPrefTimer = 1; me.aiHoldLimit = 1 + Math.random() * 2; } // 首段持续1~3秒（随机）
  me.aiPrefTimer -= DT;
  if (me.aiPrefTimer <= 0) {
    me.aiPrefGoal = aiCfg.prefDist + (Math.random() * 2 - 1) * aiCfg.prefRange; // 重新随机抽样理想距离
    me.aiPrefTimer = 1; // 每秒调整一次距离参数（随机）
  }
  me.aiPref += (me.aiPrefGoal - me.aiPref) * Math.min(1, DT * 0.8); // 实时平滑调整
  // 移动决策：超出理想距离+5逼近、低于理想距离-5拉开（±5死区）
  let want = Math.abs(dx) > me.aiPref + 5 ? Math.sign(dx) : Math.abs(dx) < me.aiPref - 5 ? -Math.sign(dx) : 0;
  // 卡墙检测：x坐标持续1秒不变化则向随机方向移动0.3~0.7秒（随机）
  if (Math.abs(me.x - (me.aiStuckX != null ? me.aiStuckX : me.x)) > 2) {
    me.aiStuckX = me.x;
    me.aiStuckT = 0;
  } else {
    me.aiStuckT = (me.aiStuckT || 0) + DT;
    if (me.aiStuckT >= 1) {
      me.aiStuckT = 0;
      me.aiStuckX = me.x;
      me.aiFlipT = 0.3 + Math.random() * 0.4;   // 随机方向移动0.3~0.7秒（随机）
      me.aiFlipDir = Math.random() < 0.5 ? -1 : 1;
    }
  }
  // 持续向某方向移动1~3秒（随机）后，向反方向移动0.3~0.7秒（随机）；贴墙逃生优先级更高
  if (me.aiFlipT > 0) {
    me.aiFlipT -= DT;
    want = me.aiFlipDir;
  } else if (want !== 0 && want === me.aiHoldDir) {
    me.aiHoldT += DT;
    if (me.aiHoldT >= me.aiHoldLimit) {
      me.aiHoldT = 0;
      me.aiFlipT = 0.3 + Math.random() * 0.4;   // 反向移动0.3~0.7秒（随机）
      me.aiFlipDir = -want;
      me.aiHoldLimit = 1 + Math.random() * 2;   // 下次持续1~3秒（随机）
      want = me.aiFlipDir;
    }
  } else {
    me.aiHoldDir = want;
    me.aiHoldT = 0;
  }
  let edgeEscape = false;
  if (me.x < EDGE && want < 0) { edgeEscape = true; me.escapeT = 0.55; }
  if (me.x > ARENA.w - EDGE && want > 0) { edgeEscape = true; me.escapeT = 0.55; }
  if (me.escapeT > 0) want = me.x > ARENA.w / 2 ? -1 : 1; // 承诺期内持续向场内移动
  if (want > 0) inp.right = true;
  if (want < 0) inp.left = true;
  if (dy < -90 && me.onGround && Math.random() < 0.06) inp.jump = true;
  if (Math.random() < 0.035) inp.jump = true;
  if (edgeEscape && me.onGround) inp.jump = true; // 起跳跳出墙角

  // 普通CPU瞄准带±10°随机偏移、困难CPU带±5°随机偏移（每帧随机，开火瞬间采样即每次攻击独立偏移）；炼狱无干扰
  if (cpuDiff === 'normal' || cpuDiff === 'hard') {
    const th = (Math.random() * 2 - 1) * (cpuDiff === 'normal' ? Math.PI / 18 : Math.PI / 36); // ±10° / ±5°
    const sx = me.x, sy = me.y - 34.75;
    const adx = inp.mx - sx, ady = inp.my - sy;
    const cos = Math.cos(th), sin = Math.sin(th);
    inp.mx = sx + adx * cos - ady * sin;
    inp.my = sy + adx * sin + ady * cos;
  }

  // 炼狱CPU：根据子弹速度与敌人当前位置、速度和重力预判拦截点瞄准（含重力定点迭代求解）
  if (cpuDiff === 'inferno') {
    const sx = me.x, sy = me.y - 34.75;
    const sp = (w && w.speed) || BULLET_SPEED; // 该CPU自身子弹速度
    const tvx = foe.vx || 0, tvy = foe.vy || 0;
    const g = foe.onGround ? 0 : GRAVITY; // 敌人站在平台上/贴地时不受重力下坠，重力预判不生效
    // 敌人未来位置：x(t)=x0+vx·t（水平匀速）；y(t)=y0+vy·t+½·g·t²（竖直受重力，贴地为0）；
    // 落地后停在地面：竖直预测钳制到地面。定点迭代：t ← |预测点-枪口|/弹速，收敛极快（弹速远大于敌速）
    let t = Math.hypot(foe.x - sx, foe.y - 34.75 - sy) / sp;
    for (let k = 0; k < 6; k++) {
      let py = (foe.y - 34.75) + tvy * t + 0.5 * g * t * t;
      py = Math.min(py, 1720 - 34.75); // 敌人落地后不再下坠
      t = Math.hypot((foe.x + tvx * t) - sx, py - sy) / sp;
    }
    t = clamp(t, 0, 2.5); // 过长外推误差大，截断
    inp.mx = foe.x + tvx * t;
    inp.my = Math.min((foe.y - 34.75) + tvy * t + 0.5 * g * t * t, 1720 - 34.75);
  }

  // 视野：与玩家距离小于视野半径（约一屏）才算"看到"；移动不受影响，攻击受视野限制
  // 武器可经 ai.visionMul 调整视野倍率（狙击豌豆 1.3：视野950→1235，普攻判定范围同步扩大130%）
  const VIEW_R = 950 * ((aiCfg && aiCfg.visionMul) || 1);
  const canSee = Math.hypot(dx, dy) < VIEW_R;
  // 攻击：看到玩家才开火（脉冲式按下，兼容点射型武器的触发边沿）；出手前随机反应延迟
  me.shootDelay = Math.max(0, (me.shootDelay || 0) - DT);
  // 冻结期间不备射（否则持续按住的shoot丢失触发边沿，解冻后无法恢复普攻）
  const shootReady = canSee && me.fzT <= 0 && me.shootCd <= 0.05;
  if (!shootReady) {
    me.shootPend = false;
    me.shootDelay = 0;
  } else {
    if (!me.shootPend) { me.shootPend = true; me.shootDelay = cpuDelay(cpuDiff, 'shoot'); }
    if (me.shootDelay <= 0) inp.shoot = true;
  }
  // 技能：狙击锁定类（无视距离的直接伤害）不受视野限制；其余技能需看到玩家
  const ab = m.weapons && m.weapons[me.i];
  const kind = ab && ab.ability ? ab.ability.kind : null;
  // 施放前随机反应延迟：普通0.2~0.7s、困难0.1~0.4s、炼狱无
  me.abDelay = Math.max(0, (me.abDelay || 0) - DT);
  // E寒霜回涌（究极杉叶）：攒够300能量或血量低于40%且有能量时才施放（避免0能量空放浪费冷却）
  const healReady = kind === 'heal' && ((me.energy || 0) >= 300 || ((me.energy || 0) > 0 && me.hp < MAX_HP * 0.4));
  // 冻结期间不备射（同上，避免解冻后E永远施放不出）
  const abReady = ab && ab.ability && (canSee || kind === 'lock' || healReady) && me.abilityCd <= 0
    && (kind !== 'heal' || healReady) && me.fzT <= 0;
  if (!abReady) {
    me.abPend = false;
    me.abDelay = 0;
  } else {
    if (!me.abPend) { me.abPend = true; me.abDelay = cpuDelay(cpuDiff, 'ability'); }
    if (me.abDelay <= 0) inp.ability = true;
  }
  // Q大招：新星冷却好即备射；充能型充能足够即备射；出手前随机延迟：普通0.2~0.7s、困难0.2~0.5s、炼狱无
  me.qDelay = Math.max(0, (me.qDelay || 0) - DT);
  // Q备射条件：新星/永冻霜叶/杨桃流星/重型橄榄弹冷却好即备射；自爆型敌人进入爆炸半径(400)内；充能型充能足够
  // 冻结期间不备射（同上，避免解冻后Q永远施放不出）
  const qReady = ab && ab.ult && me.fzT <= 0 && (ab.ult.kind === 'nova' || ab.ult.kind === 'spruceQ' || ab.ult.kind === 'starmeteor' || ab.ult.kind === 'dronstate' || ab.ult.kind === 'sweepq' || ab.ult.kind === 'bigshot' ? (me.qCd || 0) <= 0
    : ab.ult.kind === 'selfblast' ? Math.hypot(dx, dy) < 380
    : me.qCharges >= ab.ult.minCharges);
  if (!qReady) {
    me.qPend = false;
    me.qDelay = 0;
  } else {
    if (!me.qPend) { me.qPend = true; me.qDelay = cpuDelay(cpuDiff, 'ult'); }
    if (me.qDelay <= 0) inp.q = true;
  }

  // ===== 子弹威胁躲避 =====
  // 威胁：敌方子弹未来1.2秒内将从60px内掠过
  me.dodgeCd = Math.max(0, (me.dodgeCd || 0) - DT);
  me.dodgeActT = Math.max(0, (me.dodgeActT || 0) - DT);
  me.dodgeDelay = Math.max(0, (me.dodgeDelay || 0) - DT);
  const VIEW = 800; // 屏幕可视半径（世界单位）：敌人或子弹距离超出则不触发躲避
  const threats: any[] = [];
  for (const b of m.bullets) {
    if (b.owner === me.i) continue;
    if (Math.hypot(b.x - me.x, b.y - me.y) > VIEW) continue; // 子弹超出屏幕范围：不视为威胁
    const ry = (me.y - 34.75) - b.y;
    const vv = b.vx * b.vx + b.vy * b.vy;
    if (vv < 1) continue;
    const t = ((me.x - b.x) * b.vx + ry * b.vy) / vv; // 最近逼近时刻
    if (t < 0 || t > 1.2) continue;
    const cy = b.y + b.vy * t;
    if (Math.hypot(b.x + b.vx * t - me.x, cy - (me.y - 34.75)) < 60) {
      threats.push({ t, bx: b.x, by: b.y, bvx: b.vx, bvy: b.vy });
    }
  }
  // 炼狱：额外将"即将发射的子弹"纳入威胁——敌枪口指向我的直线，以敌弹速外推为虚拟来袭弹
  if (cpuDiff === 'inferno' && Math.hypot(foe.x - me.x, foe.y - me.y) <= VIEW) {
    const foew = m.weapons[foe.i];
    const esp = (foew && foew.speed) || BULLET_SPEED;
    const ox = foe.x, oy = foe.y - 34.75;
    const vdx = me.x - ox, vdy = (me.y - 34.75) - oy;
    const vl = Math.hypot(vdx, vdy) || 1;
    threats.push({ t: vl / esp, bx: ox, by: oy, bvx: (vdx / vl) * esp, bvy: (vdy / vl) * esp });
  }
  if (threats.length) {
    // 躲避反应延迟（统一闪避延迟表）：普通0.1~0.4s、困难0.1~0.3s、炼狱0（立即规划并执行）
    if (me.dodgeCd <= 0 && me.dodgeActT <= 0 && me.dodgeDelay <= 0 && !me.dodgePend) {
      me.dodgePend = true;
      me.dodgeDelay = cpuDelay(cpuDiff, 'dash');
      me.dodgePlan = cpuDiff === 'inferno' ? planDodge(me, threats) : planDodgeSimple(me, threats);
    }
    if (me.dodgePend && me.dodgeDelay <= 0) {
      me.dodgePend = false;
      me.dodgeActT = 0.35;
      me.dodgeCd = 0.6;
      // 躲避瞬移：延迟到期后执行，消耗体力沿躲避路线方向瞬移
      if (me.stam >= STAM_COST) { inp.dodge = true; inp.ddx = me.dodgePlan ? me.dodgePlan.dir : Math.sign(dx); inp.ddy = 0; me.dashCd = cpuDashCooldown(cpuDiff); }
    }
  }
  if (me.dodgeActT > 0 && me.dodgePlan) {
    if (me.dodgePlan.dir < 0) inp.left = true;
    if (me.dodgePlan.dir > 0) inp.right = true;
    if (me.dodgePlan.jump) inp.jump = true; // 执行躲避路线
  }

  // ===== CPU 闪避瞬移（体力技能，与玩家同机制）=====
  // 追赶：距离超出理想距离+100 且正向敌人逼近；远离：低于理想距离-100 且正拉开
  // 躲避子弹的瞬移已在上文经过躲避延迟后触发；此处按冷却脉冲发射，prev.dodge 边沿在冷却期内自然复位
  me.dashCd = Math.max(0, (me.dashCd || 0) - DT);
  me.dashDelay = Math.max(0, (me.dashDelay || 0) - DT);
  if (me.dashCd <= 0 && me.stam >= STAM_COST && me.dodgeActT <= 0) {
    const adist = Math.abs(dx);
    const chase = adist > me.aiPref + 100 && want === Math.sign(dx);
    const retreat = adist < me.aiPref - 100 && want === -Math.sign(dx);
    if (chase || retreat) {
      // 追赶/远离闪避前随机延迟：普通0.1~0.4s、困难0.1~0.3s、炼狱无
      if (!me.dashPend) { me.dashPend = true; me.dashDelay = cpuDelay(cpuDiff, 'dash'); }
      if (me.dashDelay <= 0) {
        inp.dodge = true;
        inp.ddx = want; inp.ddy = 0; // 沿当前移动方向瞬移
        me.dashCd = cpuDashCooldown(cpuDiff);
        me.dashPend = false;
      }
    } else { me.dashPend = false; me.dashDelay = 0; }
  } else { me.dashPend = false; me.dashDelay = 0; }
  return inp;
}

/** CPU行动前反应延迟（按难度）：
 *  普通：普攻0.1-0.4s / E 0.2-0.7s / Q 0.2-0.7s / 闪避0.1-0.4s
 *  困难：普攻0.1-0.2s / E 0.1-0.4s / Q 0.2-0.5s / 闪避0.1-0.3s
 *  炼狱：无延迟 */
function cpuDelay(cpuDiff: string, kind: string) {
  if (cpuDiff === 'inferno') return 0;
  const T = {
    normal: { shoot: [0.1, 0.4], ability: [0.2, 0.7], ult: [0.2, 0.7], dash: [0.1, 0.4] },
    hard: { shoot: [0.1, 0.2], ability: [0.1, 0.4], ult: [0.2, 0.5], dash: [0.1, 0.3] },
  };
  const [lo, hi] = T[cpuDiff === 'hard' ? 'hard' : 'normal'][kind];
  return lo + Math.random() * (hi - lo);
}

/** CPU 闪避冷却（按难度）：普通3s、困难2s、炼狱1.5s ±随机20% */
function cpuDashCooldown(cpuDiff: string) {
  const base = cpuDiff === 'inferno' ? 1.5 : cpuDiff === 'hard' ? 2 : 3;
  return base * (0.8 + Math.random() * 0.4);
}

// 普通CPU基础闪避：水平来弹→跳过；陡直来弹→向穿越点反侧移动
function planDodgeSimple(me: Player, threats: any[]) {
  const th = threats[0];
  const horiz = Math.abs(th.bvy) < Math.abs(th.bvx) * 0.5;
  const cx = th.bx + th.bvx * th.t;
  return { dir: horiz ? 0 : (me.x < cx ? -1 : 1), jump: horiz };
}

// 炼狱CPU路线规划：候选（原地/左/右/跳/左跳/右跳），按敌弹方向与速度
// 评估0.4秒后自身位置与所有来弹弹道的最小距离，取最小距离最大者
function planDodge(me: Player, threats: any[]) {
  let best = { dir: 0, jump: false }, bestScore = -1;
  for (const c of [[0, 0], [-1, 0], [1, 0], [0, 1], [-1, 1], [1, 1]]) {
    let score = 1e9;
    const px = me.x + c[0] * 262 * 0.4, py = (me.y - 34.75) - (c[1] ? 110 : 0);
    for (const th of threats) {
      const vv = th.bvx * th.bvx + th.bvy * th.bvy;
      const t = Math.max(0.05, Math.min(1, ((px - th.bx) * th.bvx + (py - th.by) * th.bvy) / vv));
      const d = Math.hypot(th.bx + th.bvx * t - px, th.by + th.bvy * t - py);
      score = Math.min(score, d);
    }
    if (score > bestScore) { bestScore = score; best = { dir: c[0], jump: !!c[1] }; }
  }
  return best;
}

function clamp(v: number, a: number, b: number) { return v < a ? a : v > b ? b : v; }

function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
