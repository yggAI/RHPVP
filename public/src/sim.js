/**
 * Deterministic, host-authoritative simulation.
 * Runs at a fixed 60 Hz step; the same code powers practice mode and the online host.
 */

export const ARENA = { w: 3200, h: 1800, ground: 1720 }; // 4倍面积：宽高各为原来的2倍，视野(1600x900)由相机负责
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

const GRAVITY = 1800; // 原2400，降低25%
const MOVE_SPEED = 262.5; // 原350，降低25%
const ACCEL = 2250; // 原3000，随移速同步
const FRICTION = 2400; // 原3200，随移速同步
const JUMP_V = -1000;
const COYOTE = 0.1;
const JUMP_BUFFER = 0.12;
const MAX_FALL = 1500;
const PW = 24;      // half width (hitbox is slightly narrower than the 70px ring)
const PH = 63;      // height (matches the ring diameter)
const BULLET_SPEED = 980;
const RING_R = 34.75; // 植物光环半径（与 sprite.js: TARGET_MAX/2 + RING_PAD 一致）
export const BULLET_TYPES = ['orb', 'doom', 'doomBig', 'cherry', 'snipe'];
const DEFAULT_WEAPONS = [
  { type: 'auto', dmg: 8, cooldown: 0.16, bullet: 'orb' },
  { type: 'auto', dmg: 8, cooldown: 0.16, bullet: 'orb' },
];
const MAX_HP = 24000;
export { MAX_HP };
const ROUNDS_TO_WIN = 2;

export const PLATFORMS = [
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

export function createMatch(seed = 1, weapons) {
  const rnd = mulberry32(seed);
  return {
    seed,
    weapons: (Array.isArray(weapons) && weapons.length === 2 ? weapons : DEFAULT_WEAPONS).map((w) => ({
      type: 'auto', dmg: 8, cooldown: 0.16, bullet: 'orb', count: 1, spread: 0, ...w,
      bt: Math.max(0, BULLET_TYPES.indexOf(w.bullet || 'orb')),
      finisher: w.finisher
        ? { ...w.finisher, bt: Math.max(0, BULLET_TYPES.indexOf(w.finisher.bullet || 'doomBig')) }
        : null,
      ability: w.ability
        ? { ...w.ability, bt: Math.max(0, BULLET_TYPES.indexOf(w.ability.bullet || 'cherry')) }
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
    fx: [],
    rnd,
    countdown: 3,
  };
}

function makePlayer(i) {
  return {
    i,
    x: i === 0 ? 250 : ARENA.w - 250,
    y: ARENA.ground,
    vx: 0,
    vy: 0,
    hp: MAX_HP,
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
    qBuf: 0,
    qLockT: 0,          // Q准心追踪剩余时间
    qLockAnim: 0,       // Q准心消失动画
    qDmg: 0,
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

export function resetRound(m) {
  m.players[0] = makePlayer(0);
  m.players[1] = makePlayer(1);
  m.bullets.length = 0;
  m.phase = 'countdown';
  m.phaseTimer = 3.2;
  m.countdown = 3;
}

export function stepMatch(m, inputs) {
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
    for (let i = 0; i < 2; i++) {
      const p = m.players[i];
      const inp = m.phase === 'fight' ? inputs[i] : { left: false, right: false, jump: false, shoot: false };
      stepPlayer(m, p, inp);
    }
    stepBullets(m);
    checkRoundEnd(m);
  }
}

/** 单发出膛：自植物光环圆心射向鼠标指针（isFin 为第4发终结弹） */
function fireShot(m, p, w, isFin, inp) {
  p.kick = 1;
  const fin = isFin && w.finisher ? w.finisher : null;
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
  m.bullets.push({
    x: sx, y: sy,
    vx, vy,
    owner: p.i,
    life: 1.25,
    dmg: fin ? fin.dmg : w.dmg,
    bt: fin ? fin.bt : w.bt,
    r: fin ? (fin.r || 0) : 0,
    life: fin ? 1.25 : (w.life || 1.25), // 狙击豌豆等远程武器可自定义弹道存活时间
  });
  m.fx.push({ t: 'muzzle', x: sx, y: sy, dir: Math.sign(vx) || p.facing });
}

/** 瞄准单位向量 + 垂直方向（列内堆叠轴），无鼠标输入时水平朝向 */
function aimUnit(p, inp) {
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
function fireAbilityColumn(m, p, ab) {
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

function stepPlayer(m, p, inp) {
  if (p.dead) {
    p.kick *= 0.9;
    return;
  }

  p.hurtTimer = Math.max(0, p.hurtTimer - DT);
  p.shootCd = Math.max(0, p.shootCd - DT);
  p.abilityCd = Math.max(0, p.abilityCd - DT);
  p.abilityBuf = Math.max(0, p.abilityBuf - DT);
  p.shootBuf = Math.max(0, p.shootBuf - DT);
  p.kick = Math.max(0, p.kick - DT * 7);

  // 长按连跳：按住跳跃（W/空格/移动端摇杆上推）落地即再跳；落地面板时按住视为持续新按
  // （否则W与空格同按时无边沿、落地后按住不再起跳的严重UX问题）
  const jumpPressed = inp.jump && (!p.prev.jump || p.onGround);
  if (jumpPressed) p.jumpBuf = JUMP_BUFFER;
  else p.jumpBuf = Math.max(0, p.jumpBuf - DT);

  const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  if (dir !== 0) {
    p.vx += dir * ACCEL * DT;
    p.vx = clamp(p.vx, -MOVE_SPEED, MOVE_SPEED);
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
  if (shootPressed) p.shootBuf = 0.12; // absorb click timing jitter
  if (m.phase === 'fight') {
    if (w.type === 'burst') {
      // 连发进行中：按帧计数逐发打出，同一点出膛后自然排成横向
      const ivTicks = Math.max(1, Math.round((w.interval || 0.15) / DT));
      if (p.burstLeft > 0) {
        p.burstTick--;
        if (p.burstTick <= 0) {
          p.burstTick = ivTicks;
          p.burstLeft--;
          fireShot(m, p, w, p.burstLeft === 0, inp); // 最后一发为终结弹
        }
      }
      if (p.shootBuf > 0 && p.shootCd <= 0) {
        p.shootBuf = 0;
        p.shootCd = w.cooldown;
        p.burstLeft = Math.max(1, w.count || 4) - 1;
        p.burstTick = ivTicks;
        fireShot(m, p, w, false, inp);
      }
    } else if (inp.shoot && p.shootCd <= 0) {
      p.shootCd = w.cooldown;
      fireShot(m, p, w, false, inp);
    }
    // E 技能：樱桃弹墙（4列 x 每列3发，列间隔0.15s）
    const ab = w.ability;
    const abilityPressed = inp.ability && !p.prev.ability;
    if (abilityPressed) p.abilityBuf = 0.12;
    if (ab && ab.kind === 'lock') {
      // E狙击锁定：施放后准心在对手贴图上追踪 delay 秒（期间持续旋转），随后放大缩小消失并结算伤害
      if (p.abilityBuf > 0 && p.abilityCd <= 0) {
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
            foe.hp = Math.max(0, foe.hp - (ab.dmg || 1000));
            foe.hurtTimer = 0.22;
            p.qCharges++; // E命中积攒1点Q充能
            m.fx.push({ t: 'lockhit', x: foe.x, y: foe.y - 34.75, dir: 0 });
          }
        }
      }
    } else if (ab) {
      const ivTicks = Math.max(1, Math.round((ab.interval || 0.15) / DT));
      if (p.abilityQueue > 0) {
        p.abilityTick--;
        if (p.abilityTick <= 0) {
          p.abilityTick = ivTicks;
          p.abilityQueue--;
          fireAbilityColumn(m, p, ab);
        }
      }
      if (p.abilityBuf > 0 && p.abilityCd <= 0) {
        p.abilityBuf = 0;
        p.abilityCd = ab.cooldown || 10;
        p.aimVec = aimUnit(p, inp);
        p.abilityQueue = Math.max(1, (ab.columns || 4) - 1);
        p.abilityTick = ivTicks;
        fireAbilityColumn(m, p, ab); // 第1列立即
      }
    }

    // Q大招：普攻或E命中积攒充能，充能>2点可释放；消耗全部充能，准心追踪delay秒后结算 层数*3500-1000 伤害，无冷却
    const qPressed = inp.q && !p.prev.q;
    if (qPressed) p.qBuf = 0.12;
    p.qBuf = Math.max(0, p.qBuf - DT);
    const ult = w.ult;
    if (p.qBuf > 0 && ult && p.qCharges >= ult.minCharges && p.qLockT <= 0 && p.qLockAnim <= 0) {
      p.qBuf = 0;
      const foe = m.players[1 - p.i];
      if (foe && !foe.dead) {
        p.qDmg = p.qCharges * ult.dmgPerCharge + ult.offset; // 充能层数*3500-1000
        p.qCharges = 0;
        p.qLockT = ult.delay || 1; // 准心追踪，动画与强化E一致
        p.qLockAnim = 0;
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
          foe.hp = Math.max(0, foe.hp - p.qDmg);
          foe.hurtTimer = 0.22;
          m.fx.push({ t: 'lockhit', x: foe.x, y: foe.y - 34.75, dir: 0 });
          m.fx.push({ t: 'lockbig', x: foe.x, y: foe.y - 34.75, dir: 0 });
        }
        p.qDmg = 0;
      }
    }
  }

  // animation state for the remote side / AI
  p.animState = !p.onGround ? (p.vy < 0 ? 'jump' : 'fall') : Math.abs(p.vx) > 40 ? 'run' : 'idle';
  p.prev = { ...inp };
}

function stepBullets(m) {
  for (let i = m.bullets.length - 1; i >= 0; i--) {
    const b = m.bullets[i];
    b.life -= DT;
    const br = b.r || 0;
    let dead = b.life <= 0;
    if (!dead) {
      // 高速弹分段推进：每段位移不超过22px（小于判定框半宽24），确保3920px/s也不会穿透
      const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy || 0) * DT) / 22));
      for (let k = 0; k < n && !dead; k++) {
        b.x += (b.vx * DT) / n;
        b.y += ((b.vy || 0) * DT) / n;
        dead = b.x < -60 - br || b.x > ARENA.w + 60 + br
          || b.y < -80 - br || b.y > ARENA.h + 80 + br;
        if (dead) break;
        for (const p of m.players) {
          if (p.dead || p.i === b.owner) continue;
          if (b.x + br > p.x - PW && b.x - br < p.x + PW && b.y + br > p.y - PH && b.y - br < p.y) {
            p.hp = Math.max(0, p.hp - b.dmg);
            p.hurtTimer = 0.22;
            p.vx += Math.sign(b.vx) * 60;
            p.vy = Math.min(p.vy, -140);
            const owner = m.players[b.owner];
            if (owner && owner.qCharges !== undefined) owner.qCharges++; // 普攻命中积攒1点Q充能（无上限）
            m.fx.push({ t: 'hit', x: b.x, y: b.y, dir: Math.sign(b.vx) });
            dead = true;
            break;
          }
        }
      }
    }
    if (dead) m.bullets.splice(i, 1);
  }
}

function checkRoundEnd(m) {
  if (m.phase !== 'fight') return;
  const [a, b] = m.players;
  if (a.hp <= 0 || b.hp <= 0) {
    const winner = a.hp <= 0 && b.hp <= 0 ? (a.hp === b.hp ? -1 : (a.hp > b.hp ? 0 : 1)) : (a.hp <= 0 ? 1 : 0);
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
export function snapshot(m) {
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
      hp: p.hp, f: p.facing, og: p.onGround ? 1 : 0,
      inv: p.hurtTimer > 0 ? 1 : 0, k: Math.round(p.kick * 100) / 100,
      e: Math.round(p.abilityCd * 10) / 10,
      lk: Math.round((p.lockT || 0) * 100) / 100, la: Math.round((p.lockAnim || 0) * 100) / 100,
      qk: Math.round((p.qLockT || 0) * 100) / 100, qa: Math.round((p.qLockAnim || 0) * 100) / 100,
      qc: Math.round(p.qCharges || 0),
      d: p.dead ? 1 : 0, st: p.animState,
    })),
    b: m.bullets.map((b) => [Math.round(b.x), Math.round(b.y), Math.round(b.vx), Math.round(b.vy), b.owner, b.bt]),
    fx: m.fx.map((f) => [f.t, Math.round(f.x), Math.round(f.y), f.dir || 0]),
  };
}

/* ---------------- practice AI ---------------- */
export function aiInput(m, me) {
  const foe = m.players[1 - me.i];
  const dx = foe.x - me.x;
  const dy = foe.y - me.y;
  const inp = { left: false, right: false, jump: false, shoot: false, ability: false, q: false, mx: foe.x, my: foe.y - 34.75 };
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
  const VIEW_R = 950;
  const canSee = Math.hypot(dx, dy) < VIEW_R;
  // 攻击：看到玩家才开火（脉冲式按下，兼容点射型武器的触发边沿）
  inp.shoot = canSee && me.shootCd <= 0.05;
  // 技能：狙击锁定类（无视距离的直接伤害）不受视野限制；其余技能需看到玩家
  const ab = m.weapons && m.weapons[me.i];
  const kind = ab && ab.ability ? ab.ability.kind : null;
  if (ab && ab.ability && (canSee || kind === 'lock') && me.abilityCd <= 0) inp.ability = true;
  // Q大招：锁定类直接伤害不受视野限制，充能足够即释放
  if (ab && ab.ult && me.qCharges >= ab.ult.minCharges) inp.q = true;

  // ===== 子弹威胁躲避 =====
  // 威胁：敌方子弹未来1.2秒内将从60px内掠过
  me.dodgeCd = Math.max(0, (me.dodgeCd || 0) - DT);
  me.dodgeActT = Math.max(0, (me.dodgeActT || 0) - DT);
  me.dodgeDelay = Math.max(0, (me.dodgeDelay || 0) - DT);
  const VIEW = 800; // 屏幕可视半径（世界单位）：敌人或子弹距离超出则不触发躲避
  const threats = [];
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
    const reactP = cpuDiff === 'normal' ? 0.9 : cpuDiff === 'hard' ? 0.5 : 0;
    if (me.dodgeCd <= 0 && me.dodgeActT <= 0 && me.dodgeDelay <= 0 && !me.dodgePend) {
      if (reactP > 0 && Math.random() < reactP) {
        // 延迟反应：普通0.1~0.4秒（90%概率）、困难0.1秒（50%概率）
        me.dodgePend = true;
        me.dodgeDelay = cpuDiff === 'normal' ? 0.1 + Math.random() * 0.3 : 0.1;
        me.dodgePlan = cpuDiff === 'inferno' ? planDodge(me, threats) : planDodgeSimple(me, threats);
      } else {
        me.dodgePlan = cpuDiff === 'inferno' ? planDodge(me, threats) : planDodgeSimple(me, threats);
        me.dodgeActT = 0.35;
        me.dodgeCd = 0.6;
      }
    }
    if (me.dodgePend && me.dodgeDelay <= 0) {
      me.dodgePend = false;
      me.dodgeActT = 0.35;
      me.dodgeCd = 0.6;
    }
  }
  if (me.dodgeActT > 0 && me.dodgePlan) {
    if (me.dodgePlan.dir < 0) inp.left = true;
    if (me.dodgePlan.dir > 0) inp.right = true;
    if (me.dodgePlan.jump) inp.jump = true; // 执行躲避路线
  }
  return inp;
}

// 普通CPU基础闪避：水平来弹→跳过；陡直来弹→向穿越点反侧移动
function planDodgeSimple(me, threats) {
  const th = threats[0];
  const horiz = Math.abs(th.bvy) < Math.abs(th.bvx) * 0.5;
  const cx = th.bx + th.bvx * th.t;
  return { dir: horiz ? 0 : (me.x < cx ? -1 : 1), jump: horiz };
}

// 炼狱CPU路线规划：候选（原地/左/右/跳/左跳/右跳），按敌弹方向与速度
// 评估0.4秒后自身位置与所有来弹弹道的最小距离，取最小距离最大者
function planDodge(me, threats) {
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

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
