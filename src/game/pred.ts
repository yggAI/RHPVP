/** 客户端本地预测（房客自己的角色）.
 *
 * 复刻 sim.js stepPlayer 的运动学部分（含闪避瞬移、跳跃/土狼时间/跳跃缓冲、平台碰撞、
 * 边界钳制、冻结减速），房客本地每帧先行推演自己的位置——输入响应零延迟；
 * 权威快照到达时做调和（reconciliation）：小误差并入平滑偏移逐帧衰减，
 * 大误差/状态异常（死亡、毁灭菇状态、磁场、非战斗阶段）硬同步或退化为跟随快照。
 * 战斗命中只改 hp/hurtTimer/冻结值（无击退系统），冻结减速已复刻，故误差可控。
 */
import {
  ARENA, PLATFORMS, MOVE_SPEED, ACCEL, FRICTION, JUMP_V, GRAVITY,
  MAX_FALL, COYOTE, JUMP_BUFFER, STAM_MAX, STAM_REGEN, STAM_COST, PW, PH,
} from './sim.ts';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface PredState {
  x: number; y: number; vx: number; vy: number;
  onGround: boolean; facing: number; stam: number;
  fz: number; fzT: number;
  jumpBuf: number; coyote: number;
  prevJump: boolean; prevDodge: boolean;
  errX: number; errY: number;
  follow: boolean; lastHp: number | null;
}

export interface PredInput {
  jump?: boolean; dodge?: boolean; right?: boolean; left?: boolean;
  mobile?: boolean; mx?: number; [key: string]: any;
}

export function createPred(me: { x?: number; y?: number } | null = null): PredState {
  return {
    x: me?.x ?? ARENA.w / 2,
    y: me?.y ?? ARENA.ground,
    vx: 0, vy: 0,
    onGround: true, facing: 1,
    stam: STAM_MAX,
    fz: 0, fzT: 0,
    jumpBuf: 0, coyote: COYOTE,
    prevJump: false, prevDodge: false,
    errX: 0, errY: 0,
    follow: true, // 跟随快照模式：异常状态/开局未同步时启用
    lastHp: null,
  };
}

/* 每帧推演：与 sim.stepPlayer 的运动段逐行对应（dt 用实际帧时长，公式一致） */
export function predTick(P: PredState, inp: PredInput, dt: number) {
  const d = clamp(dt, 0, 1 / 30);
  const dk = Math.exp(-d * 12); // 误差平滑衰减（约50ms收敛），跟随时也衰减残留偏移
  P.errX *= dk;
  P.errY *= dk;
  if (P.follow) return;
  // 完全冰冻计时（快照下调和得到的 fzT 在此本地递减）
  if (P.fzT > 0) { P.fzT -= d; if (P.fzT <= 0) P.fzT = 0; }
  const frozen = P.fzT > 0;
  // 长按连跳：按住落地即再跳；完全冰冻不能跳
  const jumpPressed = inp.jump && (!P.prevJump || P.onGround) && !frozen;
  if (jumpPressed) P.jumpBuf = JUMP_BUFFER;
  else P.jumpBuf = Math.max(0, P.jumpBuf - d);
  P.stam = Math.min(STAM_MAX, P.stam + STAM_REGEN * d);
  // 闪避：瞬移 + 卡体上浮（与 sim 完全一致；方向按移动趋势/鼠标位置）
  const dashPressed = inp.dodge && !P.prevDodge;
  if (dashPressed && P.stam >= STAM_COST) {
    let dir;
    if (inp.right && !inp.left) dir = 1;
    else if (inp.left && !inp.right) dir = -1;
    else if (inp.mobile) dir = 1;
    else { const aimdx = (inp.mx ?? P.x) - P.x; dir = aimdx > 0 ? 1 : aimdx < 0 ? -1 : 1; }
    const dist = (Math.abs(P.vx) + MOVE_SPEED) * 0.5;
    P.stam -= STAM_COST;
    P.x = clamp(P.x + dir * dist, PW, ARENA.w - PW);
    for (const pl of PLATFORMS) {
      if (P.x + PW > pl.x && P.x - PW < pl.x + pl.w && P.y > pl.y + 0.01 && P.y - PH < pl.y + pl.h) {
        P.y = pl.y; P.vy = 0; P.onGround = true; break;
      }
    }
  }
  // 水平：冻结值>0 移速75%，完全冰冻移速0
  const spd = frozen ? 0 : (P.fz > 0 ? MOVE_SPEED * 0.75 : MOVE_SPEED);
  const dir = frozen ? 0 : (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  if (dir !== 0) {
    P.vx += dir * ACCEL * d;
    P.vx = clamp(P.vx, -spd, spd);
    P.facing = dir;
  } else {
    const f = FRICTION * d;
    if (Math.abs(P.vx) <= f) P.vx = 0;
    else P.vx -= Math.sign(P.vx) * f;
  }
  // 垂直：土狼时间 + 跳跃缓冲 + 重力 + 平台碰撞
  P.coyote = P.onGround ? COYOTE : Math.max(0, P.coyote - d);
  if (P.jumpBuf > 0 && P.coyote > 0) {
    P.vy = JUMP_V;
    P.onGround = false;
    P.coyote = 0;
    P.jumpBuf = 0;
  }
  P.vy = Math.min(MAX_FALL, P.vy + GRAVITY * d);
  const prevY = P.y;
  P.y += P.vy * d;
  P.onGround = false;
  if (P.vy >= 0) {
    for (const pl of PLATFORMS) {
      if (P.x + PW > pl.x && P.x - PW < pl.x + pl.w) {
        if (prevY <= pl.y + 0.01 && P.y >= pl.y) {
          P.y = pl.y;
          P.vy = 0;
          P.onGround = true;
          break;
        }
      }
    }
  } else {
    for (const pl of PLATFORMS) {
      if (!pl.solid) continue;
      if (P.x + PW > pl.x && P.x - PW < pl.x + pl.w) {
        if (prevY - PH >= pl.y + pl.h - 0.01 && P.y - PH <= pl.y + pl.h) {
          P.y = pl.y + pl.h + PH;
          P.vy = 0;
          break;
        }
      }
    }
  }
  P.x += P.vx * d;
  P.x = clamp(P.x, PW, ARENA.w - PW);
  P.prevJump = !!inp.jump;
  P.prevDodge = !!inp.dodge;
}

/* 快照调和：me 为原始快照玩家对象（x,y,vx,vy,hp,sm,og,fz,fzn,ds,mg），phase 为快照阶段 */
export function predReconcile(P: PredState, me: any, phase: string) {
  const bad = phase !== 'fight' || !(me.hp > 0) || (me.ds || 0) > 0 || (me.mg || 0) > 0;
  if (bad) {
    P.follow = true;
    P.x = me.x; P.y = me.y; P.vx = me.vx; P.vy = me.vy;
    P.onGround = !!me.og;
    P.stam = me.sm ?? P.stam;
    P.fz = me.fz || 0; P.fzT = me.fzn || 0;
    P.facing = me.f ?? P.facing;
    P.errX = 0; P.errY = 0;
    P.lastHp = me.hp;
    return;
  }
  P.follow = false;
  if (P.lastHp !== null && me.hp < P.lastHp) {
    // 刚受击：硬同步（对齐任何位移效果），不清 follow
    P.x = me.x; P.y = me.y; P.vx = me.vx; P.vy = me.vy;
    P.errX = 0; P.errY = 0;
  } else {
    const ex = me.x - P.x, ey = me.y - P.y;
    if (Math.hypot(ex, ey) > 96 || Math.abs((me.vx || 0) - P.vx) > 400) {
      // 大偏差（瞬移类事件/长时间失步）：直接吸附
      P.x = me.x; P.y = me.y; P.vx = me.vx; P.vy = me.vy;
      P.errX = 0; P.errY = 0;
    } else {
      // 小偏差：并入平滑偏移，predTick 内逐帧衰减
      P.errX += ex;
      P.errY += ey;
    }
  }
  P.fz = me.fz || 0;
  P.fzT = me.fzn || 0;
  P.stam = me.sm ?? P.stam;
  P.onGround = !!me.og;
  P.lastHp = me.hp;
}
