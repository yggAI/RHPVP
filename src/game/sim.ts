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

import { constants } from '../lib/constants.ts';
const G = constants.game;
const CH = constants.characters;

export const ARENA: { w: number; h: number; ground: number } = { ...G.arena }; // 可变副本：大混战模式临时放大3倍，恢复时写回标准值
export const TICK_RATE = G.tickRate;
export const DT = 1 / TICK_RATE;

/** 标准地图尺寸/平台快照：大混战切换 3 倍地图，双人模式恢复标准 */
const BASE_ARENA = { ...G.arena };
const BASE_PLATFORMS: Platform[] = (G.platforms as unknown as Platform[]).map((p) => ({ ...p }));
let meleeArenaActive = false;

/** 大混战地图：宽高与地面放大3倍；平台为固定的对称网格布局（每局相同），
 * 层高按跳跃高度设计保证每一个平台都能从地面逐层跳达。
 * 跳跃高度 H = JUMP_V²/(2·gravity) = 1000²/3600 ≈ 277.8px；层高225（≤H的82%）垂直可达；
 * 跳上225高平台的滞空水平位移 ≈ 262.5×0.798 ≈ 209px，相邻层同组水平错位≤160（≤209+半宽）可达。 */
function buildMeleeArena() {
  const M = constants.melee;
  const STEP = M.layerStep; // 层高225
  const PW = M.platW;       // 平台宽420
  const GAP = M.gap;        // 同层留白（加大）
  const S = PW + GAP;       // 同层中心间距
  const LAYERS = 10;        // 金字塔层数
  // 地图缩小至刚好框住金字塔：宽=最宽层跨度(9×S+PW)+左右边距各120；高=塔高+顶部300跳跃余量+地面下沿80
  const towerW = (LAYERS - 1) * S + PW;
  ARENA.w = towerW + 240;
  ARENA.ground = LAYERS * STEP + 300;
  ARENA.h = ARENA.ground + 80;
  const list: Platform[] = [];
  list.push({ x: 0, y: ARENA.ground, w: ARENA.w, h: BASE_PLATFORMS[0].h, solid: true }); // 单段地面
  // 居中单金字塔（10层，砖墙错缝，风格同小地图平台）：L1=10条 … L10=塔尖1条（共55条）。
  // 中间要有平台也要有留白：奇数条数层居中1条、偶数条数层中缝留白（砖墙错缝）。
  // 相邻层水平错位S/2 → 上下层条水平重叠70px，站重叠区跳起225（跳高277.8）即可落到上层。
  const mid = ARENA.w / 2;
  for (let L = 1; L <= LAYERS; L++) {
    const y = ARENA.ground - L * STEP;
    const n = LAYERS + 1 - L; // 本层条数
    if (n % 2 === 1) {
      // 奇数条数：居中1条 + 两侧对称（中间有平台）
      list.push({ x: mid - PW / 2, y, w: PW, h: 24, solid: false });
      for (let k = 1; k <= (n - 1) / 2; k++) {
        list.push({ x: mid + k * S - PW / 2, y, w: PW, h: 24, solid: false }); // 右
        list.push({ x: mid - k * S - PW / 2, y, w: PW, h: 24, solid: false }); // 左（镜像）
      }
    } else {
      // 偶数条数：中缝两侧（中间留白）
      for (let k = 0; k < n / 2; k++) {
        list.push({ x: mid + (k + 0.5) * S - PW / 2, y, w: PW, h: 24, solid: false }); // 右
        list.push({ x: mid - (k + 0.5) * S - PW / 2, y, w: PW, h: 24, solid: false }); // 左（镜像）
      }
    }
  }
  PLATFORMS.length = 0;
  for (const p of list) PLATFORMS.push(p);
  meleeArenaActive = true;
}

/** 恢复标准地图（双人/练习/联机） */
function restoreBaseArena() {
  if (!meleeArenaActive) return;
  ARENA.w = BASE_ARENA.w; ARENA.h = BASE_ARENA.h; ARENA.ground = BASE_ARENA.ground;
  PLATFORMS.length = 0;
  for (const p of BASE_PLATFORMS) PLATFORMS.push(p);
  meleeArenaActive = false;
}

/** 最近敌人索引：遍历所有存活玩家取距离最近者（双人模式等价于唯一对手）；无存活敌人返回 -1 */
export function nearestFoeIndex(m: Match, i: number) {
  if (m.br != null && i !== m.br.prey) return m.br.prey; // 大逃杀：追捕者只索敌猎物（不互相索敌）
  const me = m.players[i];
  if (!me) return i === 0 ? 1 : 0;
  let best = -1, bd = Infinity;
  for (const p of m.players) {
    if (p.i === i || p.dead || (!p.dummy && p.hp <= 0)) continue;
    const d = Math.hypot(p.x - me.x, p.y - me.y);
    if (d < bd) { bd = d; best = p.i; }
  }
  return best;
}

/** CPU 瞄准目标索引：优先取 AI 索敌目标（与普攻瞄准一致），无效时回退最近敌人 */
function aimFoeIndex(m: Match, p: Player) {
  const t = p.aiTarget;
  const tp = t != null ? m.players[t] : null;
  if (tp && tp.i !== p.i && !tp.dead && tp.hp > 0) return t;
  const idx = nearestFoeIndex(m, p.i);
  return idx >= 0 ? idx : (p.i === 0 ? 1 : 0);
}

// 运动学常量（本地预测已移除，仅供 sim 内部与外部参考使用）
export const GRAVITY = G.gravity;
export const MOVE_SPEED = G.moveSpeed;
export const ACCEL = G.accel;
export const FRICTION = G.friction;
export const JUMP_V = G.jumpV;
export const COYOTE = G.coyoteTime;
export const JUMP_BUFFER = G.jumpBuffer;
export const MAX_FALL = G.maxFall;
export const STAM_MAX = G.stamina.max;   // 体力上限
export const STAM_REGEN = G.stamina.regen;  // 恢复速率：点/秒
export const STAM_COST = G.stamina.dashCost;  // 闪避消耗（木桩模式闪避不消耗体力）
export const PW = G.hitbox.halfWidth;      // half width (hitbox is slightly narrower than the 70px ring)
export const PH = G.hitbox.height;         // height (matches the ring diameter)
const BULLET_SPEED = G.bulletSpeed;
const RING_R = G.ringRadius; // 植物光环半径（与 sprite.js: TARGET_MAX/2 + RING_PAD 一致）
export const BULLET_TYPES = G.bulletTypes as unknown as string[];
/** 子弹碰撞半径回退表（按 bt 索引）：= 渲染直径(bulletDraw)的一半；弹体 r 未设置时生效，保证所有子弹都有正确的碰撞体积 */
export const BULLET_HIT_R: number[] = [12.25, 12.25, 24.5, 18.375, 12.25, 24.5, 18.375, 18.375, 12.25, 17, 12.25, 18.375, 61.25, 18.375, 12.25, 18.375, 15, 15, 24.5];
const SPRUCE_TICK_CR = constants.game.spruce.contactRadius; // 杉叶子弹接触判定半径（贴图36.75的一半）
const SPRUCE_TRACK_R = G.trackRadius;     // 追踪子弹索敌半径
const FREEZE_DUR = G.freeze.duration;     // 【冻结】持续
const STAR_CR = constants.game.star.contactRadius; // 星弹接触判定半径（贴图30px的一半）
const METEOR_FALL_SPEED = G.meteor.fallSpeed; // 流星下坠速度（约0.8秒落地）
const METEOR_DROP_H = G.meteor.dropHeight;    // 流星从落点正上方起始高度
const DEFAULT_WEAPONS: WeaponDef[] = [
  { type: 'auto', dmg: G.defaultWeapon.dmg, cooldown: G.defaultWeapon.cooldown, bullet: 'orb' },
  { type: 'auto', dmg: G.defaultWeapon.dmg, cooldown: G.defaultWeapon.cooldown, bullet: 'orb' },
];
const MAX_HP = G.maxHp;
export { MAX_HP };
const ROUNDS_TO_WIN = G.roundsToWin;

export const PLATFORMS: Platform[] = G.platforms as unknown as Platform[];

export function createMatch(seed = 1, weapons?: WeaponDef[], opts: Record<string, any> = {}): Match {
  const rnd = mulberry32(seed);
  const meleeCount = opts && opts.melee ? Math.max(constants.melee.minCpus, Math.min(constants.melee.maxCpus, Math.round(opts.melee))) : 0;
  if (meleeCount >= constants.melee.minCpus) buildMeleeArena();
  else restoreBaseArena();
  const count = meleeCount || 2;
  const m: Match = {
    seed,
    weapons: (Array.isArray(weapons) && weapons.length === count ? weapons : Array.from({ length: count }, () => DEFAULT_WEAPONS[0])).map((w) => ({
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
    melee: meleeCount >= constants.melee.minCpus ? meleeCount : 0, // 大混战/大逃杀人数（0=非大混战）
    br: (opts && opts.br) || null, // 大逃杀：{ prey: 猎物索引, dmgMul: 猎物伤害倍率 }
    players: Array.from({ length: count }, (_, i) => makePlayer(i)),
    bullets: [],
    drones: [], // 僚机（魔法猫尾草E/Q）：{ow, x, y, state, fireT, life}
    auras: [],  // 圣光降临光圈（究极太阳神Q）：{x, y, r, ow}——向外扩散，最大半径后消散
    nebulas: [], // 极寒星云（究极冰神西瓜Q）：{x, y, vx, vy, life, t, ow}——移动+定期生成冰瓜弹
    radiations: [], // 【辐射】场（究极聚爆窝瓜Q核爆）：{x, y, t(剩余秒), dur, mul, r, ow}——8秒递减伤害场
    fx: [],
    rnd,
    countdown: 3,
    time: 0, // 战斗阶段累计时长（木桩30秒统计窗口用）
  };
  // 大混战：CPU随机出生在地图各个位置（x分段随机保证间距；y随机，可在空中落下）
  if (m.melee) {
    const n = count, inset = G.spawn.x, span = ARENA.w - inset * 2;
    const slots = Array.from({ length: n }, (_, i) => i).sort(() => Math.random() - 0.5);
    for (let i = 0; i < n; i++) {
      const p = m.players[slots[i]];
      p.x = inset + ((i + Math.random()) / n) * span;
      p.y = 180 + Math.random() * Math.max(1, ARENA.ground - 260); // 180 ~ 地面上方80px（含空中）
    }
  }
  // 木桩模式：玩家2为僵尸火红莲木桩——不移动、不攻击、血量无限
  if (opts && opts.dummy) {
    m.dummyMode = true;
    m.dummyHits = []; // 每次对木桩造成伤害的记录 {t, dmg}
    m.dummyPlacing = false; // 右键长按删除木桩后：等待下一次左键位置重新生成
    m.players[1].dummy = true;
    if (opts.live) {
      m.players[1].dummyLive = true; // 实战木桩：会移动躲避、不免疫击退/超时空/冻结、不攻击
      if (opts.diff) m.cpuDiff = opts.diff; // CPU难度（影响躲避频率）
    }
  }
  // 开局冷却：E与Q各带与其冷却相等的startCd（狙击E 10s、樱桃E 6.5s、樱桃Q新星15s）；首回合直接生效
  applyStartCd(m);
  return m;
}

function makePlayer(i: number): Player {
  return {
    i,
    x: i === 0 ? G.spawn.x : ARENA.w - G.spawn.x,
    y: ARENA.ground,
    vx: 0,
    vy: 0,
    hp: MAX_HP,
    hpMax: MAX_HP, // 血量上限（大逃杀猎物=1.5N倍）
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
    lockTarget: null as number | null,  // 狙击锁定准心跟踪/结算的目标索引（大混战多目标）
    qLockTarget: null as number | null, // 充能Q心形准心跟踪/结算的目标索引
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
    fzCrit: G.freeze.critBase,  // 冻结临界：初始500，每【冻结】一次+100（每回合随玩家重置）
    energy: 0,      // 能量：杉叶子弹接触敌人积攒，E消耗全部恢复等量血量
    drs: 0,         // 魔法猫尾草Q特殊状态剩余时间（>0：每命中4次召唤僚机）
    dronHits: 0,    // 特殊状态中已命中计数（满4清零并召唤僚机）
    magT: 0,        // 杨桃磁场剩余时间（>0：自身周围磁场生效中）
    magR: 0,        // 磁场半径（施放时取自技能配置，当前275）
    magTick: 0,     // 磁场伤害tick计时
    dmgRed: 1,      // 受伤减免系数（究极黑橄榄E期间0.5=受伤减50%，其余为1）
    dmgRedT: 0,     // 受伤减免剩余时间（>0时 dmgRed 生效，到时恢复1）
    sweepBurst: null as any, // 究极黑橄榄E扫射状态：{left}（每帧2发±10°随机，持续1.5秒）
    bigshotFire: null as any, // 究极黑橄榄Q连发状态：{left, tick}（12发大子弹，间隔0.15秒）
    sun: 0,         // 阳光（究极太阳神）：自动/命中获取，E消耗，HUD体力条下方显示
    sunTick: 0,     // 自动阳光计时
    qStateT: 0,     // 太阳神Q特殊状态剩余时间（>0：阳光获取翻倍+光圈扩散）
    auraT: 0,       // 特殊状态光圈生成计时（每0.75秒一圈）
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
  for (let i = 0; i < m.players.length; i++) {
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
  if (m.auras) m.auras.length = 0; // 光圈为场上对象：回合重置时清空
  if (m.nebulas) m.nebulas.length = 0; // 星云为场上对象：回合重置时清空
  if (m.radiations) m.radiations.length = 0; // 辐射场为场上对象：回合重置时清空
  m.phase = 'countdown';
  m.phaseTimer = 3.2;
  m.countdown = 3;
  // 开局冷却：E与Q各按配置 startCd 进入冷却
  applyStartCd(m);
}

export function stepMatch(m: Match, inputs: InputState[]) {
  m.tick++;
  m.fx.length = 0;
  for (const pl of m.players) pl.hitFxN = 0; // 掉血粒子每帧计数重置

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
    for (let i = 0; i < m.players.length; i++) {
      const p = m.players[i];
      const inp = (m.phase === 'fight' && inputs[i]) ? inputs[i] : { left: false, right: false, jump: false, shoot: false };
      stepPlayer(m, p, inp);
    }
    m.curInputs = inputs; // 星云等持续实体读取当前帧鼠标（究极冰神西瓜Q持续朝鼠标移动）
    stepSun(m);     // 阳光系统（究极太阳神）：自动获取 + 光圈推进与碰撞
    stepNebulas(m);
    stepRadiations(m); // 【辐射】场推进（究极聚爆窝瓜Q核爆）：递减伤害场
    stepBullets(m);
    stepDrones(m); // 僽机（魔法猫尾草）：跟随/降落/齐射
    checkRoundEnd(m);
    if (m.dummyMode) m.players[1].hp = MAX_HP; // 木桩无限血：每帧回满（受击仍有闪白反馈）
  }
}

/** 阳光获取（究极太阳神）：特殊状态期间获取翻倍 */
function addSun(m: Match, p: Player, n: number) {
  const w = m.weapons[p.i];
  const mul = p.qStateT > 0 ? ((w && w.sun && w.sun.stateMul) || 2) : 1;
  const max = (w && w.sun && w.sun.max) || 1500; // 阳光上限1500
  p.sun = Math.min(max, p.sun + n * mul);
}

/** 阳光系统（究极太阳神）：每3秒自动获得阳光；Q特殊状态光圈扩散/碰撞/伤害 */
function stepSun(m: Match) {
  for (let i = 0; i < m.players.length; i++) {
    const p = m.players[i];
    const w = m.weapons[i];
    if (!w || !w.sun || p.dead) continue;
    // 自动阳光：每 autoInterval 秒获得 autoGain 点
    p.sunTick += DT;
    if (p.sunTick >= w.sun.autoInterval) {
      p.sunTick -= w.sun.autoInterval;
      addSun(m, p, w.sun.autoGain);
    }
    // Q特殊状态计时
    if (p.qStateT > 0) {
      p.qStateT = Math.max(0, p.qStateT - DT);
      // 每 auraEvery 秒在自身当前位置向外扩散一圈淡金色光圈（施放瞬间由Q分支生成第一圈）
      p.auraT -= DT;
      if (p.auraT <= 0) {
        p.auraT += CH.solarcabbage.ult.auraEvery;
        m.auras.push({ x: p.x, y: p.y - RING_R, r: 0, ow: p.i });
      }
    }
  }
  // 光圈推进：半径按75%弹速扩大，最大半径后消散；碰敌人不消失
  const A = CH.solarcabbage.ult;
  const spd = BULLET_SPEED * A.auraSpeedMul;
  for (let k = m.auras.length - 1; k >= 0; k--) {
    const a = m.auras[k];
    a.r += spd * DT;
    const owner = m.players[a.ow];
    if (owner && owner.dead) { m.auras.splice(k, 1); continue; } // 释放者死亡：光圈立即消散（无残留）
    if (a.r >= A.auraMax) { m.auras.splice(k, 1); continue; }
    // 敌人碰到光圈边缘：每帧50伤害 + 施放者获得5阳光（特殊状态翻倍为10）；任意敌人（大混战全员）
    const ow = m.players[a.ow];
    for (const foe of m.players) {
      if (foe.i === a.ow || foe.dead) continue;
      if (m.br != null && a.ow !== m.br.prey && foe.i !== m.br.prey) continue; // 大逃杀：追捕者间互不作用
      const d = Math.hypot(foe.x - a.x, (foe.y - G.ringRadius) - a.y);
      if (Math.abs(d - a.r) <= G.hitbox.halfWidth + A.auraWidth) {
        dealDamage(m, foe, A.auraDmg, a.ow); // 应用受伤减免
        foe.hurtTimer = G.hurt.tick;   // 持续tick类僵直
        if (ow) addSun(m, ow, A.auraSunGain);
      }
    }
  }
}

/** 究极杉叶追踪子弹出膛后的公共字段 */
function applyTickFields(w: WeaponDef, bullet: Bullet) {
  if (w.tick) {
    bullet.tick = w.tick;
    bullet.track = !!w.track;
    bullet.freezeAdd = w.freezeAdd != null ? w.freezeAdd : G.spruce.freezeAdd;
    bullet.energyAdd = w.energyAdd != null ? w.energyAdd : G.spruce.energyAdd;
    bullet.cr = SPRUCE_TICK_CR;
    bullet.tickT = 0;
  }
  return bullet;
}

/** 究极仙人掌扫射角度序列：0..45 → 45,40..0（顶点双发）→ -5..-45 → -40..0，共38发 */
export const SWEEP_ANGLES = (() => {
  const { maxAngle, step } = G.sweep;
  const a: number[] = [];
  for (let x = 0; x <= maxAngle; x += step) a.push(x);            // 0..maxAngle
  a.push(maxAngle); for (let x = maxAngle - step; x >= 0; x -= step) a.push(x); // 顶点停顿双发
  for (let x = -step; x >= -maxAngle; x -= step) a.push(x);       // 负半区
  for (let x = -maxAngle + step; x <= 0; x += step) a.push(x);    // 回到0
  return a; // 38发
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
    owner: p.i, life: G.bulletLife, dmg: ab.dmg || 500, bt: ab.bt, r: 14, sz: 36.75,
    freezeAdd: ab.freezeAdd != null ? ab.freezeAdd : 50, // 每发附加冻结值（配置35）
  });
  m.fx.push({ t: 'muzzle', x: p.x, y: p.y - RING_R, dir: Math.sign(Math.cos(ang)) || p.facing });
  p.kick = 1;
}

/** 究极黑橄榄E单帧齐射：以当前鼠标方向±10°内随机射2发铁橄榄弹（【击退子弹】击退点50，弹速200%） */
function fireSweepBurstFrame(m: Match, p: Player, w: WeaponDef, inp: InputState) {
  const ab = w.ability || {};
  const A = CH.ultimatehelmetgatling.ability;
  const per = ab.perFrame || A.perFrame, spread = ((ab.spread || A.spread) * Math.PI) / 180;
  const sp = BULLET_SPEED * (ab.speedMul || A.speedMul); // 200%正常弹速
  const sx = p.x, sy = p.y - RING_R;
  let base = p.facing > 0 ? 0 : Math.PI;
  if (Number.isFinite(inp.mx) && Number.isFinite(inp.my)) base = Math.atan2(inp.my - sy, inp.mx - sx);
  for (let k = 0; k < per; k++) {
    const ang = base + (m.rnd() * 2 - 1) * spread; // ±10°内随机（仿真内随机，保持确定性）
    m.bullets.push({
      x: sx, y: sy,
      vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
      owner: p.i, life: G.bulletLife, dmg: ab.dmg || A.dmg, bt: ab.bt, r: 0,
      knock: ab.knock || A.knock, // 【击退子弹】击退点50
    });
  }
  m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: Math.sign(Math.cos(base)) || p.facing });
  p.kick = 1;
}

/** Q大子弹单发（究极黑橄榄）：实时指向鼠标；命中冷却1帧，命中敌人5次后消失（可为同一敌人）；
 * 300伤害/【击退子弹】击退点200；消失时散射小子弹（无范围伤害特效） */
function fireBigshot(m: Match, p: Player, w: WeaponDef, inp: InputState) {
  const UQ = CH.ultimatehelmetgatling.ult;
  const sx = p.x, sy = p.y - RING_R;
  let vx = p.facing * BULLET_SPEED, vy = 0;
  if (Number.isFinite(inp.mx) && Number.isFinite(inp.my)) {
    const dx = inp.mx - sx, dy = inp.my - sy, l = Math.hypot(dx, dy) || 1;
    vx = (dx / l) * BULLET_SPEED; vy = (dy / l) * BULLET_SPEED; // 直指鼠标方向
  }
  m.bullets.push({
    x: sx, y: sy, vx, vy,
    owner: p.i, life: UQ.life, dmg: UQ.dmg, bt: Math.max(0, BULLET_TYPES.indexOf(UQ.bullet)), r: 61.25, sz: UQ.size,
    pierce: UQ.pierce,        // 命中敌人5次后消失（可为同一敌人）
    hitT: G.pierce.hitCdFrames * DT, // 命中冷却1帧：防同帧重复结算
    knock: UQ.knock,          // 【击退子弹】击退点200
    scDmg: UQ.scDmg,
    scBt: Math.max(0, BULLET_TYPES.indexOf(UQ.scBullet)), scKnock: UQ.scKnock,
  });
  m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: 0 });
  p.kick = 1;
}

/** 太阳神流星（究极太阳神E/Q共用）：从落点正上方直坠，落地对半径内敌人造成伤害（无散射，与杨桃流星不同） */
function spawnSunMeteor(m: Match, p: Player, tx: number, ty: number, cfg: any) {
  const A = CH.solarcabbage.ability;
  m.bullets.push({
    x: tx, y: ty - G.sunmeteor.dropHeight,
    vx: 0, vy: BULLET_SPEED * (cfg.fallSpeedMul || A.fallSpeedMul), // 200%弹速直坠
    owner: p.i, life: 99, dmg: 0, bt: cfg.bt != null ? cfg.bt : Math.max(0, BULLET_TYPES.indexOf(cfg.bullet || 'sunmeteor')), r: 0,
    sz: cfg.size || A.size,          // 600px 流星
    meteor: true, landY: ty,         // 复用流星步进框架（y>=landY 触发爆炸）
    blastR: cfg.blastR || A.blastR,  // 半径200
    blastDmg: cfg.blastDmg || A.blastDmg, // 1500
    sunMeteor: true,                 // 标记：爆炸无散射
  });
  m.fx.push({ t: 'muzzle', x: tx, y: ty, dir: 0 });
}

/** 单发出膛：自植物光环圆心射向鼠标指针（isFin 为末发；大毁灭连射时该发为大毁灭弹） */
function fireShot(m: Match, p: Player, w: WeaponDef, isFin: boolean, inp: InputState) {
  // 究极聚爆窝瓜【聚爆猛砸】：仅当自身位于敌人上方时才能施放——瞬移至最近敌人的高度+等腰梯形范围伤害；
  // 【高压聚爆】充能>0时替换为【荒芜俯冲】：消耗1层充能，瞬移至最近敌人高度+更高伤害梯形
  if (w.slam) {
    if (!aboveNearestFoe(m, p)) return; // 不在敌人上方：无法施放（不消耗冷却）
    p.shootCd = w.cooldown; // 施放成功才进入冷却
    p.kick = 1;
    const charged = (p.pressureCharge || 0) > 0;
    const cfg = charged ? (w.pressureSlam || w.slamTrap) : w.slamTrap;
    teleportToEnemyHeight(m, p);
    trapezoidDamage(m, p.x, p.y, cfg.trapBottom, cfg.trapTop, cfg.trapH, cfg.trapDmg, p.i);
    if (charged) p.pressureCharge = (p.pressureCharge || 0) - 1; // 消耗1层【高压聚爆】充能
    return;
  }
  p.kick = 1;
  // 每4次普攻的第4次：第4发改为大毁灭子弹（伤害1800，体积为普通子弹200%），该发出膛后4.5秒不能普攻
  const fin = isFin && p.burstBig ? { dmg: w.bigDmg || CH.doomgatling.bigDmg, bt: w.bigBt, r: w.bigR || CH.doomgatling.bigR } : null;
  if (fin) p.shootCd = Math.max(p.shootCd, w.bigCd || CH.doomgatling.bigCd); // 大毁灭弹出膛后进入4.5秒普攻锁定
  const sx = p.x;
  const sy = p.y - RING_R;
  const speed = w.speed || BULLET_SPEED; // 狙击豌豆等武器可自定义弹速
  let vx = p.facing * speed;
  let vy = 0;
  if (w.lob) {
    // 【投手类子弹】：受重力，按初速度解算击中鼠标位置的抛物线抛射角
    //（tanθ = (v² − √(v⁴ − g(g·d² + 2·yUp·v²))) / (g·d)，两解取与水平夹角小的=低弹道）
    const v = speed * (w.speedMul || 1);
    const g = G.gravity;
    const mx = Number.isFinite(inp.mx) ? inp.mx : p.x + p.facing * 600; // 无鼠标：水平朝向前方600px
    const my = Number.isFinite(inp.my) ? inp.my : sy;
    const dx = mx - sx, d = Math.abs(dx), yUp = sy - my; // yUp：目标相对射手高度（向上为正）
    const disc = v * v * v * v - g * (g * d * d + 2 * yUp * v * v);
    let th: number;
    if (d < 1) th = Math.PI / 2;          // 鼠标在正上/正下：竖直上抛
    else if (disc < 0) th = Math.PI / 4;  // 超出射程：45°最大射程角
    else th = Math.atan((v * v - Math.sqrt(disc)) / (g * d)); // 低弹道解（与水平夹角小）
    const dir = dx >= 0 ? 1 : -1;
    vx = Math.cos(th) * v * dir;
    vy = -Math.sin(th) * v;               // 向上抛射（重力每帧加到 vy）
  } else if (Number.isFinite(inp.mx) && Number.isFinite(inp.my)) {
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
    life: fin ? G.bulletLife : (w.life || G.bulletLife), // 狙击豌豆等远程武器可自定义弹道存活时间
  };
  if (w.lob) {
    bullet.lob = true;                     // 投手弹：飞行中受重力，遇地面消失
    if (w.sun && w.sun.hitGain) bullet.sunGain = w.sun.hitGain; // 击中敌人获得阳光
  }
  if (w.iceMelon) {
    // 冰神西瓜普攻弹：大小150%（55.125）；命中不造成伤害并消失（命中施加冻结值），
    // 命中减少E与Q各0.5秒冷却；消失时冰爆（范围伤害+冻结值+超时空）
    bullet.iceMelon = true;
    bullet.sz = constants.ui.bulletDraw.icegodmelon * 1.5;
    bullet.basic = true; // 普攻弹标记：命中减E/Q冷却判定用（E弹/星云雨弹无此标记）
    bullet.fzAdd = w.fzAdd || G.iceMelon.fzAdd;
    bullet.blastR = w.blastR || G.iceMelon.blastR;
    bullet.blastDmg = w.blastDmg || G.iceMelon.blastDmg;
  }
  // 究极杉叶追踪子弹：接触不消失，接触时每0.1秒结算一次（伤害+冻结值+能量），75像素内索敌
  if (w.tick) {
    bullet.tick = w.tick;
    bullet.track = !!w.track;
    bullet.freezeAdd = w.freezeAdd != null ? w.freezeAdd : G.spruce.freezeAdd;
    bullet.energyAdd = w.energyAdd != null ? w.energyAdd : G.spruce.energyAdd;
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
  const sp0 = BULLET_SPEED * constants.game.star.slowMul;
  for (const deg of constants.game.star.fanAngles) {
    const ang = (deg * Math.PI) / 180;
    const bullet = {
      x: sx, y: sy,
      vx: Math.cos(ang) * sp0, vy: Math.sin(ang) * sp0,
      owner: p.i, life: G.bulletLife, dmg: w.dmg, bt: w.bt, r: STAR_CR,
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
      owner: p.i, life: G.bulletLife, dmg: ab.dmg, bt: ab.bt, r: 0,
    });
  }
  m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: Math.sign(a.ax) || p.facing });
}

/** 强化E（Q樱桃新星赋予）：沿瞄准方向上下 ±10/20/30/40/50/60° 各射出2发巨型樱桃弹 */
function fireEmpoweredVolleys(m: Match, p: Player, ult: WeaponDef) {
  const a = p.aimVec || { ax: p.facing, ay: 0 };
  const base = Math.atan2(a.ay, a.ax);
  const sx = p.x, sy = p.y - RING_R;
  for (const deg of (ult.angles || CH.ultimategatling.ult.angles)) {
    for (const sgn of [1, -1]) { // 上/下各1发（每角度2发）
      const ang = base + (sgn * deg * Math.PI) / 180;
      m.bullets.push({
        x: sx, y: sy,
        vx: Math.cos(ang) * BULLET_SPEED, vy: Math.sin(ang) * BULLET_SPEED,
        owner: p.i, life: G.bulletLife, dmg: ult.eDmg || CH.ultimategatling.ult.eDmg, bt: ult.ebt, r: 0,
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
  // 【传送】：【超时空值】≥【传送临界】时触发——立即造成 值×100 伤害、归零，
  // 并进入 值/20 秒【超时空锁定】（不能AEQ移动和闪避）；【传送临界】每被传送一次+40
  if ((p.stv || 0) >= (p.teleThreshold || G.spaceTime.burstAt)) {
    const stvAt = Math.round(p.stv);
    dealDamage(m, p, stvAt * G.spaceTime.burstDmgPer, p.i);
    m.fx.push({ t: 'stburst', x: p.x, y: p.y - 31.5, dir: 0 });
    p.stv = 0;
    p.stLockT = stvAt / G.spaceTime.lockPerStv;
    p.stvImmuneT = p.stLockT + 3; // 【传送】锁定期+结束后3秒：不叠加超时空值
    p.teleThreshold = (p.teleThreshold || G.spaceTime.burstAt) + G.spaceTime.thresholdStep;
  }
  p.stvImmuneT = Math.max(0, (p.stvImmuneT || 0) - DT);
  p.stLockT = Math.max(0, (p.stLockT || 0) - DT);
  const stLock = (p.stLockT || 0) > 0; // 【超时空锁定】：不能AEQ移动和闪避
  // 【超时空值】>0：身上持续向外放出淡白色半透明粒子
  if ((p.stv || 0) > 0 && m.phase === 'fight') {
    m.fx.push({ t: 'stpart', x: p.x, y: p.y - 31.5, dir: 0 });
  }
  // 【高压聚爆】充能>0：角色身上持续放出红橙电光粒子
  if ((p.pressureCharge || 0) > 0 && m.phase === 'fight') {
    m.fx.push({ t: 'pressurefx', x: p.x, y: p.y - 31.5, dir: 0 });
  }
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
  const jumpPressed = inp.jump && (!p.prev.jump || p.onGround) && !frozen && !stLock;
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
  if (dashPressed && p.stam >= STAM_COST && !stLock) {
    let dir;
    if (inp.ddx !== undefined) dir = Math.sign(inp.ddx) || 1;   // AI指定方向
    else if (inp.right && !inp.left) dir = 1;                   // 移动趋势：希望向右
    else if (inp.left && !inp.right) dir = -1;                  // 移动趋势：希望向左
    else if (inp.mobile) dir = 1;                               // 移动端无趋势：向右
    else {                                                      // PC无趋势：按鼠标位置
      const aimdx = (inp.mx ?? p.x) - p.x;
      dir = aimdx > 0 ? 1 : aimdx < 0 ? -1 : 1;                 // 正中向右
    }
    const dist = (Math.abs(p.vx) + MOVE_SPEED) * G.dash.distScale;
    if (!m.dummyMode || p.dummyLive || p.i === 0) p.stam -= STAM_COST; // 实战模式：玩家与实战木桩正常消耗体力；打靶木桩闪避不消耗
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

  // 移动：冻结值>0移速75%；【超时空值】减速与冻结值减速乘算：移速=(1-2.5%×值)×正常移速；完全冰冻移速0
  const stv = p.stv || 0;
  const stMul = Math.pow(G.spaceTime.slowBase, stv); // 移速=正常×0.96^值
  const spd = frozen || stLock ? 0 : MOVE_SPEED * (p.fz > 0 ? 0.75 : 1) * stMul;
  const dir = frozen || stLock ? 0 : (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  if (dir !== 0) {
    p.vx += dir * ACCEL * DT;
    p.vx = clamp(p.vx, -spd, spd);
    p.facing = dir;
  } else {
    const f = FRICTION * DT;
    if (Math.abs(p.vx) <= f) p.vx = 0;
    else p.vx -= Math.sign(p.vx) * f;
  }

  const wDef = m.weapons[p.i];
  p.maxJumps = wDef && wDef.doubleJump ? 2 : 1; // 二段跳角色（究极聚爆窝瓜）可跳2次
  p.coyote = p.onGround ? COYOTE : Math.max(0, p.coyote - DT);
  if (p.onGround) p.jumpsLeft = p.maxJumps; // 落地重置跳跃次数
  const groundJump = p.coyote > 0;
  const airJump = !groundJump && p.jumpsLeft > 0 && p.jumpsLeft < p.maxJumps; // 空中：还剩次数则可二段跳
  if (p.jumpBuf > 0 && (groundJump || airJump) && !frozen && !stLock) {
    p.vy = JUMP_V;
    p.onGround = false;
    p.coyote = 0;
    p.jumpBuf = 0;
    if (p.jumpsLeft != null) p.jumpsLeft = groundJump ? p.maxJumps - 1 : p.jumpsLeft - 1;
    m.fx.push({ t: airJump ? 'jump2' : 'jump', x: p.x, y: p.y, dir: p.facing });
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
      if (inp.shoot && p.shootCd <= 0 && !frozen && !stLock) {
        // 敌人在【杨桃磁场】内：普攻冷却降为 fieldCooldown(0.5秒)，否则正常 cooldown(1秒)
        const foeInField = m.players.some((f) => f.i !== p.i && !f.dead && (p.magT || 0) > 0
          && Math.hypot(f.x - p.x, f.y - p.y) <= (p.magR || G.magnet.defaultRadius));
        p.shootCd = foeInField ? (w.fieldCooldown || w.cooldown) : w.cooldown;
        fireStarFan(m, p, w);
      }
    } else if (w.type === 'burst' || w.type === 'lob') {
      // 连发进行中：按帧计数逐发打出，同一点出膛后自然排成横向；
      // lob（究极太阳神）：同 burst 连发节奏，弹道为【投手类子弹】（fireShot 内按 w.lob 解算抛射角）
      const ivTicks = Math.max(1, Math.round((w.interval || G.burst.interval) / DT));
      if (p.burstLeft > 0) {
        p.burstTick--;
        if (p.burstTick <= 0) {
          p.burstTick = ivTicks;
          p.burstLeft--;
          fireShot(m, p, w, p.burstLeft === 0, inp); // 每4次普攻的第4次：末发为大毁灭弹；冰冻只封锁新攻击，进行中的连发不暂停
        }
      }
      if (p.shootBuf > 0 && p.shootCd <= 0 && !(p.doomState > 0) && !frozen && !stLock) { // 特殊状态/完全冰冻中无法普攻
        p.shootBuf = 0;
        // 普攻计数：每4次普攻的第4次为"大毁灭连射"（末发大毁灭弹，该发出膛后冷却4.5秒）
        p.atkN = (p.atkN || 0) + 1;
        p.burstBig = !!w.bigEvery && p.atkN % w.bigEvery === 0;
        if (!w.slam) p.shootCd = w.cooldown; // 究极聚爆窝瓜：冷却在fireShot内成功施放后才设置（不在敌人上方时不消耗冷却）
        p.burstLeft = Math.max(1, w.count || G.burst.count) - 1;
        p.burstTick = ivTicks;
        fireShot(m, p, w, false, inp);
      }
    } else if (inp.shoot && p.shootCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
      if (!w.slam) p.shootCd = w.cooldown; // 究极聚爆窝瓜：冷却在fireShot内成功施放后才设置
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
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        p.abPend = false; // 施放完成：清除AI备射标记（恢复按键边沿，E可再次施放）
        p.abilityCd = ab.cooldown || CH.sniperpea.ability.cooldown;
        p.lockT = ab.delay || G.lock.delaySec;
        p.lockAnim = 0;
        p.lockTarget = aimFoeIndex(m, p); // 记录锁定目标（准心与结算一致）
      }
      if (p.lockT > 0) {
        p.lockT -= DT;
        p.lockTarget = aimFoeIndex(m, p); // 跟踪期间刷新目标（目标死亡自动切最近存活者）
        if (p.lockT <= 0) { p.lockT = 0; p.lockAnim = G.lock.animSec; } // 0.18s放大 + 0.22s缩小
      } else if (p.lockAnim > 0) {
        p.lockAnim -= DT;
        if (p.lockAnim <= 0) {
          p.lockAnim = 0;
          const foe = m.players[p.lockTarget != null ? p.lockTarget : aimFoeIndex(m, p)] || m.players[1 - p.i];
          p.lockTarget = null;
          if (foe && !foe.dead) {
            dealDamage(m, foe, ab.dmg || G.lock.dmg, p.i); // 应用受伤减免
            cattailHit(m, p);
            foe.hurtTimer = G.hurt.hit;
            p.qCharges++; // E命中积攒1点Q充能
            m.fx.push({ t: 'lockhit', x: foe.x, y: foe.y - 34.75, dir: 0 });
          }
        }
      }
    } else if (ab && ab.kind === 'heal') {
      // E寒霜回涌（究极杉叶）：5秒冷却，消耗全部能量，恢复消耗能量的1.5倍血量（向上取整）；
      // 并为Q减少 ceil(消耗能量/200) 秒冷却（剩余冷却降为负数则立刻冷却完成）
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        p.abPend = false; // 施放完成：清除AI备射标记（恢复按键边沿，E可再次施放）
        p.abilityCd = ab.cooldown || (ab.kind === 'heal' ? CH.ultimatespruce.ability.cooldown : CH.doomgatling.ability.cooldown);
        const energySpent = Math.floor(p.energy || 0);
        const amt = Math.ceil(energySpent * 1.5); // 回血量=1.5倍能量（向上取整）
        const qCut = Math.ceil(energySpent / CH.ultimatespruce.ability.qCutDivisor); // Q冷却减少秒数：充能(能量)/200向上取整
        p.qCd = Math.max(0, (p.qCd || 0) - qCut); // 剩余冷却降为负数则取0（立刻冷却完成）
        if (amt > 0) {
          p.energy = 0;
          const healMul = m.br != null && p.i === m.br.prey ? 1.5 * (m.players.length - 1) : 1; // 大逃杀猎物回血=1.5N倍
          p.hp = Math.min(p.hpMax || MAX_HP, p.hp + amt * healMul);
          m.fx.push({ t: 'heal', x: p.x, y: p.y - 34.75, dir: 0 });
        }
      }
    } else if (ab && ab.kind === 'magnetfield') {
      // E杨桃磁场：10秒冷却，自身周围600px磁场持续5秒（随自身移动），敌人在场内每0.1秒受20伤害
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        p.abPend = false; // 施放完成：清除AI备射标记（恢复按键边沿，E可再次施放）
        p.abilityCd = ab.cooldown || CH.ultimatestar.ability.cooldown;
        p.magT = ab.duration || CH.ultimatestar.ability.duration;
        p.magR = ab.radius || 600;
        p.magTick = 0;
        p.kick = 1;
      }
    } else if (ab && ab.kind === 'drone') {
      // E魔法僚机（魔法猫尾草）：头顶上方200像素召唤僚机降落到角色高度，随后每0.15秒水平齐射一列3发
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        p.abPend = false; // 施放完成：清除AI备射标记（恢复按键边沿，E可再次施放）
        p.abilityCd = ab.cooldown || CH.magiccattail.ability.cooldown;
        summonDrone(m, p, 5); // 僚机持续5秒
        p.kick = 1;
      }
    } else if (ab && ab.kind === 'blastshell') {
      // E毁灭菇弹：向鼠标方向发射一发大毁灭子弹（本体不造成伤害），命中敌人或弹道消失时于该处触发[毁灭菇爆炸]
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        p.abPend = false; // 施放完成：清除AI备射标记（恢复按键边沿，E可再次施放）
        // 特殊状态中E冷却降为2.5秒，否则5秒
        p.abilityCd = (p.doomState > 0 && w.ult && w.ult.kind === 'selfblast') ? (w.ult.eCd || CH.doomgatling.ult.eCd) : CH.doomgatling.ability.cooldown;
        p.aimVec = aimUnit(p, inp);
        const a = p.aimVec;
        const sp = ab.speed || BULLET_SPEED;
        m.bullets.push({
          x: p.x, y: p.y - RING_R,
          vx: a.ax * sp, vy: a.ay * sp,
          owner: p.i, life: G.bulletLife, dmg: ab.dmg || 1800, bt: ab.bt, r: ab.r, sz: ab.sz,
          shell: true, // 命中造成1800伤害并触发毁灭菇爆炸；弹道消失时也触发（体积为普通子弹300%）
        });
        m.fx.push({ t: 'muzzle', x: p.x, y: p.y - RING_R, dir: Math.sign(a.ax) || p.facing });
        p.kick = 1;
      }
    } else if (ab && ab.kind === 'sweep') {
      // E水晶扫射（究极仙人掌）：冷却10秒，1秒内向一个方向扇形扫射38发（0..45..0..-45..0，每发500伤害+50冻结值，150%大小）
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能施放
        p.abilityBuf = 0;
        p.abPend = false; // 施放完成：清除AI备射标记（恢复按键边沿，E可再次施放）
        p.abilityCd = ab.cooldown || CH.ultimatecactus.ability.cooldown;
        p.sweepE = buildSweep(ab.duration || CH.ultimatecactus.ability.duration, inp, p); // E独立槽位：不覆盖进行中的Q扫射
        p.kick = 1;
      }
    } else if (ab && ab.kind === 'sweepburst') {
      // E铁幕弹雨（究极黑橄榄）：8秒冷却，1.5秒内每帧以当前鼠标方向±10°随机射2发铁橄榄弹（弹速200%，【击退子弹】）；期间受伤减少50%
      // 每帧实时瞄准鼠标；冻结只封锁新攻击，进行中的扫射不暂停（与仙人掌扫射同规则）
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能施放
        p.abilityBuf = 0;
        p.abPend = false; // 施放完成：清除AI备射标记（恢复按键边沿，E可再次施放）
        p.abilityCd = ab.cooldown || CH.ultimatehelmetgatling.ability.cooldown;
        const dur = ab.duration || CH.ultimatehelmetgatling.ability.duration;
        p.sweepBurst = { left: Math.max(1, Math.round(dur / DT)) }; // 按帧数推进
        p.dmgRed = ab.dmgRed || CH.ultimatehelmetgatling.ability.dmgRed; // 期间受伤减少50%
        p.dmgRedT = dur;
        p.kick = 1;
      }
      // 扫射推进：每帧齐射（主人死亡即终止；冻结不打断进行中的扫射）
      if (p.sweepBurst && !p.dead) {
        fireSweepBurstFrame(m, p, w, inp);
        p.sweepBurst.left--;
        if (p.sweepBurst.left <= 0) p.sweepBurst = null;
      }
    } else if (ab && ab.kind === 'melonspray') {
      // E极寒弹幕（究极冰神西瓜）：冷却8秒，向鼠标±5°内均匀发射10发同普攻的投手弹（爆炸直接+3超时空值）
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能施放
        p.abilityBuf = 0;
        p.abPend = false; // 施放完成：清除AI备射标记（恢复按键边沿，E可再次施放）
        p.abilityCd = ab.cooldown || CH.icegodmelon.ability.cooldown;
        fireMelonSpray(m, p, w, inp, ab);
        p.kick = 1;
      }
    } else if (ab && ab.kind === 'sunmeteorE') {
      // E天降神光（究极太阳神）：无冷却，消耗200阳光，向鼠标位置砸下600px流星
      //（正上方900px处以200%弹速直坠，落地对200px内敌人1500伤害；与杨桃流星不同：无散射）
      // 阳光不足200时按下无效（不消耗）
      if (p.abilityBuf > 0) {
        p.abilityBuf = 0;
        p.abPend = false; // 施放完成：清除AI备射标记（恢复按键边沿，E可再次施放）
        const S = w.sun;
        const cost = ab.cost || (S && S.costE) || CH.solarcabbage.sun.costE;
        if (p.sun >= cost && !frozen && !stLock) { // 完全冰冻中不能施放；阳光不足时按下无效（不消耗）
          p.sun -= cost;
          const tx = Number.isFinite(inp.mx) ? clamp(inp.mx, 0, ARENA.w) : clamp(p.x + p.facing * 600, 0, ARENA.w);
          const ty = Number.isFinite(inp.my) ? clamp(inp.my, 100, ARENA.ground) : Math.min(p.y, ARENA.ground - 100);
          spawnSunMeteor(m, p, tx, ty, ab);
          p.kick = 1;
        }
      }
    } else if (ab && ab.kind === 'burstdash') {
      // E聚爆冲刺（究极聚爆窝瓜）：3秒冷却（开局即进入冷却），向鼠标处快速移动至多500像素，随后获得1层【高压聚爆】充能
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen && !stLock) { // 修复：补上冷却判定（此前可无视冷却连放）
        p.abilityBuf = 0;
        p.abPend = false; // 施放完成：清除AI备射标记（恢复按键边沿，E可再次施放）
        p.abilityCd = ab.cooldown || CH.squashblast.ability.cooldown;
        const mx = Number.isFinite(inp.mx) ? inp.mx : p.x + p.facing * ab.dashLen;
        const my = Number.isFinite(inp.my) ? inp.my : p.y;
        const dx = mx - p.x, dy = my - p.y;
        const want = Math.hypot(dx, dy);
        const len = Math.min(want, ab.dashLen || 500); // 位移上限500像素
        const ux = want > 0.001 ? dx / want : p.facing, uy = want > 0.001 ? dy / want : 0;
        // 逐步10px推进，撞上solid平台/出边界则停在上一格
        const step = 10;
        let nx = p.x, ny = p.y;
        for (let d = 0; d < len; d += step) {
          const tx2 = p.x + ux * Math.min(d + step, len), ty2 = p.y + uy * Math.min(d + step, len);
          let blocked = tx2 < PW || tx2 > ARENA.w - PW || ty2 < 60 || ty2 > ARENA.ground;
          if (!blocked) {
            for (const pl of PLATFORMS) {
              if (!pl.solid) continue;
              if (tx2 + PW > pl.x && tx2 - PW < pl.x + pl.w && ty2 > pl.y && ty2 < pl.y + pl.h) { blocked = true; break; } // 撞平台体内
            }
          }
          if (blocked) break;
          nx = tx2; ny = ty2;
        }
        m.fx.push({ t: 'teleport', x: p.x, y: p.y, dir: 0, x2: nx, y2: ny });
        p.x = nx; p.y = ny;
        p.vx = 0; p.vy = 0;
        p.pressureCharge = (p.pressureCharge || 0) + (ab.charge || CH.squashblast.ability.charge); // 获得1层【高压聚爆】充能
        m.fx.push({ t: 'pressurefx', x: p.x, y: p.y - 31.5, dir: 0 });
        p.kick = 1;
      }
    } else if (ab) {
      const ivTicks = Math.max(1, Math.round((ab.interval || G.burst.interval) / DT));
      if (p.abilityQueue > 0) {
        p.abilityTick--;
        if (p.abilityTick <= 0) {
          p.abilityTick = ivTicks;
          p.abilityQueue--;
          p.aimVec = aimUnit(p, inp); // 每列发射前实时瞄准：E持续瞄向鼠标方向；冰冻只封锁新攻击，进行中的弹幕不暂停
          fireAbilityColumn(m, p, ab);
        }
      }
      if (p.abilityBuf > 0 && p.abilityCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
        p.abilityBuf = 0;
        p.abPend = false; // 施放完成：清除AI备射标记（恢复按键边沿，E可再次施放）
        p.abilityCd = ab.cooldown || CH.ultimategatling.ability.cooldown;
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
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
        p.qBuf = 0;
        p.qCd = ult.cooldown || CH.magiccattail.ult.cooldown;
        p.drs = ult.stateDur || CH.doomgatling.ult.stateDur;
        p.dronHits = 0;
        m.fx.push({ t: 'muzzle', x: p.x, y: p.y - 34.75, dir: 0 });
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'selfblast') {
      // Q毁灭菇自爆：立即在自身处释放[毁灭菇爆炸]，并进入8秒特殊状态（无法普攻、E冷却降为2.5秒）；冷却16秒
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
        p.qBuf = 0;
        p.qCd = ult.cooldown || CH.doomgatling.ult.cooldown;
        doomBlast(m, p.x, p.y - 34.75, p.i);
        p.doomState = ult.stateDur || CH.doomgatling.ult.stateDur;
        p.abilityCd = 0;          // 下一次E无CD：立即刷新E冷却，可马上施放
        p.burstLeft = 0;
        p.shootBuf = 0; // 特殊状态中无法普攻
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'nova') {
      // 樱桃新星：360°均匀散射10发樱桃子弹（900伤害/150%）；随后立即刷新E冷却，下一次E为强化E（上下各角度1发共12发，1200/200%）
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
        p.qBuf = 0;
        p.qCd = ult.cooldown || CH.ultimategatling.ult.cooldown;
        const n = ult.novaCount || CH.ultimategatling.ult.novaCount;
        const sx = p.x, sy = p.y - RING_R;
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2;
          m.bullets.push({
            x: sx, y: sy,
            vx: Math.cos(ang) * BULLET_SPEED, vy: Math.sin(ang) * BULLET_SPEED,
            owner: p.i, life: G.bulletLife, dmg: ult.novaDmg || CH.ultimategatling.ult.novaDmg, bt: ult.bt, r: 0,
          });
        }
        m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: 0 });
        p.abilityCd = 0;      // 立即刷新E冷却
        p.eEmpowered = true;  // 下一次E为强化E
      }
    } else if (ult && ult.kind === 'spruceQ') {
      // Q永冻霜叶（究极杉叶）：冷却20秒，发射一发存在15秒全程追踪的杉叶子弹
      // 接触不消失，每帧4伤害+1冻结值，为自身+1能量（存在时间不变）
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
        p.qBuf = 0;
        p.qCd = ult.cooldown || CH.ultimatespruce.ult.cooldown;
        const foe = m.players[aimFoeIndex(m, p)] || m.players[1 - p.i];
        const sx = p.x, sy = p.y - RING_R;
        let vx = p.facing * BULLET_SPEED, vy = 0;
        if (foe && !foe.dead) {
          const dx = foe.x - sx, dy = (foe.y - 31.5) - sy;
          const l = Math.hypot(dx, dy) || 1;
          vx = (dx / l) * BULLET_SPEED; vy = (dy / l) * BULLET_SPEED; // 出膛直指敌人（全程追踪）
        }
        m.bullets.push({
          x: sx, y: sy, vx, vy,
          owner: p.i, life: ult.life || CH.ultimatespruce.ult.life, dmg: ult.tickDmg || CH.ultimatespruce.ult.tickDmg, bt: ult.bt,
          r: 0, tick: ult.tick || 1 / 60, trackAlways: true, freezeAdd: 1, energyAdd: 1,
          cr: SPRUCE_TICK_CR, tickT: 0,
        });
        m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: 0 });
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'starmeteor') {
      // Q杨桃流星：冷却20秒，向鼠标位置砸下750px流星（正上方900px处坠下，落地前旋转）
      // 落地对375px内敌人1800伤害，并向360°每10°散射4颗星弹（直线，150伤害）
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
        p.qBuf = 0;
        p.qCd = ult.cooldown || CH.ultimatestar.ult.cooldown;
        const tx = Number.isFinite(inp.mx) ? clamp(inp.mx, 0, ARENA.w) : clamp(p.x + p.facing * 600, 0, ARENA.w);
        const ty = Number.isFinite(inp.my) ? clamp(inp.my, 100, ARENA.ground) : Math.min(p.y, ARENA.ground - 100);
        m.bullets.push({
          x: tx, y: ty - METEOR_DROP_H,
          vx: 0, vy: METEOR_FALL_SPEED,
          owner: p.i, life: 99, dmg: 0, bt: ult.bt, r: 0,
          sz: ult.size || CH.ultimatestar.ult.size,
          meteor: true, landY: ty,
          blastR: ult.blastR || CH.ultimatestar.ult.blastR, blastDmg: ult.blastDmg || CH.ultimatestar.ult.blastDmg,
          rays: ult.rays || CH.ultimatestar.ult.rays, perRay: ult.perRay || CH.ultimatestar.ult.perRay, scatterDmg: ult.scatterDmg || CH.ultimatestar.ult.scatterDmg, sbt: ult.bt,
        });
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'sweepq') {
      // Q水晶风暴（究极仙人掌）：冷却30秒，相当于4秒内发动2次E的扫射（当前波结束后立即发动第二波并重新捕捉鼠标方向）
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能施放
        p.qBuf = 0;
        p.qCd = ult.cooldown || CH.ultimatecactus.ult.cooldown
        p.sweepQ = buildSweep(ult.duration || 1, inp, p); // Q独立槽位：不覆盖进行中的E扫射
        p.qWaves = 1; // 剩余波数：当前波打完后自动开始第二波
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'bigshot') {
      // Q重型橄榄弹连发（究极黑橄榄）：冷却16秒，12连发大子弹（间隔0.15秒，每发实时指向鼠标）；
      // 每发300伤害/【击退子弹】击退点200，命中冷却1帧、命中敌人5次后消失（可为同一敌人），
      // 消失时向360°内每10°散射4颗小橄榄弹（各80伤害/击退50，无范围伤害特效）
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能施放
        p.qBuf = 0;
        p.qCd = ult.cooldown || CH.ultimatehelmetgatling.ult.cooldown;
        p.bigshotFire = { left: CH.ultimatehelmetgatling.ult.shots, tick: 0 }; // 首发当帧出膛
        p.kick = 1;
      }
      // 连发推进（主人死亡即终止；冻结不打断进行中的连发）
      if (p.bigshotFire && !p.dead) {
        const bf = p.bigshotFire;
        bf.tick -= DT;
        while (bf.tick <= 0 && bf.left > 0) {
          bf.tick += CH.ultimatehelmetgatling.ult.interval;
          bf.left--;
          fireBigshot(m, p, w, inp);
        }
        if (bf.left <= 0) p.bigshotFire = null;
      }
    } else if (ult && ult.kind === 'sunstate') {
      // Q圣光降临（究极太阳神）：冷却20秒，自身半径300px内随机砸下3发同E的流星，进入8秒特殊状态
      // 特殊状态：阳光获取翻倍（stepSun处理）；每0.75秒在自身当前位置扩散一圈淡金色光圈
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能施放
        p.qBuf = 0;
        p.qCd = ult.cooldown || CH.solarcabbage.ult.cooldown;
        for (let k = 0; k < ult.meteors; k++) {
          // 圆形内均匀随机落点（仿真内随机，保持确定性）
          const ang = m.rnd() * Math.PI * 2;
          const dist = Math.sqrt(m.rnd()) * ult.meteorSpread;
          const tx = clamp(p.x + Math.cos(ang) * dist, 0, ARENA.w);
          const ty = clamp(p.y - RING_R + Math.sin(ang) * dist, 100, ARENA.ground);
          spawnSunMeteor(m, p, tx, ty, ult);
        }
        p.qStateT = ult.stateDur || CH.solarcabbage.ult.stateDur;
        p.auraT = 0; // 施放瞬间立即扩散第一圈
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'nebula') {
      // Q极寒星云（究极冰神西瓜）：冷却18秒，自身上方300px召唤青蓝星云（横向长300px），
      // 以75%玩家移速沿施放时鼠标方向移动，存在8秒；期间每0.1秒在横向±150px内生成1发50%~150%大小冰瓜弹（无初速度，重力下落）
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen && !stLock) { // 完全冰冻中不能施放
        p.qBuf = 0;
        p.qCd = ult.cooldown || CH.icegodmelon.ult.cooldown;
        const mx = Number.isFinite(inp.mx) ? inp.mx : p.x + p.facing * 600;
        const my = Number.isFinite(inp.my) ? inp.my : p.y;
        const dx = mx - p.x, dy = my - p.y, len = Math.hypot(dx, dy) || 1;
        const sp = MOVE_SPEED * (ult.speedMul || CH.icegodmelon.ult.speedMul);
        m.nebulas.push({ x: p.x, y: p.y - (ult.spawnUp || 300), vx: (dx / len) * sp, vy: (dy / len) * sp, life: ult.dur || 8, t: 0, ow: p.i });
        p.kick = 1;
      }
    } else if (ult && ult.kind === 'squashquake') {
      // Q聚爆狂澜（究极聚爆窝瓜）：10秒冷却（开局即进入冷却）——仅当自身位于敌人上方时才能施放：瞬移至最近敌人的高度+超大等腰梯形范围伤害1800+【核爆樱桃爆炸】：
      // 半径600内3600伤害+半径500红黑【辐射】场（8秒，每帧对碰到敌人(8-存在秒数)*2伤害）+36枚核能爆破子弹环形散射（150%弹速/200%弹体，碰敌人或地面爆炸：半径150、300伤害）
      if (p.qBuf > 0 && p.qCd <= 0 && !frozen && !stLock) {
        if (!aboveNearestFoe(m, p)) p.qBuf = 0; // 不在敌人上方：按键缓冲取消（避免回到上方后延迟自动补放）
        else {
        p.qBuf = 0;
        p.qCd = ult.cooldown || CH.squashblast.ult.cooldown;
        teleportToEnemyHeight(m, p);
        trapezoidDamage(m, p.x, p.y, ult.trapBottom, ult.trapTop, ult.trapH, ult.trapDmg, p.i);
        const N = ult.nuke || CH.squashblast.ult.nuke;
        // 【核爆樱桃爆炸】：半径600内敌人3600伤害
        m.fx.push({ t: 'nukeblast', x: p.x, y: p.y, dir: 0 });
        m.shake = Math.max(m.shake || 0, 16);
        for (const e of m.players) {
          if (e.i === p.i || e.dead) continue;
          if (m.br != null && p.i !== m.br.prey && e.i !== m.br.prey) continue;
          if (Math.hypot(e.x - p.x, (e.y - 31.5) - (p.y - 31.5)) <= N.r + PW) {
            dealDamage(m, e, N.dmg, p.i);
            e.hurtTimer = G.hurt.hit;
            pushHitFx(m, e, e.x, e.y - 34.75, Math.sign(e.x - p.x) || 0);
          }
        }
        // 半径500红黑【辐射】场：持续5秒，越来越透明，期间每帧对碰到敌人造成(5-存在秒数)伤害
        m.radiations.push({ x: p.x, y: p.y - 20, t: N.radDur || 5, dur: N.radDur || 5, mul: N.radDmgMul || 1, r: N.radR || 500, ow: p.i });
        // 向自身周围一圈射出36枚核能爆破子弹：150%弹速、200%弹体、正常飞行（非投手），碰敌人或地面爆炸（半径300、450伤害）
        const cnt = N.bullets || 36, spd = BULLET_SPEED * (N.bSpeedMul || 1.5);
        const bsz = 24.5 * (N.bSizeMul || 2);
        for (let k = 0; k < cnt; k++) {
          const a = (k / cnt) * Math.PI * 2;
          m.bullets.push({
            x: p.x, y: p.y - 34.75,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            owner: p.i, dmg: 0, bt: BULLET_TYPES.indexOf('nukeb'),
            r: bsz / 2, sz: bsz, life: 3.5, nukeBlast: true,
            blastR: N.blastR || 300, blastDmg: N.blastDmg || 450,
          });
        }
        p.kick = 1;
        }
      }
    } else if (p.qBuf > 0 && ult && p.qCharges >= ult.minCharges && p.qLockT <= 0 && p.qLockAnim <= 0 && !frozen && !stLock) { // 完全冰冻中不能攻击
      p.qBuf = 0;
      const foe = m.players[aimFoeIndex(m, p)] || m.players[1 - p.i];
      if (foe && !foe.dead) {
        p.qDmg = p.qCharges * ult.dmgPerCharge + ult.offset; // 充能层数*3500-1000
        p.qCharges = 0;
        p.qLockT = ult.delay || 1; // 准心追踪，动画与强化E一致
        p.qLockAnim = 0;
        p.qLockTarget = aimFoeIndex(m, p); // 记录锁定目标（准心与结算一致）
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
      p.qLockTarget = aimFoeIndex(m, p); // 跟踪期间刷新目标
      if (p.qLockT <= 0) { p.qLockT = 0; p.qLockAnim = G.lock.animSec; } // 0.18s放大 + 0.22s缩小
    } else if (p.qLockAnim > 0) {
      p.qLockAnim -= DT;
      if (p.qLockAnim <= 0) {
        p.qLockAnim = 0;
        const foe = m.players[p.qLockTarget != null ? p.qLockTarget : aimFoeIndex(m, p)] || m.players[1 - p.i];
        p.qLockTarget = null;
        if (foe && !foe.dead && p.qDmg > 0) {
          dealDamage(m, foe, p.qDmg, p.i); // 应用受伤减免
          cattailHit(m, p);
          foe.hurtTimer = G.hurt.hit;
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
      p.magTick += G.magnet.tickSec; // 余量累加：抵消DT浮点漂移，保证精确每0.1秒一跳
      const cx = p.x, cy = p.y - 34.75;
      for (const foe2 of m.players) {
        if (foe2.i === p.i || foe2.dead) continue;
        const nx = Math.max(foe2.x - PW, Math.min(cx, foe2.x + PW));
        const ny = Math.max(foe2.y - PH, Math.min(cy, foe2.y));
        const dx = cx - nx, dy = cy - ny;
        const mr = p.magR || 600;
        if (dx * dx + dy * dy <= mr * mr) {
          const magDmg = (w.ability && w.ability.tickDmg) || G.magnet.defaultTickDmg;
          dealDamage(m, foe2, magDmg, p.i); // 应用受伤减免
          cattailHit(m, p);
          foe2.hurtTimer = G.hurt.tick;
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
/** 掉血粒子特效：同一角色每帧最多爆出3份（一份=一次粒子爆发；多次受击合并，防粒子风暴） */
function pushHitFx(m: Match, p: Player, x: number, y: number, dir: number) {
  if ((p.hitFxN || 0) >= constants.game.hitFxPerFrame) return;
  p.hitFxN = (p.hitFxN || 0) + 1;
  m.fx.push({ t: 'hit', x, y, dir });
}

function dealDamage(m: Match, target: Player, dmg: number, srcI?: number) {
  if (m.br != null && srcI != null) {
    const prey = m.br.prey;
    if (srcI !== prey && target.i !== prey) return 0; // 追捕者之间：不造成伤害
    if (srcI === prey) dmg *= m.br.dmgMul || 1; // 猎物伤害×N
  }
  const real = Math.max(0, Math.round(dmg * (target.dmgRed || 1)));
  target.hp = Math.max(0, target.hp - real);
  recordDummy(m, target, real);
  return real;
}

/** 【击退子弹】：把敌人沿子弹移动方向（水平分量）推动 knock 像素；推入地面/平台体则上浮到表面 */
function applyKnock(p: Player, b: Bullet) {
  if (!b.knock || (p.dummy && !p.dummyLive)) return;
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

/** 大子弹消失散射（究极黑橄榄Q）：向前方180°（与子弹方向夹角±90°）内每18°一个方向、每方向散射6颗、沿射线依次错开24px（彼此有间隔），直线飞行的小橄榄弹 */
function scatterOnDeath(m: Match, b: Bullet) {
  const UQ = CH.ultimatehelmetgatling.ult;
  const per = UQ.scCount || 6, stepDeg = UQ.scStepDeg || 18; // 每方向6颗、每18°一个方向
  const span = (UQ.scSpanDeg || 180) * Math.PI / 180;        // 前方180°（±90°）
  const base = Math.atan2(b.vy || 0, b.vx || 1);             // 原子弹飞行方向
  const rays = Math.max(1, Math.round(span / (stepDeg * Math.PI / 180)) + 1); // 11个方向
  const start = base - span / 2;
  const gap = constants.game.star.scatterGap; // 每方向内6颗沿射线依次错开24px（彼此有间隔，同旧版风格）
  for (let r = 0; r < rays; r++) {
    const ang = start + r * (stepDeg * Math.PI / 180);
    const ux = Math.cos(ang), uy = Math.sin(ang);
    for (let k = 0; k < per; k++) {
      m.bullets.push({
        x: b.x + ux * (k * gap), y: b.y + uy * (k * gap),
        vx: ux * BULLET_SPEED, vy: uy * BULLET_SPEED,
        owner: b.owner, life: G.bulletLife, dmg: b.scDmg || UQ.scDmg, bt: b.scBt, r: 0,
        knock: b.scKnock || UQ.scKnock, // 散射小弹同为【击退子弹】（击退点50）
      });
    }
  }
}

/* ---------------- 魔法猫尾草：僚机 ---------------- */
const D = constants.ui.drone;
/** 召唤僚机：从召唤者头顶上方200像素处生成，降落到角色高度后跟随并水平射击，持续 life 秒 */
function summonDrone(m: Match, p: Player, life: number) {
  if (!m.drones) m.drones = [];
  if (m.drones.length >= 8) return; // 并发上限：僚机最多同时8架
  m.drones.push({
    ow: p.i,
    x: p.x,
    y: p.y - RING_R - D.spawnOffsetY, // 头顶上方spawnOffsetY像素
    state: 'fall',
    fireT: D.fireInterval, // 首轮齐射计时
    life: life || constants.ui.drone.lifetime, // 僚机持续5秒
    dir: p.facing || 1, // 攻击方向（跟随主人移动趋势，随齐射更新；贴图与悬停侧同步）
  });
  m.fx.push({ t: 'muzzle', x: p.x, y: p.y - RING_R - D.summonFxY, dir: 0 });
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
  const sp = BULLET_SPEED * D.speedMul;                  // 普通子弹速度150%
  const bt = Math.max(0, BULLET_TYPES.indexOf('cattail'));
  const px = -uy, py = ux;                        // 垂直于弹道方向的排列轴（保持"一列三个"）
  for (let k = -1; k <= 1; k++) {
    m.bullets.push({
      x: d.x + px * D.columnGap * k, y: d.y + py * D.columnGap * k,
      vx: ux * sp, vy: uy * sp,
      owner: d.ow, life: G.bulletLife, dmg: D.bulletDmg, bt, r: D.bulletRadius,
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
      d.x += (Math.max(40, Math.min(ARENA.w - 40, ow.x)) - d.x) * Math.min(1, D.fallLerp * DT);
      if (d.y >= ty) { d.state = 'hover'; d.fireT = D.fireInterval; }
    } else {
      // 跟随：悬停在攻击方向一侧（随移动趋势同步）；贴墙时夹紧在场景内，避免僚机越界导致子弹出膛即被清除
      const tx = Math.max(40, Math.min(ARENA.w - 40, ow.x + (d.dir || ow.facing || 1) * D.hoverOffset));
      d.x += (tx - d.x) * Math.min(1, D.followLerp * DT);
      d.y += (ty - d.y) * Math.min(1, D.followLerp * DT);
      d.fireT -= DT;
      if (d.fireT <= 0) {
        // 僚机是自主单位：主人被完全冰冻时依然攻击（仅主人死亡/僚机寿命到期才停止）
        fireDroneColumn(m, d, ow);
        d.fireT += D.fireInterval;
      }
    }
  }
}

/** 猫尾草Q特殊状态：命中计数，每满4次召唤一架僚机（主人的攻击命中计入；僚机自身的子弹不计，防止"弹生僚机"正反馈无限增殖） */
function cattailHit(m: Match, owner: any, src?: any) {
  if (!owner || !(owner.drs > 0)) return;
  if (src && src.fromDrone) return; // 僚机子弹命中不计入召唤计数
  owner.dronHits = (owner.dronHits || 0) + 1;
  if (owner.dronHits >= CH.magiccattail.ult.hitsPer) { // 命中3次即召唤
    owner.dronHits = 0;
    summonDrone(m, owner, 5);
  }
}

/** 【辐射】场推进（究极聚爆窝瓜Q核爆樱桃爆炸）：持续5秒越来越透明，每帧对碰到的敌人造成(5-存在秒数)*mul伤害 */
function stepRadiations(m: Match) {
  for (let i = (m.radiations || []).length - 1; i >= 0; i--) {
    const r = m.radiations[i];
    const ow = m.players[r.ow];
    if (ow && ow.dead) { m.radiations.splice(i, 1); continue; } // 施放者死亡：辐射场消散
    const dmg = Math.max(0, r.t) * (r.mul || 1); // (5-存在秒数)*mul = 剩余秒*mul：刚生成5/帧递减至0
    if (dmg > 0) {
      for (const e of m.players) {
        if (e.i === r.ow || e.dead) continue;
        if (m.br != null && r.ow !== m.br.prey && e.i !== m.br.prey) continue;
        if (Math.hypot(e.x - r.x, (e.y - 31.5) - r.y) <= (r.r || 400) + PW * 0.5) {
          dealDamage(m, e, dmg, r.ow);
          e.hurtTimer = G.hurt.hit;
        }
      }
    }
    r.t -= DT;
    if (r.t <= 0) m.radiations.splice(i, 1);
  }
}

/** 极寒星云推进（究极冰神西瓜Q）：按初速移动、寿命8秒；每0.1秒在横向±150px内生成1发50%~150%大小冰瓜弹（无初速度，重力下落） */
function stepNebulas(m: Match) {
  for (let i = m.nebulas.length - 1; i >= 0; i--) {
    const n = m.nebulas[i];
    const ow = m.players[n.ow];
    if (ow && ow.dead) { m.nebulas.splice(i, 1); continue; } // 主人死亡：星云立即消散
    // 持续追踪施放者当前鼠标上方200像素的目标点（速度75%玩家移速，接近时减速悬停）
    const cin = (m as any).curInputs && (m as any).curInputs[n.ow];
    if (cin && cin.mx != null && cin.my != null) {
      const U = CH.icegodmelon.ult;
      const tx = cin.mx, ty = cin.my - (U.hoverUp || 200);
      const sp = constants.game.moveSpeed * (U.speedMul || 0.75);
      const dx = tx - n.x, dy = ty - n.y, L = Math.hypot(dx, dy);
      if (L > 1) {
        const step = Math.min(L, sp * DT); // 单帧位移上限：接近目标点时减速悬停，避免过冲振荡
        n.vx = dx / L * sp; n.vy = dy / L * sp;
        n.x += dx / L * step; n.y += dy / L * step;
      } else { n.vx = 0; n.vy = 0; }
    }
    n.life -= DT;
    n.t += DT;
    if (n.life <= 0) { m.nebulas.splice(i, 1); continue; }
    if (n.t >= CH.icegodmelon.ult.spawnEvery) {
      n.t = 0;
      const U = CH.icegodmelon.ult;
      const bx = clamp(n.x + (m.rnd() * 2 - 1) * U.spawnHalf, 20, ARENA.w - 20);
      const szMul = U.sizeMin + m.rnd() * (U.sizeMax - U.sizeMin); // 50%~150%倍率
      m.bullets.push({
        x: bx, y: n.y,
        vx: 0, vy: 0, // 无初速度：仅受重力下落
        owner: n.ow, dmg: 0, bt: BULLET_TYPES.indexOf('icegodmelon'), r: 0,
        life: 1.5, lob: true, sz: constants.ui.bulletDraw.icegodmelon * szMul, // 绝对绘制尺寸=基准36.75×倍率
        iceMelon: true, fzAdd: G.iceMelon.fzAdd,
        blastR: G.iceMelon.blastR, blastDmg: G.iceMelon.blastDmg,
      });
    }
  }
}

function stepBullets(m: Match) {
  for (let i = m.bullets.length - 1; i >= 0; i--) {
    const b = m.bullets[i];
    b.life -= DT;
    const br = b.r || BULLET_HIT_R[b.bt] || 0; // 碰撞半径：优先弹体自带r，否则按类型回退（渲染尺寸的一半）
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
      // 【追踪子弹】：150像素内有敌人→锁定距离最近的敌人变为【全图追踪子弹】（不切换直至其死亡）
      let foeS: any = null;
      if (b.lockIdx != null) {
        const lt = m.players[b.lockIdx];
        if (lt && !lt.dead) foeS = lt; else b.lockIdx = null; // 锁定目标死亡：不再追踪
      }
      if (!foeS) {
        const nf = m.players[nearestFoeIndex(m, b.owner)] || m.players[1 - b.owner];
        if (nf && !nf.dead) {
          const dcn = Math.hypot(b.x - nf.x, b.y - (nf.y - 31.5));
          const ow = m.players[b.owner];
          const foeInField = !!(b.basic && ow && (ow.magT || 0) > 0
            && (b.phaseT == null || b.phaseT <= 0)
            && Math.hypot(nf.x - ow.x, nf.y - ow.y) <= (ow.magR || G.magnet.defaultRadius));
          if (foeInField || dcn <= SPRUCE_TRACK_R) { b.lockIdx = nf.i; foeS = nf; }
        }
      }
      let sp;
      if (b.phaseT != null) {
        b.phaseT -= DT;
        sp = (b.phaseT > 0 ? BULLET_SPEED * constants.game.star.slowMul : b.aimSpd);
      } else {
        sp = Math.hypot(b.vx, b.vy) || BULLET_SPEED; // 散射弹：无两段制，追踪时保持原弹速
      }
      let homing = false;
      if (b.track && foeS && !foeS.dead) { // 已锁定：全图持续追踪
        const dx = foeS.x - b.x, dy = (foeS.y - 31.5) - b.y, l = Math.hypot(dx, dy) || 1;
        b.vx = (dx / l) * sp; b.vy = (dy / l) * sp;
        homing = true;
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
      // 【追踪子弹】锁定：150像素内锁定最近敌人→全程追踪不切换（trackAlways的Q出生即锁定）
      let foe: any = null;
      if (b.lockIdx != null) {
        const lt = m.players[b.lockIdx];
        if (lt && !lt.dead) foe = lt; else b.lockIdx = null;
      }
      if (!foe) {
        const nf = m.players[nearestFoeIndex(m, b.owner)] || m.players[1 - b.owner];
        if (nf && !nf.dead) {
          const dcn = Math.hypot(b.x - nf.x, b.y - (nf.y - 31.5));
          if (b.trackAlways || dcn <= SPRUCE_TRACK_R) { b.lockIdx = nf.i; foe = nf; }
        }
      }
      const sp = Math.hypot(b.vx, b.vy) || BULLET_SPEED;
      if (foe && !foe.dead) {
        const cx = foe.x, cy = foe.y - 31.5; // 判定框中心
        const dc = Math.hypot(b.x - cx, b.y - cy);
        if (foe) {
          const dx = cx - b.x, dy = cy - b.y, l = Math.hypot(dx, dy) || 1;
          b.vx = (dx / l) * sp; b.vy = (dy / l) * sp; // 弹速不变，方向指向敌人
        }
        const cr = b.cr || SPRUCE_TICK_CR;
        const nx = Math.max(foe.x - PW, Math.min(b.x, foe.x + PW));
        const ny = Math.max(foe.y - PH, Math.min(b.y, foe.y));
        const ddx = b.x - nx, ddy = b.y - ny;
        if (ddx * ddx + ddy * ddy <= cr * cr && b.tickT <= 0) {
          b.tickT += b.tick; // 余量累加：抵消DT浮点漂移，保证精确每0.1秒一跳
          dealDamage(m, foe, b.dmg, b.owner); // 应用受伤减免
          cattailHit(m, m.players[b.owner], b);
          foe.hurtTimer = G.hurt.tick;
          foe.fz = (foe.fz || 0) + (b.freezeAdd || G.spruce.freezeAdd); // 每帧+1冻结值
          if (foe.fz > (foe.fzCrit || G.freeze.critBase) && foe.fzT <= 0) {
            foe.fzT = FREEZE_DUR;      // 超过冻结临界：冻结3秒
            foe.fzCrit = (foe.fzCrit || G.freeze.critBase) + G.freeze.critStep; // 每【冻结】一次临界+100
          }
          const owner = m.players[b.owner];
          if (owner) owner.energy = (owner.energy || 0) + (b.energyAdd || G.spruce.energyAdd); // 为自身+1能量
          pushHitFx(m, foe, b.x, b.y, Math.sign(b.vx) || 0);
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
        if (b.lob) b.vy += (G.gravity * DT) / n; // 【投手类子弹】受重力（分段内按比例积分）
        b.x += (b.vx * DT) / n;
        b.y += ((b.vy || 0) * DT) / n;
        dead = b.x < -60 - br || b.x > ARENA.w + 60 + br
          || b.y < -80 - br || b.y > ARENA.h + 80 + br
          || b.y >= ARENA.ground; // 子弹打到地面消失（平台不拦截，直接穿过）；毁灭菇弹落地面时于该处触发爆炸
        if (dead && (b.smokeBomb || b.nukeBlast) && b.y >= ARENA.ground) blastFieldBullet(m, b); // 烟雾弹/核能爆破子弹落地面爆炸
        if (dead) break;
        // 穿透弹命中冷却（究极黑橄榄大子弹）：hitT>0 期间不再结算命中，防止同一敌人在判定框内连续多帧重复触发
        if ((b.hitT || 0) > 0) b.hitT -= DT / n; // 分段推进按比例递减
        for (const p of m.players) {
          if (p.dead || p.i === b.owner) continue;
          if (m.br != null && b.owner !== m.br.prey && p.i !== m.br.prey) continue; // 大逃杀：追捕者的子弹不阻挡/不伤其他追捕者
          if ((b.hitT || 0) > 0) break; // 命中冷却中：跳过全部敌人判定
          if (b.x + br > p.x - PW && b.x - br < p.x + PW && b.y + br > p.y - PH && b.y - br < p.y) {
            if (b.smokeBomb || b.nukeBlast) {
              // 烟雾弹/核能爆破子弹：碰到敌人爆炸（半径300内450伤害），然后消失
              blastFieldBullet(m, b);
              dead = true;
              break;
            }
            if (b.iceMelon) {
              // 冰神西瓜弹：命中不造成伤害并消失——命中施加冻结值；普攻弹命中减少E/Q各0.5秒冷却，然后消失冰爆
              addFzVal(m, p, b.fzAdd);
              if (b.basic) {
                const ow = m.players[b.owner];
                if (ow) ow.qCd = Math.max(0, ow.qCd - 0.3); // 普攻命中减Q 0.3秒冷却（E不减）
              }
              iceMelonBlast(m, b);
              dead = true;
              break;
            }
            if (b.shell) {
              // 毁灭菇弹：命中造成1800伤害（同普通命中：击退+受击闪白），并触发[毁灭菇爆炸]
              dealDamage(m, p, b.dmg, b.owner); // 应用受伤减免并记录木桩统计
              cattailHit(m, m.players[b.owner], b);
              p.hurtTimer = G.hurt.hit;
              if (!p.dummy || p.dummyLive) { p.vx += Math.sign(b.vx) * G.knockback.impulse; p.vy = Math.min(p.vy, G.knockback.lift); } // 实战木桩可被击退；打靶木桩免击退
              pushHitFx(m, p, b.x, b.y, Math.sign(b.vx));
              doomBlast(m, b.x, b.y, b.owner);
              b.shell = false;
            } else {
              // 究极杨桃磁场联动：普攻弹（basic）命中时，若敌人在自身磁场内则伤害×3
              let hitDmg = b.dmg;
              const ow0 = m.players[b.owner];
              if (b.basic && ow0 && (ow0.magT || 0) > 0) {
                const mr = ow0.magR || 600;
                if (Math.hypot(p.x - ow0.x, p.y - ow0.y) <= mr) hitDmg = b.dmg * constants.game.star.dmgMul;
              }
              dealDamage(m, p, hitDmg, b.owner); // 应用受伤减免并记录木桩统计
              cattailHit(m, m.players[b.owner], b);
              p.hurtTimer = G.hurt.hit;
              if (b.sunGain) addSun(m, m.players[b.owner], b.sunGain); // 阳光卷心菜子弹命中敌人获得阳光
              // 【击退子弹】：把敌人沿子弹移动方向推动 knock 像素；其余子弹保持原有冲量反馈
              if (b.knock) applyKnock(p, b);
              else if (!p.dummy || p.dummyLive) { p.vx += Math.sign(b.vx) * G.knockback.impulse; p.vy = Math.min(p.vy, G.knockback.lift); } // 实战木桩可被击退；打靶木桩免击退
              if (b.freezeAdd) { // 一次性弹附加冻结值（究极仙人掌水晶尖刺：每发+50）
                p.fz = (p.fz || 0) + b.freezeAdd;
                if (p.fz > (p.fzCrit || G.freeze.critBase) && p.fzT <= 0) {
                  p.fzT = FREEZE_DUR;                  // 超过冻结临界：冻结1.5秒
                  p.fzCrit = (p.fzCrit || G.freeze.critBase) + G.freeze.critStep;  // 每【冻结】一次临界+100
                }
              }
              const owner = m.players[b.owner];
              if (owner && owner.qCharges !== undefined) owner.qCharges++; // 普攻命中积攒1点Q充能（无上限）
              pushHitFx(m, p, b.x, b.y, Math.sign(b.vx));
            }
            // 穿透弹（究极黑橄榄大子弹）：命中后不消失，剩余次数-1；次数耗尽才消失
            if (b.pierce != null) {
              b.pierce--;
              b.hitT = G.pierce.hitCdFrames * DT; // 命中冷却1帧：跳过判定框内的连续帧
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
      if (b.iceMelon && !b.iceBlasted) iceMelonBlast(m, b); // 冰瓜弹消失（落地/寿命/出界）触发冰爆（命中时已爆过则跳过）
      if (b.shell) doomBlast(m, Math.max(0, Math.min(ARENA.w, b.x)), Math.max(0, Math.min(ARENA.h, b.y)), b.owner); // 弹道消失（寿命/出界）也触发
      if (b.scBt) scatterOnDeath(m, b); // 消失散射（究极黑橄榄Q大子弹：寿命到期/出界/命中5次耗尽）
      m.bullets.splice(i, 1);
    }
  }
}

/** 【冻结值】施加（公用）：累积，超过冻结临界且未冻结时进入冻结（临界+100） */
function addFzVal(m: Match, p: Player, n: number) {
  p.fz = (p.fz || 0) + n;
  if (p.fz > (p.fzCrit || G.freeze.critBase) && p.fzT <= 0) {
    p.fzT = FREEZE_DUR;
    p.fzCrit = (p.fzCrit || G.freeze.critBase) + G.freeze.critStep;
  }
}

/** E极寒弹幕（究极冰神西瓜）：向鼠标±5°内均匀发射10发投手弹（同普攻，stAdd=3） */
function fireMelonSpray(m: Match, p: Player, w: any, inp: InputState, ab: any) {
  const U = CH.icegodmelon.ability;
  const sx = p.x, sy = p.y - RING_R;
  const v = (w.speed || BULLET_SPEED) * (w.speedMul || 1);
  const g = G.gravity;
  const mx = Number.isFinite(inp.mx) ? inp.mx : p.x + p.facing * 600;
  const my = Number.isFinite(inp.my) ? inp.my : sy;
  const dx = mx - sx, d = Math.abs(dx), yUp = sy - my;
  const disc = v * v * v * v - g * (g * d * d + 2 * yUp * v * v);
  const th = d < 1 ? Math.PI / 2 : (disc < 0 ? Math.PI / 4 : Math.atan((v * v - Math.sqrt(disc)) / (g * d)));
  const dir = dx >= 0 ? 1 : -1;
  const spread = (U.spreadDeg || 5) * Math.PI / 180;
  const shots = U.shots || 10;
  for (let k = 0; k < shots; k++) {
    const off = shots > 1 ? -spread + (2 * spread) * k / (shots - 1) : 0; // ±5°均匀分布
    const a = th + off;
    m.bullets.push({
      x: sx, y: sy,
      vx: Math.cos(a) * v * dir, vy: -Math.sin(a) * v,
      owner: p.i, dmg: 0, bt: BULLET_TYPES.indexOf('icegodmelon'), r: 0,
      life: w.life || G.iceMelon.blastR, lob: true,
      sz: constants.ui.bulletDraw.icegodmelon * (U.szMul || 1), // E弹大小200%（基准36.75×2=73.5）
      iceMelon: true, fzAdd: w.fzAdd || G.iceMelon.fzAdd,
      blastR: w.blastR || G.iceMelon.blastR, blastDmg: w.blastDmg || G.iceMelon.blastDmg,
      stAdd: ab.stAdd || G.spaceTime.burstAdd, // E弹：爆炸直接+3超时空值
    });
  }
}

/** [冰爆]（究极冰神西瓜弹消失）：半径75内敌人300伤害+20冻结值；
 *  E弹（stAdd>0）直接为范围内敌人+3【超时空值】；普攻/Q弹【扩散超时空值】：
 *  范围内存在超时空值>0的敌人时，范围内所有敌人+1.5。视觉由 fx 'iceblast' 渲染（淡青色爆圈） */
/** 场域爆炸弹（烟雾弹/核能爆破子弹）：半径300内450伤害 */
function blastFieldBullet(m: Match, b: Bullet) {
  if (b.smokeBlasted) return;
  b.smokeBlasted = true;
  m.fx.push({ t: b.nukeBlast ? 'nukebBlast' : 'smokeblast', x: b.x, y: b.y, dir: 0, r: b.blastR || b.smokeR || 300 });
  m.shake = Math.max(m.shake || 0, 8);
  for (const e of m.players) {
    if (e.i === b.owner || e.dead) continue;
    if (m.br != null && b.owner !== m.br.prey && e.i !== m.br.prey) continue;
    if (Math.hypot(e.x - b.x, (e.y - 31.5) - b.y) <= (b.blastR || b.smokeR || 300) + PW * 0.5) {
      dealDamage(m, e, b.blastDmg || b.smokeDmg || 450, b.owner);
      e.hurtTimer = G.hurt.hit;
      pushHitFx(m, e, e.x, e.y - 34.75, Math.sign(e.x - b.x) || 0);
    }
  }
}

/** 敌人上方判定（究极聚爆窝瓜普攻/Q释放条件）：自身位于最靠近敌人的正上方区域（横向±250内且脚底高于敌人脚底） */
function aboveNearestFoe(m: Match, p: Player): boolean {
  const fi = aimFoeIndex(m, p);
  const foe = m.players[fi];
  if (!foe || foe.dead) return false;
  return p.y < foe.y - 5; // 仅判定高度（自身高于敌人），无横向限制
}

/** 瞬移至最靠近自身的敌人的高度（x不变，y对齐敌人脚底）：最近存活敌人（大逃杀按敌我阵营选取） */
function teleportToEnemyHeight(m: Match, p: Player) {
  const fi = aimFoeIndex(m, p);
  const foe = m.players[fi];
  if (!foe || foe.dead) return; // 无存活敌人：原地不动
  const ty = clamp(foe.y, 80, ARENA.ground);
  if (Math.abs(ty - p.y) > 1) {
    m.fx.push({ t: 'teleport', x: p.x, y: p.y, dir: 0, x2: p.x, y2: ty });
    p.y = ty;
  }
  p.vy = 0;
  p.onGround = true;
  p.jumpsLeft = p.maxJumps;
}

/** 向下找最靠近自身的地面并瞬移至那里（x不变）：从脚下起向下扫描 solid 平台与地面，落点=y置顶面+vy归零 */
function teleportDown(m: Match, p: Player) {
  const startY = p.y;
  let bestY = ARENA.ground; // 默认落地面
  for (const pl of PLATFORMS) {
    if (!pl.solid) continue; // 仅实体平台（非单向板）能承接瞬移
    if (p.x + PW <= pl.x || p.x - PW >= pl.x + pl.w) continue; // x不在平台范围
    if (pl.y >= startY - 0.01 && pl.y < bestY) bestY = pl.y; // 取脚下最近的平台顶
  }
  if (bestY !== startY) {
    m.fx.push({ t: 'teleport', x: p.x, y: startY, dir: 0, x2: p.x, y2: bestY });
    p.y = bestY;
    p.vy = 0;
    p.onGround = true;
    p.jumpsLeft = p.maxJumps;
  }
}

/** 以(cx,footY)为中心的等腰梯形范围伤害：下底bottomW在脚底、上底topW在高h处，半宽随高度线性插值 */
function trapezoidDamage(m: Match, cx: number, footY: number, bottomW: number, topW: number, h: number, dmg: number, owner: number) {
  m.fx.push({ t: 'trapblast', x: cx, y: footY, dir: 0, bw: bottomW, tw: topW, th: h });
  m.shake = Math.max(m.shake || 0, Math.min(14, 4 + dmg / 400));
  for (const e of m.players) {
    if (e.i === owner || e.dead) continue;
    if (m.br != null && owner !== m.br.prey && e.i !== m.br.prey) continue; // 大逃杀：追捕者不伤追捕者
    const ecx = e.x, ecy = e.y - 31.5; // 敌人中心
    const dy = footY - ecy; // 敌人中心相对脚底的高度（0=同层，h=顶）
    if (dy < 0 || dy > h + PH * 0.5) continue; // 高度带外（含半身宽容差）
    const t = Math.min(1, Math.max(0, dy / h));
    const halfW = bottomW / 2 + (topW / 2 - bottomW / 2) * t;
    const dist = Math.abs(ecx - cx);
    if (dist <= halfW + PW) { // 水平在梯形内（含自身半宽判定宽容）
      dealDamage(m, e, dmg, owner);
      e.hurtTimer = G.hurt.hit;
      pushHitFx(m, e, e.x, e.y - 34.75, Math.sign(e.x - cx) || 0);
    }
  }
}

function iceMelonBlast(m: Match, b: Bullet) {
  b.iceBlasted = true;
  m.fx.push({ t: 'iceblast', x: b.x, y: b.y, dir: 0 });
  const foes: Player[] = [];
  for (const p of m.players) {
    if (p.i === b.owner || p.dead) continue;
    if (m.br != null && b.owner !== m.br.prey && p.i !== m.br.prey) continue; // 大逃杀：追捕者间不触发
    const cx = Math.max(p.x - PW, Math.min(b.x, p.x + PW));
    const cy = Math.max(p.y - PH, Math.min(b.y, p.y));
    const dx = b.x - cx, dy = b.y - cy;
    if (dx * dx + dy * dy <= b.blastR * b.blastR) foes.push(p);
  }
  const anySt = foes.some((p) => (p.stv || 0) > 0);
  for (const p of foes) {
    dealDamage(m, p, b.blastDmg, b.owner); // 应用受伤减免
    addFzVal(m, p, b.fzAdd || G.iceMelon.fzAdd);
    if ((p.stvImmuneT || 0) > 0) { /* 传送锁定+3秒免疫：不叠加超时空值 */ }
    else if (b.stAdd) p.stv = (p.stv || 0) + b.stAdd; // E弹：直接施加3【超时空值】
    else if (anySt && (p.stvImmuneT || 0) <= 0) p.stv = (p.stv || 0) + G.iceMelon.spreadAdd; // 【扩散超时空值】
    p.hurtTimer = G.hurt.hit;
    pushHitFx(m, p, p.x, p.y - 34.75, Math.sign(p.x - b.x) || 0);
  }
}

/** [毁灭菇爆炸]：半径400内对敌人造成1800伤害；视觉由 fx 'doomblast' 渲染（爆炸云图+半透明淡紫覆盖圈） */
function doomBlast(m: Match, x: number, y: number, owner: number) {
  const R = G.doom.blastRadius, DMG = G.doom.blastDmg;
  for (const p of m.players) {
    if (p.i === owner || p.dead) continue;
    if (m.br != null && owner !== m.br.prey && p.i !== m.br.prey) continue; // 大逃杀：追捕者爆炸不伤其他追捕者
    const cx = Math.max(p.x - PW, Math.min(x, p.x + PW));
    const cy = Math.max(p.y - PH, Math.min(y, p.y));
    const dx = x - cx, dy = y - cy;
    if (dx * dx + dy * dy <= R * R) {
      dealDamage(m, p, DMG, owner); // 应用受伤减免
      cattailHit(m, m.players[owner]);
      p.hurtTimer = G.hurt.hit;
      pushHitFx(m, p, p.x, p.y - 34.75, Math.sign(p.x - x) || 0);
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
      dealDamage(m, p, b.blastDmg, owner); // 应用受伤减免
      cattailHit(m, m.players[b.owner], b);
      p.hurtTimer = G.hurt.hit;
      pushHitFx(m, p, p.x, p.y - 34.75, Math.sign(p.x - x) || 0);
    }
  }
  m.fx.push({ t: b.sunMeteor ? 'sunblast' : 'starmeteor', x, y, dir: 0 });
  // 360°内每10°共36个方向，每方向散射4颗（沿射线依次错开24px），只会直线移动；
  // 太阳神流星（sunMeteor标志）落地无散射（与杨桃流星不同）
  const n = b.sunMeteor ? 0 : (b.rays || CH.ultimatestar.ult.rays), per = b.sunMeteor ? 0 : (b.perRay || CH.ultimatestar.ult.perRay);
  for (let a = 0; a < n; a++) {
    const ang = (a / n) * Math.PI * 2;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    for (let k = 0; k < per; k++) {
      m.bullets.push({
        x: x + ux * (k * constants.game.star.scatterGap), y: y + uy * (k * constants.game.star.scatterGap),
        vx: ux * BULLET_SPEED, vy: uy * BULLET_SPEED,
        owner, life: G.bulletLife, dmg: b.scatterDmg || CH.ultimatestar.ult.scatterDmg, bt: b.sbt, r: STAR_CR, sz: constants.game.star.scatterSize,
        track: true, // 【追踪子弹】：150像素内有敌人则追踪
      });
    }
  }
}

function checkRoundEnd(m: Match) {
  if (m.phase !== 'fight') return;
  if (m.melee) {
    // 大混战：血量归零的CPU立即标记死亡（倒地+KO特效），剩1名存活即获胜（单局定胜负）
    for (const p of m.players) {
      if (!p.dead && !p.dummy && p.hp <= 0) {
        p.dead = true;
        // 清除死者特效残留：磁场/锁定准心/扫射/冻结/毁灭菇/太阳神Q状态（drones由ow.dead清理、光圈在更新循环中消散）
        p.magT = 0; p.magTick = 0;
        p.lockT = 0; p.lockAnim = 0; p.lockTarget = null;
        p.qLockT = 0; p.qLockAnim = 0; p.qLockTarget = null; p.qDmg = 0;
        p.sweepE = null; p.sweepQ = null;
        p.fzT = 0; p.fz = 0; p.fzCrit = 0;
        p.doomState = 0; p.qStateT = 0; p.drs = 0;
        p.bigshotFire = null; p.sweepBurst = null;
        const w = m.players[m.winner >= 0 ? m.winner : 0];
        m.fx.push({ t: 'ko', x: p.x, y: p.y, dir: w ? Math.sign(w.x - p.x) || 1 : 1 });
      }
    }
    if (m.br != null) {
      // 大逃杀：猎物死亡→追捕者胜（winner=-2）；全部追捕者死亡→猎物胜
      const prey = m.players[m.br.prey];
      const huntersAlive = m.players.some((p) => p.i !== m.br.prey && !p.dead && p.hp > 0);
      if (!huntersAlive) { m.winner = m.br.prey; m.phase = 'matchEnd'; }
      else if (prey.dead || prey.hp <= 0) { m.winner = -2; m.phase = 'matchEnd'; }
      return;
    }
    const alive = m.players.filter((p) => !p.dead && p.hp > 0);
    if (alive.length <= 1) {
      const w = alive[0];
      m.winner = w ? w.i : -1;
      m.phase = 'matchEnd';
    }
    return;
  }
  const [a, b] = m.players;
  const aDown = (a.hp <= 0 || a.dead) && !a.dummy; // 木桩无限血：永不判定倒下
  const bDown = (b.hp <= 0 || b.dead) && !b.dummy;
  if (aDown || bDown) {
    const winner = aDown && bDown ? (a.hp === b.hp ? -1 : (a.hp > b.hp ? 0 : 1)) : (aDown ? 1 : 0);
    if (winner >= 0) {
      m.scores[winner]++;
      m.winner = winner;
      const loser2 = m.players[1 - winner];
      loser2.dead = true;
      // 清除死者特效残留（同大混战：磁场/锁定/扫射/冻结等）
      loser2.magT = 0; loser2.magTick = 0;
      loser2.lockT = 0; loser2.lockAnim = 0; loser2.lockTarget = null;
      loser2.qLockT = 0; loser2.qLockAnim = 0; loser2.qLockTarget = null; loser2.qDmg = 0;
      loser2.sweepE = null; loser2.sweepQ = null;
      loser2.fzT = 0; loser2.fz = 0; loser2.fzCrit = 0;
      loser2.doomState = 0; loser2.qStateT = 0; loser2.drs = 0;
      loser2.bigshotFire = null; loser2.sweepBurst = null;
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
      hp: p.hp, hm: p.hpMax || MAX_HP, sm: Math.round(p.stam), f: p.facing, og: p.onGround ? 1 : 0,
      inv: p.hurtTimer > 0 ? 1 : 0, k: Math.round(p.kick * 100) / 100,
      e: Math.round(p.abilityCd * 10) / 10,
      qd: Math.round((p.qCd || 0) * 10) / 10, // Q冷却（樱桃新星）；狙击充能型Q仍走 qc
      lk: Math.round((p.lockT || 0) * 100) / 100, la: Math.round((p.lockAnim || 0) * 100) / 100,
      lt: p.lockTarget == null ? -1 : p.lockTarget, qt: p.qLockTarget == null ? -1 : p.qLockTarget,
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
      sun: Math.round(p.sun || 0), // 阳光（究极太阳神，HUD体力条下方显示）
      qst: Math.round((p.qStateT || 0) * 10) / 10, // 太阳神Q特殊状态剩余秒数
    })),
    b: m.bullets.map((b) => [Math.round(b.x), Math.round(b.y), Math.round(b.vx), Math.round(b.vy), b.owner, b.bt, Math.round(b.sz || 0)]),
    dr: (m.drones || []).map((d) => [Math.round(d.x), Math.round(d.y), d.ow, d.dir || (m.players[d.ow] ? m.players[d.ow].facing : 1)]), // 僚机 [x, y, 主人索引, 攻击方向（随移动趋势）]
    aur: (m.auras || []).map((a) => [Math.round(a.x), Math.round(a.y), Math.round(a.r), a.ow]), // 圣光降临光圈 [x, y, r, 施放者]
    neb: (m.nebulas || []).map((n) => ({ x: Math.round(n.x), y: Math.round(n.y), vx: Math.round(n.vx), vy: Math.round(n.vy), life: Math.round(n.life * 10) / 10, ow: n.ow })), // 极寒星云
    fx: m.fx.map((f) => [f.t, Math.round(f.x), Math.round(f.y), f.dir || 0]),
  };
}

/* ---------------- practice AI ---------------- */
export function aiInput(m, me) {
  // 索敌最近的敌人，每2秒重新索敌一次（目标死亡立即重索；双人模式唯一对手等价于最近敌人）
  me.aiRetargetT = Math.max(0, (me.aiRetargetT || 0) - DT);
  if (me.aiTarget == null || me.aiRetargetT <= 0 || !m.players[me.aiTarget] || m.players[me.aiTarget].dead) {
    const idx = nearestFoeIndex(m, me.i);
    me.aiTarget = idx >= 0 ? idx : (me.i === 0 ? 1 : 0);
    me.aiRetargetT = constants.ai.retargetSec;
  }
  const foe = m.players[me.aiTarget] || m.players[1 - me.i];
  const dx = foe.x - me.x;
  const dy = foe.y - me.y;
  const inp: InputState = { left: false, right: false, jump: false, shoot: false, ability: false, q: false, dodge: false, mx: foe.x, my: foe.y - 34.75 };
  if (m.phase !== 'fight') return inp;
  // 斗蛐蛐按侧取难度；单人练习为CPU难度
  const cpuDiff = m.cpuDiffs ? m.cpuDiffs[me.i] : (me.i === 1 ? m.cpuDiff : null);

  // 移动：围绕"实时调整的理想距离"逼近或拉开（距离参数随时间平滑漂移）；持续同向移动2秒后向反方向移动
  const EDGE = constants.ai.edgeMargin;
  me.escapeT = Math.max(0, (me.escapeT || 0) - DT);
  const w = m.weapons[me.i];
  const aiCfg = (w && w.ai) || { prefDist: constants.ai.defaultPrefDist, prefRange: constants.ai.defaultPrefRange };
  if (me.aiPref == null) { me.aiPref = aiCfg.prefDist; me.aiPrefGoal = aiCfg.prefDist; me.aiPrefTimer = 1; me.aiHoldLimit = constants.ai.holdSec.min + Math.random() * (constants.ai.holdSec.max - constants.ai.holdSec.min); } // 首段持续1~3秒（随机）
  me.aiPrefTimer -= DT;
  if (me.aiPrefTimer <= 0) {
    me.aiPrefGoal = aiCfg.prefDist + (Math.random() * 2 - 1) * aiCfg.prefRange; // 重新随机抽样理想距离
    me.aiPrefTimer = 1; // 每秒调整一次距离参数（随机）
  }
  me.aiPref += (me.aiPrefGoal - me.aiPref) * Math.min(1, DT * 0.8); // 实时平滑调整
  // 移动决策：超出理想距离+5逼近、低于理想距离-5拉开（±5死区）
  let want = Math.abs(dx) > me.aiPref + constants.ai.prefDelta ? Math.sign(dx) : Math.abs(dx) < me.aiPref - constants.ai.prefDelta ? -Math.sign(dx) : 0;
  // 卡墙检测：x坐标持续1秒不变化则向随机方向移动0.3~0.7秒（随机）
  if (Math.abs(me.x - (me.aiStuckX != null ? me.aiStuckX : me.x)) > 2) {
    me.aiStuckX = me.x;
    me.aiStuckT = 0;
  } else {
    me.aiStuckT = (me.aiStuckT || 0) + DT;
    if (me.aiStuckT >= constants.ai.stuckSec) {
      me.aiStuckT = 0;
      me.aiStuckX = me.x;
      me.aiFlipT = constants.ai.flipSec.min + Math.random() * (constants.ai.flipSec.max - constants.ai.flipSec.min);   // 随机方向移动0.3~0.7秒（随机）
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
      me.aiFlipT = constants.ai.flipSec.min + Math.random() * (constants.ai.flipSec.max - constants.ai.flipSec.min);   // 反向移动0.3~0.7秒（随机）
      me.aiFlipDir = -want;
      me.aiHoldLimit = constants.ai.holdSec.min + Math.random() * (constants.ai.holdSec.max - constants.ai.holdSec.min);   // 下次持续1~3秒（随机）
      want = me.aiFlipDir;
    }
  } else {
    me.aiHoldDir = want;
    me.aiHoldT = 0;
  }
  let edgeEscape = false;
  if (me.x < EDGE && want < 0) { edgeEscape = true; me.escapeT = constants.ai.edgeEscapeSec; }
  if (me.x > ARENA.w - EDGE && want > 0) { edgeEscape = true; me.escapeT = constants.ai.edgeEscapeSec; }
  if (me.escapeT > 0) want = me.x > ARENA.w / 2 ? -1 : 1; // 承诺期内持续向场内移动
  if (want > 0) inp.right = true;
  if (want < 0) inp.left = true;
  if (dy < constants.ai.jumpFoeDy && me.onGround && Math.random() < constants.ai.jumpChanceGround) inp.jump = true;
  if (Math.random() < constants.ai.jumpChance) inp.jump = true;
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

  // 炼狱CPU：根据子弹速度与敌人当前位置、速度和重力预判拦截点瞄准。
  // 敌人轨迹逐小步模拟：下落穿过平台顶面（且水平位置在平台范围内）→ 被平台拦截，
  // 被拦截后重力加速度取0（贴平台顶水平移动），按新轨迹继续预判
  if (cpuDiff === 'inferno') {
    const sx = me.x, sy = me.y - 34.75;
    const sp = (w && w.speed) || BULLET_SPEED; // 该CPU自身子弹速度
    const tvx = foe.vx || 0, tvy = foe.vy || 0;
    /** 敌人在t秒后的竖直位置：逐0.05s步进模拟重力+平台/地面拦截（被拦截后重力取0，y固定在拦截面） */
    const enemyAt = (t: number) => {
      let fy = foe.y - 34.75, fv = tvy;
      let g0 = foe.onGround ? 0 : GRAVITY;
      let grounded = foe.onGround;
      for (let el = t; el > 0; el -= 0.05) {
        const dt2 = Math.min(0.05, el);
        const px = foe.x + tvx * (t - el); // 当前时刻的水平位置
        if (!grounded) {
          const py = fy + fv * dt2 + 0.5 * g0 * dt2 * dt2;
          if (fv > 0) { // 下落中：检查平台/地面拦截
            let landed = false;
            for (const pl of PLATFORMS) {
              if (fy <= pl.y + 0.01 && py >= pl.y && px > pl.x - PW && px < pl.x + pl.w + PW) {
                fy = pl.y - 34.75; fv = 0; g0 = 0; grounded = true; landed = true; break; // 被平台拦截：重力取0
              }
            }
            if (!landed && py >= ARENA.ground - 34.75) { fy = ARENA.ground - 34.75; fv = 0; g0 = 0; grounded = true; } // 落地面：重力取0
            else if (!landed) { fy = py; fv += g0 * dt2; }
          } else { fy += fv * dt2; fv += g0 * dt2; } // 上升段无拦截
        }
        // grounded：贴平台/地面，y不变（重力0）
      }
      return fy;
    };
    // 定点迭代：t ← |预测点-枪口|/弹速，收敛极快（弹速远大于敌速）
    let t = Math.hypot(foe.x - sx, foe.y - 34.75 - sy) / sp;
    for (let k = 0; k < 6; k++) {
      const py = enemyAt(t);
      t = Math.hypot((foe.x + tvx * t) - sx, py - sy) / sp;
    }
    t = clamp(t, 0, 2.5); // 过长外推误差大，截断
    inp.mx = foe.x + tvx * t;
    inp.my = enemyAt(t);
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
  const healReady = kind === 'heal' && ((me.energy || 0) >= 300 || ((me.energy || 0) > 0 && me.hp < (me.hpMax || MAX_HP) * 0.4));
  // E天降神光（究极太阳神）：每0.25秒检测一次，敌人在视野范围内（canSee）且阳光大于等于消耗(150)才施放（E无冷却，避免浪费阳光空放）
  me.sunCheckT = Math.max(0, (me.sunCheckT == null ? 0 : me.sunCheckT) - DT);
  let sunReady = false;
  if (kind === 'sunmeteorE' && me.sunCheckT <= 0) {
    me.sunCheckT = 0.25; // 0.25秒检测周期
    sunReady = (me.sun || 0) >= ((ab.ability && ab.ability.cost) || CH.solarcabbage.sun.costE) && canSee; // 阳光大于等于150
  }
  // 冻结期间不备射（同上，避免解冻后E永远施放不出）
  // 太阳神：已进入备射状态（abPend）时维持abReady，等待反应延迟出手（周期检测只触发新备射）
  const sunPending = kind === 'sunmeteorE' && me.abPend;
  const abReady = ab && ab.ability && (canSee || kind === 'lock' || healReady || sunReady || sunPending) && me.abilityCd <= 0
    && (kind !== 'heal' || healReady) && (kind !== 'sunmeteorE' || sunReady || sunPending) && me.fzT <= 0;
  if (!abReady) {
    me.abPend = false;
    me.abDelay = 0;
  } else {
    if (!me.abPend) { me.abPend = true; me.abDelay = cpuDelay(cpuDiff, 'ability'); }
    if (me.abDelay <= 0) inp.ability = true;
  }
  // Q大招：新星冷却好即备射；充能型充能足够即备射；出手前随机延迟：普通0.2~0.7s、困难0.2~0.5s、炼狱无
  me.qDelay = Math.max(0, (me.qDelay || 0) - DT);
  // Q备射条件：新星/永冻霜叶/杨桃流星/重型橄榄弹/圣光降临冷却好即备射；
  // 自爆型（毁灭菇机枪射手）Q冷却好也直接备射（无需接近敌人——释放位置在自身处）；充能型充能足够
  // 冻结期间不备射（同上，避免解冻后Q永远施放不出）
  const qReady = ab && ab.ult && me.fzT <= 0 && (ab.ult.kind === 'nova' || ab.ult.kind === 'spruceQ' || ab.ult.kind === 'starmeteor' || ab.ult.kind === 'dronstate' || ab.ult.kind === 'sweepq' || ab.ult.kind === 'bigshot' || ab.ult.kind === 'sunstate' || ab.ult.kind === 'selfblast' || ab.ult.kind === 'nebula' || ab.ult.kind === 'squashquake' ? (me.qCd || 0) <= 0
    : me.qCharges >= ab.ult.minCharges) && (ab.ult.kind !== 'starmeteor' || canSee); // 究极杨桃Q：看到敌人才释放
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
  const VIEW = constants.ai.dodgeView; // 屏幕可视半径（世界单位）：敌人或子弹距离超出则不触发躲避
  const threats: any[] = [];
  for (const b of m.bullets) {
    if (b.owner === me.i) continue;
    if (Math.hypot(b.x - me.x, b.y - me.y) > VIEW) continue; // 子弹超出屏幕范围：不视为威胁
    const ry = (me.y - 34.75) - b.y;
    const vv = b.vx * b.vx + b.vy * b.vy;
    if (vv < 1) continue;
    const t = ((me.x - b.x) * b.vx + ry * b.vy) / vv; // 最近逼近时刻
    if (t < 0 || t > constants.ai.threatWindowSec) continue;
    const cy = b.y + b.vy * t;
    if (Math.hypot(b.x + b.vx * t - me.x, cy - (me.y - 34.75)) < constants.ai.threatRadius) {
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
      me.dodgeActT = constants.ai.dodgeActSec;
      me.dodgeCd = constants.ai.dodgeCd;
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
    const chase = adist > me.aiPref + constants.ai.chaseDelta && want === Math.sign(dx);
    const retreat = adist < me.aiPref - constants.ai.chaseDelta && want === -Math.sign(dx);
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
  const T = constants.ai.delays as unknown as Record<string, Record<string, [number, number]>>;
  const [lo, hi] = T[cpuDiff === 'hard' ? 'hard' : 'normal'][kind];
  return lo + Math.random() * (hi - lo);
}

/** CPU 闪避冷却（按难度）±随机抖动 */
function cpuDashCooldown(cpuDiff: string) {
  const base = cpuDiff === 'inferno' ? constants.ai.dashCd.inferno : cpuDiff === 'hard' ? constants.ai.dashCd.hard : constants.ai.dashCd.normal;
  return base * (1 - constants.ai.dashCd.jitter + Math.random() * constants.ai.dashCd.jitter * 2);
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
