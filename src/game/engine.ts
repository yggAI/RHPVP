/** 游戏主控制器：由旧版 main.js 移植（Next.js + React 壳）。
 * 职责：输入聚合、对局循环（host/guest/practice/cricket/dummy）、联机接线、
 * 快照插值、HUD 直写（沿用原 DOM id，由 React 渲染静态结构）。
 * 屏幕切换/提示通过 Shell 回调交回 React；引擎自身不感知 UI 框架。
 */
import { CharacterSprite } from './sprite';
import { CHARACTERS, loadAllCharacters, characterAt, loadImage } from './chars';
import { Renderer } from './render';
import { Net } from './net';
import { createMatch, stepMatch, snapshot, aiInput, DT, MAX_HP, Match } from './sim';
import { constants } from '../lib/constants.ts';
import { ControlsMode, readControlsMode, readSelection, writeControlsMode, writeSelection } from '@/lib/prefs';
const U = constants.ui;
const G = constants.game;
import { updateStageScale } from '@/lib/stage';

declare global {
  interface Window {
    __game: any;
    __currentView: any;
    __input: any;
  }
}

export type ScreenName = 'menu' | 'cpu-pick' | 'char-select' | 'codex' | 'lobby' | 'hud' | 'result' | 'settings';

export interface GameShell {
  show(name: ScreenName): void;
  toast(msg: string, ms?: number): void;
  onSelectionChanged?(): void;
}

export interface CricketCfg { c1: number; d1: string; c2: number; d2: string }
export interface MeleeCfg { count: number; list: Array<{ char: number; diff: string }>; player?: { char: number } | null }
export interface BrCfg {
  n: number; // 追捕者数量（2-20）
  hunters: Array<{ char: number; diff: string }>;
  prey: { char: number; diff?: string; player?: boolean }; // 猎物（玩家或CPU）
}

/** 难度解析：'random' 随机抽取 normal/hard/inferno；未知值回退 hard */
function resolveDiff(d: string) {
  if (d === 'random') return ['normal', 'hard', 'inferno'][Math.floor(Math.random() * 3)];
  return d === 'normal' || d === 'hard' || d === 'inferno' ? d : 'hard';
}

export interface GameApi {
  selection: { char: number; skin: number };
  setSelection(char: number, skin: number): void;
  controlsMode(): ControlsMode;
  setControls(mode: ControlsMode): void;
  startPractice(cpuChar: number, cpuDiff: string): void;
  startDummy(): void;
  startCricket(cfg: CricketCfg): void;
  startMelee(cfg: MeleeCfg): void;
  startBr(cfg: BrCfg): void;
  /** 房主进入已创建房间（创建请求由菜单页 POST 完成，code/token 经 URL 查询参数传入） */
  hostRoom(code: string, token: string): Promise<void>;
  /** 房客加入房间（加入请求由菜单页 POST 完成，code/token 经 URL 查询参数传入） */
  guestJoin(code: string, token: string): Promise<void>;
  cleanupToMenu(): void;
  /** 页面卸载：拆除对局会话但不切换屏幕 */
  dispose(): void;
  rematch(): void;
  setCricketCam(v: number | 'free'): void;
  leaveRoom(): void;
}

const $ = (id: string) => document.getElementById(id);

/* ---------------- 操作模式：PC / 移动端 ---------------- */
const controls = { mode: 'pc' as ControlsMode }; // initGame 时从本地偏好恢复（避免 SSR 访问 localStorage）

const input = {
  keys: new Set<string>(),
  clickEdge: false,
  dodgeEdge: false,
  leftEdge: false, rightEdge: false, // 大混战A/D切换跟随边沿
  mouse: null as { x: number; y: number } | null,
  rightDown: false, // 右键按住状态（木桩打靶：右键长按木桩3秒删除）
  leftPressT: 0,
  rightPressT: 0,
  moveWinner: null as 'left' | 'right' | null,
  inited: false,
  init() {
    if (this.inited) return;
    this.inited = true;
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      // PC移动意图仲裁：AD/←→同时按住时，后按的按键生效并中断先按的按键；
      // 两键几乎同时按下（间隔≤40ms）视为同时按→随机取一生效、中断另一个
      if (!e.repeat) {
        const now = performance.now();
        const L = e.code === 'KeyA' || e.code === 'ArrowLeft';
        const R = e.code === 'KeyD' || e.code === 'ArrowRight';
        if (L) this.leftEdge = true;   // 大混战A/D切换跟随的边沿信号
        if (R) this.rightEdge = true;
        // 大混战跟随模式：按键立即切换跟随CPUn±1（循环，只切存活者）——不依赖帧循环
        if ((L || R) && !e.repeat) {
          const g = (window as any).__game;
          if ((g.mode === 'melee' || g.mode === 'br') && g.match && g.renderer && g.renderer.cricketCam !== 'free') {
            const players = g.match.players;
            const aliveIdx = players.filter((pl: any) => !pl.dead && pl.hp > 0).map((pl: any) => pl.i);
            const cur = g.renderer.cricketCam as number;
            if (aliveIdx.includes(cur)) {
              const step = R ? 1 : -1;
              let n = cur;
              for (let k = 0; k < players.length; k++) { n = (n + step + players.length) % players.length; if (aliveIdx.includes(n)) break; }
              if (aliveIdx.includes(n)) {
                g.renderer.cricketCam = n;
                this.leftEdge = this.rightEdge = false; // 已消费，避免帧循环二次切换
              }
            }
          }
        }
        const otherLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
        const otherRight = this.keys.has('KeyD') || this.keys.has('ArrowRight');
        if (L) {
          this.leftPressT = now;
          if (otherRight) this.moveWinner = (now - this.rightPressT <= U.pressArbiterMs) ? (Math.random() < 0.5 ? 'left' : 'right') : 'left';
        } else if (R) {
          this.rightPressT = now;
          if (otherLeft) this.moveWinner = (now - this.leftPressT <= U.pressArbiterMs) ? (Math.random() < 0.5 ? 'left' : 'right') : 'right';
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      const L = e.code === 'KeyA' || e.code === 'ArrowLeft';
      const R = e.code === 'KeyD' || e.code === 'ArrowRight';
      if ((L && this.moveWinner === 'left') || (R && this.moveWinner === 'right')) this.moveWinner = null;
    });
    // Shift（左/右）触发闪避：e.repeat 过滤系统自动重复；组合键不触发
    window.addEventListener('keydown', (e) => {
      if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && (e.code === 'ShiftLeft' || e.code === 'ShiftRight')) this.dodgeEdge = true;
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.moveWinner = null; });
    window.addEventListener('mousemove', (e) => { this.mouse = { x: e.clientX, y: e.clientY }; });
    // 自由观战视野缩放：斗蛐蛐自由移动/大混战中滚轮放大缩小视野（0.4~3倍，上滚看更多）
    window.addEventListener('wheel', (e) => {
      const r = (window as any).__game?.renderer;
      if (!r || !r.cricket || r.cricketCam !== 'free') return;
      const f = e.deltaY < 0 ? 0.9 : 1.1; // 反转：下滚放大视野（看更多），上滚缩小视野
      r.freeZoom = Math.max(0.4, Math.min(3, (r.freeZoom || 1) * f));
    }, { passive: true });
    // 移动端点击屏幕瞄准射击：按下确定方向，按住连射并拖动微调，松手停止。
    // touch-ui 内部的摇杆/按钮手指不触发普攻；同一时刻只跟踪第一根屏幕手指（tapPid）。
    const isUiTarget = (e: Event) => !!(e.target as HTMLElement)?.closest?.('#touch-ui, button');
    // 移动摇杆圆盘几何判定：点击初始位置落在圆盘内（含10px缓冲）只操作移动，不触发普攻
    const inStickZone = (x: number, y: number) => {
      const el = document.getElementById('joy-move');
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      return Math.hypot(x - cx, y - cy) <= r.width / 2 + 10;
    };
    let tapPid: number | null = null;
    window.addEventListener('pointerdown', (e) => {
      if (controls.mode === 'pc' || tapPid !== null || isUiTarget(e)) return;
      if (inStickZone(e.clientX, e.clientY)) return; // 圆盘内起点：只操作移动
      tapPid = e.pointerId;
      state.touch.tap = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== tapPid || controls.mode === 'pc') return;
      state.touch.tap = { x: e.clientX, y: e.clientY };
    });
    const endTap = (e: PointerEvent) => {
      if (e.pointerId !== tapPid) return;
      tapPid = null;
      state.touch.tap = null;
    };
    window.addEventListener('pointerup', endTap);
    window.addEventListener('pointercancel', endTap);
    // 左键=射击；右键=闪避（contextmenu 已全局拦截）
    window.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        if (e.target && (e.target as HTMLElement).closest && (e.target as HTMLElement).closest('button')) return; // 点击按钮不触发普攻
        this.keys.add('Mouse0'); this.clickEdge = true;
      }
      else if (e.button === 2) { this.dodgeEdge = true; this.rightDown = true; }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.keys.delete('Mouse0');
      if (e.button === 2) this.rightDown = false; // 木桩打靶：右键长按检测用按住状态
    });
  },
  get() {
    const k = this.keys;
    let left = k.has('KeyA') || k.has('ArrowLeft');
    let right = k.has('KeyD') || k.has('ArrowRight');
    if (left && right) {
      if (!this.moveWinner) this.moveWinner = Math.random() < 0.5 ? 'left' : 'right';
      if (this.moveWinner === 'left') right = false; else left = false;
    } else this.moveWinner = null;
    const out: any = {
      left, right,
      jump: k.has('KeyW') || k.has('ArrowUp') || k.has('Space'),
      shoot: k.has('KeyJ') || k.has('KeyK') || k.has('Mouse0') || this.clickEdge,
      ability: k.has('KeyE'),
      q: k.has('KeyQ'),
      dodge: this.dodgeEdge,
      down: k.has('KeyS') || k.has('ArrowDown'),
    };
    const t = state.touch;
    if (t) {
      out.left = out.left || t.left;
      out.right = out.right || t.right;
      out.jump = out.jump || t.jump;
      out.down = out.down || t.down;
      out.shoot = out.shoot || t.shoot || !!t.tap; // 移动端：按住屏幕=连射（点击确定方向）
      out.ability = out.ability || t.ability;
      out.q = out.q || t.q;
      out.dodge = out.dodge || t.dodge;
    }
    const r = state.renderer;
    if (controls.mode !== 'pc') {
      // 移动端操作1/2：点击屏幕确定普攻方向（tap 屏幕坐标 → 世界坐标，与 PC 鼠标同换算）
      if (r && t.tap) {
        out.mx = (t.tap.x * r.dpr - r.offX) / r.scale + r.camX;
        out.my = (t.tap.y * r.dpr - r.offY) / r.scale + r.camY;
      }
    } else if (r && this.mouse) {
      out.mx = (this.mouse.x * r.dpr - r.offX) / r.scale + r.camX;
      out.my = (this.mouse.y * r.dpr - r.offY) / r.scale + r.camY;
    }
    this.clickEdge = false;
    this.dodgeEdge = false;
    return out;
  },
};

const selection = { char: 0, skin: 0 }; // initGame 时从本地偏好恢复

const state: any = {
  touch: { left: false, right: false, jump: false, shoot: false, ability: false, q: false, dodge: false, down: false, tap: null as { x: number; y: number } | null },
  mode: null as string | null,
  match: null as Match | null,
  sprites: [] as Array<CharacterSprite | null>,
  renderer: null as Renderer | null,
  net: null as Net | null,
  localIndex: 0,
  acc: 0,
  last: 0,
  raf: 0,
  remoteInput: { left: false, right: false, jump: false, shoot: false, dodge: false },
  snaps: [] as Array<{ s: any; at: number }>,
  snapIv: 0,
  _hudSnapAt: 0,
  lastSend: 0,
  finished: false,
  fxAccum: [] as any[],
  cricketCfg: null as CricketCfg | null,
  meleeCfg: null as MeleeCfg | null,
  brCfg: null as BrCfg | null,
  meleePrevLeft: false, meleePrevRight: false, // 大混战A/D切换跟随的边沿检测
  pendingCpuChar: null as number | null,
};

let shell: GameShell;
let pingAt = 0;

function show(name: ScreenName) { shell.show(name); }

function toast(msg: string, ms = 2200) { shell.toast(msg, ms); }

/* ---------------- 视图构造（房主本地 / 房客快照+插值+预测） ---------------- */
function viewFromMatch(m: Match) {
  return {
    phase: m.phase,
    round: m.round,
    scores: m.scores,
    cd: m.countdown,
    players: m.players.map((p: any) => ({
      x: p.x, y: p.y, vx: p.vx, vy: p.vy, hp: p.hp, hm: p.hpMax || MAX_HP, f: p.facing,
      og: p.onGround, inv: p.hurtTimer > 0 ? 1 : 0, k: p.kick, d: p.dead, st: p.animState, dm: p.dummy ? 1 : 0, drn: p.drs || 0,
      stv: Math.round((p.stv || 0) * 10) / 10, fzv: Math.round((p.fz || 0) * 10) / 10, fzt: p.fzT || 0, // 木桩HUD：超时空值/冻结值
      e: Math.round(p.abilityCd * 10) / 10, lk: p.lockT || 0, la: p.lockAnim || 0,
      qk: p.qLockT || 0, qa: p.qLockAnim || 0,
      qc: Math.round(p.qCharges || 0), qd: Math.round((p.qCd || 0) * 10) / 10,
      ds: Math.round((p.doomState || 0) * 10) / 10,
      fz: Math.round(p.fz || 0), fzn: Math.round((p.fzT || 0) * 10) / 10, en: Math.round(p.energy || 0),
      mg: Math.round((p.magT || 0) * 10) / 10,
      fzc: Math.round(p.fzCrit || 0), mr: Math.round(p.magR || 0),
      sun: Math.round(p.sun || 0), // 阳光（体力条下方显示，>0才显示）
      qst: Math.round((p.qStateT || 0) * 10) / 10, // 太阳神Q特殊状态剩余秒数
      sm: Math.max(0, Math.min(100, p.stam || 0)), // 体力（大混战头顶体力条）
      lt: p.lockTarget == null ? -1 : p.lockTarget, qt: p.qLockTarget == null ? -1 : p.qLockTarget, // 锁定准心目标索引（大混战多目标）
    })),
    bullets: m.bullets.map((b: any) => [b.x, b.y, b.vx, b.vy, b.owner, b.bt, Math.round(b.sz || 0)]),
    drones: (m.drones || []).map((d: any) => ({ x: d.x, y: d.y, ow: d.ow, f: d.dir || (m.players[d.ow] ? m.players[d.ow].facing : 1) })),
    neb: (m.nebulas || []).map((n: any) => ({ x: n.x, y: n.y, vx: n.vx, vy: n.vy, life: n.life, ow: n.ow })), // 极寒星云
    auras: (m.auras || []).map((a: any) => ({ x: a.x, y: a.y, r: a.r, ow: a.ow })), // 圣光降临光圈（淡金色扩散环）
    rad: (m.radiations || []).map((r: any) => ({ x: Math.round(r.x), y: Math.round(r.y), t: Math.round(r.t * 20) / 20, dur: r.dur, r: r.r })), // 【辐射】场（红黑递减伤害场）
  };
}

function viewFromSnap(s: any) {
  return {
    phase: s.phase,
    round: s.round,
    scores: s.scores,
    cd: s.cd,
    players: s.p.map((p: any) => ({
      x: p.x, y: p.y, vx: p.vx, vy: p.vy, hp: p.hp, hm: p.hm || p.maxHp, f: p.f,
      og: p.og === 1, inv: p.inv === 1, k: p.k, d: p.d === 1, st: p.st, dm: p.dm || 0, drn: p.drn || 0,
      e: p.e || 0, lk: p.lk || 0, la: p.la || 0, qk: p.qk || 0, qa: p.qa || 0, qc: p.qc || 0, qd: p.qd || 0,
      ds: p.ds || 0,
      fz: p.fz || 0, fzn: p.fzn || 0, en: p.en || 0,
      mg: p.mg || 0,
      fzc: p.fzc || 0, mr: p.mr || 0,
      sun: p.sun || 0, qst: p.qst || 0,
      sm: p.sm || 0,
      lt: p.lt == null ? -1 : p.lt, qt: p.qt == null ? -1 : p.qt,
    })),
    bullets: s.b || [],
    drones: (s.dr || []).map((d: any) => ({ x: d[0], y: d[1], ow: d[2], f: d[3] })),
    neb: (s.neb || []).map((n: any) => ({ x: n.x, y: n.y, vx: n.vx, vy: n.vy, life: n.life, ow: n.ow })),
    auras: (s.aur || []).map((a: any) => ({ x: a[0], y: a[1], r: a[2], ow: a[3] })),
  };
}

function lerpView(a: any, b: any, t: number) {
  const out = {
    phase: b.phase, round: b.round, scores: b.scores, cd: b.cd,
    players: [] as any[], bullets: b.bullets, drones: b.drones || [],
    auras: (b.auras || []).map((ab2: any, i: number) => {
      const aa = (a.auras || [])[i];
      return aa ? { x: aa.x + (ab2.x - aa.x) * t, y: aa.y + (ab2.y - aa.y) * t, r: aa.r + (ab2.r - aa.r) * t, ow: ab2.ow } : ab2;
    }),
  };
  for (let i = 0; i < 2; i++) {
    const pa = a.players[i], pb = b.players[i];
    out.players.push({
      x: pa.x + (pb.x - pa.x) * t,
      y: pa.y + (pb.y - pa.y) * t,
      vx: pb.vx, vy: pb.vy, hp: pb.hp, hm: pb.hm || pb.maxHp, f: pb.f,
      og: pb.og, inv: pb.inv, k: pb.k, d: pb.d, st: pb.st, dm: pb.dm || 0, drn: pb.drn || 0,
      e: pb.e || 0, lk: pb.lk || 0, la: pb.la || 0, qk: pb.qk || 0, qa: pb.qa || 0, qc: pb.qc || 0, qd: pb.qd || 0,
      ds: pb.ds || 0,
      fz: pb.fz || 0, fzn: pb.fzn || 0, en: pb.en || 0,
      mg: pb.mg || 0,
      fzc: pb.fzc || 0, mr: pb.mr || 0,
      sun: pb.sun || 0, qst: pb.qst || 0,
      sm: pb.sm || 0,
      lt: pb.lt == null ? -1 : pb.lt, qt: pb.qt == null ? -1 : pb.qt,
    });
  }
  return out;
}

/* 本机视角的相机视野倍率：取本机角色武器 ai.visionMul（狙击豌豆1.3，玩家与CPU同规则，
 * 相机取景窗口1600×900→2080×1170）；斗蛐蛐观战固定1（观战不缩放）。开局无对局数据时为1 */
function visionMulNow() {
  const r = state.renderer!;
  // 斗蛐蛐：跟随模式下视角随跟随角色（跟随狙击豌豆则视野扩大30%）；自由移动固定1
  if (state.mode === 'cricket') {
    if (r.cricketCam !== 'free') {
      const w = state.match && state.match.weapons ? state.match.weapons[r.cricketCam as number] : null;
      return (w && w.ai && w.ai.visionMul) || 1;
    }
    return 1;
  }
  if (state.mode === 'melee' || state.mode === 'br') {
    // 大混战/大逃杀：玩家操控或观战跟随谁的镜头，就取谁的武器视野倍率（狙击130%）；自由观战1
    const r = state.renderer!;
    const idx = r.cricketCam === 'free' ? -1 : (r.cricketCam as number);
    const w = state.match && state.match.weapons ? state.match.weapons[idx] : null;
    return (w && w.ai && w.ai.visionMul) || 1;
  }
  const w = state.match && state.match.weapons ? state.match.weapons[state.localIndex] : null;
  return (w && w.ai && w.ai.visionMul) || 1;
}

function startLoop() {
  ensureBgLoop(); // 后台标签页兜底驱动
  state.last = performance.now();
  cancelAnimationFrame(state.raf);
  const frame = (now: number) => {
    state.raf = requestAnimationFrame(frame); // 先续帧：单帧异常不会终止循环
    try {
      const dt = Math.min(0.25, (now - state.last) / 1000);
      state.last = now;
      update(dt, now);
      state.renderer!.update(dt);
      const view = currentView();
      if (view) {
        // 观战相机标记：斗蛐蛐与大混战都用跟随/自由镜头（每帧覆盖，勿在startMelee单独设置）
        state.renderer!.cricket = state.mode === 'cricket' || state.mode === 'melee' || state.mode === 'br';
        state.renderer!.visionMul = visionMulNow(); // 相机视野倍率随本机角色（狙击豌豆1.3）
        const tu = $('touch-ui');
        const showTouch = controls.mode !== 'pc' && !!state.match; // 移动端操作1/2都显示触控UI
        const cricketFollow = state.mode === 'cricket' && state.renderer!.cricketCam !== 'free';
        if (tu) tu.style.display = showTouch && !cricketFollow ? 'block' : 'none';
        state.renderer!.draw(view, state.sprites, state.localIndex, dt);
      }
    } catch (err) { console.error('frame error:', err); }
  };
  state.raf = requestAnimationFrame(frame);
}

/* 后台标签页兜底：Worker 定时器不受可见性节流 */
let bgWorker: Worker | null = null;
function ensureBgLoop() {
  if (bgWorker) return;
  try {
    bgWorker = new Worker(URL.createObjectURL(new Blob(
      ['setInterval(()=>postMessage(1),' + U.bgFrameMs + ');'],
      { type: 'text/javascript' },
    )));
    let bgLast = 0;
    bgWorker.onmessage = () => {
      if (!document.hidden || !state.match || state.finished) return;
      const now = performance.now();
      const dt = Math.min(0.25, (now - (bgLast || now - 16.7)) / 1000);
      bgLast = now;
      try {
        update(dt, now);
        state.renderer!.update(dt);
        const view = currentView();
        if (view) {
          state.renderer!.visionMul = visionMulNow(); // 后台帧同样按本机角色设置视野倍率
          state.renderer!.draw(view, state.sprites, state.localIndex, dt);
        }
      } catch (err) { console.error('bg frame error:', err); }
    };
    document.addEventListener('visibilitychange', () => { bgLast = 0; });
  } catch (e) { /* Worker 不可用：退化为后台暂停 */ }
}

/* 徽章归属：斗蛐蛐观战跟随CPU时显示对应CPU的技能与冷却 */
function badgeIndex() {
  if (state.mode === 'cricket' && state.renderer) {
    return state.renderer.cricketCam === 'free' ? -1 : (state.renderer.cricketCam === 1 ? 1 : 0);
  }
  if ((state.mode === 'melee' || state.mode === 'br') && state.renderer) {
    // 大混战/大逃杀：显示当前跟随者的EQ技能徽标；自由移动隐藏
    return state.renderer.cricketCam === 'free' ? -1 : (state.renderer.cricketCam as number);
  }
  return state.localIndex;
}

// 大混战死亡播报：左下角条目（编号·植物名 死亡），2.6秒后淡出移除
const meleePrevDead: boolean[] = [];
function feedMeleeDeaths(m: Match) {
  if ((state.mode !== 'melee' && state.mode !== 'br') || !m || !m.players) return;
  for (const p of m.players) {
    if (p.dead && !meleePrevDead[p.i]) {
      meleePrevDead[p.i] = true;
      if (m.br != null && p.i === m.br.prey) continue; // 大逃杀猎物死亡=结束，不播报
      if (m.br != null) {
        // 大逃杀：追捕者死亡播报（P0=猎物、P1..=追捕者CPU1..N）
        const ci = state.brCfg?.hunters[p.i - 1]?.char;
        const host = $('melee-feed');
        if (host) {
          const item = document.createElement('div');
          item.className = 'g-feed-item';
          item.textContent = `CPU${p.i}·${ci != null ? CHARACTERS[ci].name : ''} 死亡`;
          host.appendChild(item);
          while (host.children.length > 4) host.removeChild(host.firstChild!);
          setTimeout(() => { item.remove(); }, 2600);
        }
      } else {
      const isYou = !!m.hasPlayer && p.i === 0;
      const ci = m.hasPlayer ? (p.i === 0 ? state.meleeCfg?.player?.char : state.meleeCfg?.list[p.i - 1]?.char) : state.meleeCfg?.list[p.i]?.char;
      const label = isYou ? '你' : `CPU${m.hasPlayer ? p.i : p.i + 1}·${ci != null ? CHARACTERS[ci].name : ''}`;
      const host = $('melee-feed');
      if (host) {
        const item = document.createElement('div');
        item.className = 'g-feed-item';
        item.textContent = isYou ? `${label}死亡（已进入观战）` : `${label} 死亡`;
        host.appendChild(item);
        while (host.children.length > 4) host.removeChild(host.firstChild!); // 最多4条
        setTimeout(() => { item.remove(); }, 2600);
      }
      }
    }
  }
}

function update(dt: number, now: number) {
  const m = state.match;
  feedMeleeDeaths(m);
  if (!m) return;

  const eB = $('e-badge');
  if (eB) {
    const bi = badgeIndex();
    const ab = state.match && state.match.weapons && state.match.weapons[bi];
    const view = currentView();
    const my = view && view.players[bi];
    if (ab && ab.ability && my) {
      eB.style.display = '';
      if (ab.ability.kind === 'sunmeteorE') {
        // E天降神光（究极太阳神）：无冷却，徽标显示当前阳光数/150，阳光≥150时亮
        const sun = Math.round(my.sun || 0);
        const denom = ab.ability.badgeDenom || 150, readyAt = ab.ability.badgeReadyAt || 150;
        eB.textContent = 'E 阳光 ' + sun + '/' + denom;
        eB.style.color = sun >= readyAt ? '#ffd27a' : '#5a6678';
      } else {
        const en = Math.round(my.en || 0);
        const base = my.e > 0 ? 'E ' + my.e.toFixed(1) + 's' : 'E 就绪';
        eB.textContent = ab.ability.kind === 'heal' ? base + ' · 能量' + en : base;
        eB.style.color = my.e > 0 ? '#5a6678' : '#ffd27a';
      }
    } else eB.style.display = 'none';

    // 木桩模式：30秒滚动窗口伤害统计
    const dS = $('dummy-stats');
    if (dS) {
      if (state.mode === 'dummy' && state.match) {
        const nowT = state.match.time || 0;
        const winStart = Math.max(0, nowT - 30);
        const hits = (state.match.dummyHits || []).filter((h: any) => h.t >= winStart);
        const total = hits.reduce((acc: number, h: any) => acc + h.dmg, 0);
        const dur = Math.max(1, nowT - winStart);
        const mx = hits.reduce((acc: number, h: any) => Math.max(acc, h.dmg), 0);
        const last = hits.length ? hits[hits.length - 1].dmg : 0;
        dS.style.display = '';
        const view2 = currentView();
        const dm2 = view2 && view2.players[1];
        dS.innerHTML = `<div class="ds-title">木桩 · 30秒统计</div>` +
          `<div>总伤害 <b>${total}</b></div>` +
          `<div>平均伤害 <b>${(total / dur).toFixed(1)}</b>/s</div>` +
          `<div>最大伤害 <b>${mx}</b></div>` +
          `<div>最后一次 <b>${last}</b></div>` +
          (dm2 ? `<div>超时空值 <b style="color:#c8d8ff">${dm2.stv ?? 0}</b>${(dm2.stv ?? 0) >= 40 ? '（爆发!）' : ''}</div>` +
          `<div>冻结值 <b style="color:#8fe8ff">${dm2.fzv ?? 0}</b>${(dm2.fzt ?? 0) > 0 ? '（冻结中）' : ''}</div>` : '');
      } else dS.style.display = 'none';
    }

    // Q大招徽标
    const qB = $('q-badge');
    if (qB) {
      const w = state.match && state.match.weapons && state.match.weapons[bi];
      const myView = currentView();
      const me = myView && myView.players[bi];
      if (w && w.ult && me) {
        qB.style.display = '';
        if (w.ult.minCharges == null) {
          // 冷却型大招（nova/selfblast/spruceQ/starmeteor/dronstate/sweepq/bigshot）：显示冷却倒计时
          const cd = Math.max(0, me.qd || 0);
          const ready = cd <= 0.05;
          qB.textContent = ready ? 'Q 就绪' : 'Q 冷却 ' + cd.toFixed(1) + 's';
          qB.style.color = ready ? '#ff8a9a' : '#5a6678';
        } else {
          // 充能型大招（狙击毁灭狙击）：显示充能层数
          const ready = me.qc >= w.ult.minCharges;
          qB.textContent = ready ? 'Q 就绪 ' + me.qc : 'Q 充能 ' + me.qc + '/' + w.ult.minCharges;
          qB.style.color = ready ? '#ff8a9a' : '#5a6678';
        }
      } else qB.style.display = 'none';
    }
  }
  if (state.net && now - (pingAt || 0) > 1000) {
    pingAt = now;
    const pb = $('ping-badge');
    if (pb) pb.textContent = state.mode === 'practice' ? '-- ms' : (state.net.ping || 0) + ' ms';
  }

  if (state.mode === 'host') {
    state.acc += dt;
    let steps = 0;
    while (state.acc >= DT && steps < 15) {
      stepMatch(m, [input.get(), state.remoteInput]);
      if (m.fx.length) {
        state.renderer!.addFx(m.fx.map((f: any) => [f.t, f.x, f.y, f.dir || 0, f]));
        // 本地渲染之外累积特效，随下一次快照发给房客
        for (const f of m.fx) state.fxAccum.push([f.t, Math.round(f.x), Math.round(f.y), f.dir || 0, f] as any);
      }
      state.acc -= DT;
      steps++;
      // 每帧都发快照（直连60Hz；中继模式 rLast 按tick去重自动降为节拍频率）
      state.net.send(snapshot(m));
      if (state.fxAccum.length) {
        state.net.send({ t: 'fx', list: state.fxAccum.splice(0, state.fxAccum.length) });
      }
      handlePhaseChange();
    }
    state.acc = Math.min(state.acc, DT);
  } else if (state.mode === 'dummy') {
    // 木桩模式：打靶=木桩静止（右键长按木桩3秒删除并重置数据，左键新位置放置）；实战=木桩只躲避不攻击
    const placingClick = input.clickEdge; // get()会消费clickEdge边沿，先快照
    const inp = input.get();
    const r = state.renderer!;
    const p1 = m.players[1];
    // 打靶交互：右键按住且鼠标指向木桩身上持续3秒 → 删除木桩+重置30秒数据，进入放置模式；左键点击放置
    if ((!m.players[1].dummyLive) && !m.dummyPlacing && r && inp.mx != null
        && Math.abs(inp.mx - p1.x) < 70 && inp.my > p1.y - 110 && inp.my < p1.y + 50) {
      if (input.rightDown) {
        m.dummyHoldT = (m.dummyHoldT || 0) + dt;
        if (m.dummyHoldT >= 3) {
          m.dummyHoldT = 0;
          m.dummyPlacing = true; // 进入放置模式
          m.dummyHits = [];      // 重置30秒统计数据
          p1.dead = true;        // 删除木桩（不参与命中/渲染/回合判定）
          toast('木桩已删除，数据已重置：左键点击新位置放置木桩');
        }
      } else m.dummyHoldT = 0;
    } else m.dummyHoldT = 0;
    // 放置模式：左键点击位置生成木桩（y超过地面则贴地）
    if (m.dummyPlacing && placingClick && inp.mx != null) {
      m.dummyPlacing = false;
      p1.dead = false;
      const AR = constants.game.arena;
      p1.x = Math.max(24, Math.min(inp.mx, AR.w - 24));
      p1.y = Math.min(inp.my, AR.ground);
      p1.vx = 0; p1.vy = 0;
      m.dummyHits = []; // 新木桩重新统计
      toast('木桩已放置');
    }
    const in2: any = m.players[1].dummyLive ? (() => { const e: any = aiInput(m, p1); e.shoot = false; e.ability = false; e.q = false; return e; })() : {};
    state.acc += dt;
    let steps = 0;
    while (state.acc >= DT && steps < 15) {
      stepMatch(m, [inp, in2]);
      if (m.fx.length) state.renderer!.addFx(m.fx.map((f: any) => [f.t, f.x, f.y, f.dir || 0, f]));
      state.acc -= DT;
      steps++;
      handlePhaseChange();
    }
    state.acc = Math.min(state.acc, DT);
  } else if (state.mode === 'practice') {
    state.acc += dt;
    let steps = 0;
    while (state.acc >= DT && steps < 15) {
      stepMatch(m, [input.get(), aiInput(m, m.players[1])]);
      if (m.fx.length) state.renderer!.addFx(m.fx.map((f: any) => [f.t, f.x, f.y, f.dir || 0, f]));
      state.acc -= DT;
      steps++;
      handlePhaseChange();
    }
    state.acc = Math.min(state.acc, DT); // 机器过慢时丢弃积压，避免恢复后快进
  } else if (state.mode === 'cricket') {
    if (state.renderer!.cricketCam === 'free') {
      const inp = input.get();
      const sp = 1120 * dt; // 自由移动平移速度（翻倍）
      const r = state.renderer!;
      if (inp.left) r.camX -= sp;
      if (inp.right) r.camX += sp;
      if (inp.jump) r.camY -= sp;
      if (inp.down) r.camY += sp;
    }
    state.acc += dt;
    let steps = 0;
    while (state.acc >= DT && steps < 15) {
      stepMatch(m, [aiInput(m, m.players[0]), aiInput(m, m.players[1])]);
      if (m.fx.length) state.renderer!.addFx(m.fx.map((f: any) => [f.t, f.x, f.y, f.dir || 0, f]));
      state.acc -= DT;
      steps++;
      handlePhaseChange();
    }
    state.acc = Math.min(state.acc, DT);
  } else if (state.mode === 'melee' || state.mode === 'br') {
    // 大混战/大逃杀：玩家参战时P0为人类操作（相机锁定自身）；玩家死亡/纯CPU混战进入观战（跟随/自由移动）
    const r = state.renderer!;
    const spectate = !m.hasPlayer || !!(m.players[0] && m.players[0].dead);
    if (!spectate) {
      // 玩家操控：P0人类输入（WASD+鼠标），其余CPU由aiInput驱动；相机锁定跟随玩家
      r.cricketCam = 0;
      const inpP = input.get();
      const rest = m.players.slice(1).map((p) => aiInput(m, p));
      state.acc += dt;
      let steps = 0;
      while (state.acc >= DT && steps < 15) {
        stepMatch(m, [inpP, ...rest]);
        if (m.fx.length) state.renderer!.addFx(m.fx.map((f: any) => [f.t, f.x, f.y, f.dir || 0, f]));
        state.acc -= DT;
        steps++;
        handlePhaseChange();
      }
      state.acc = Math.min(state.acc, DT);
      return;
    }
    const inp0 = input.get();
    if (r.cricketCam !== 'free') {
      const aliveIdx = m.players.filter((p) => !p.dead && p.hp > 0).map((p) => p.i);
      const cur = r.cricketCam as number;
      const curAlive = m.players[cur] && !m.players[cur].dead && m.players[cur].hp > 0;
      if (!curAlive || !aliveIdx.includes(cur)) {
        // 被跟随的CPU死亡：自动切换为自由移动（若仍有存活者则跟随第一个存活CPU）
        r.cricketCam = aliveIdx.length ? aliveIdx[0] : 'free';
        if (!aliveIdx.length) { /* 全灭：自由移动（matchEnd 即将结算） */ }
      } else {
        // A/D切换（按键边沿触发，避开移动仲裁与touch状态）：只切到存活CPU（循环），死亡目标跳过
        if (input.rightEdge || input.leftEdge) {
          const step = input.rightEdge ? 1 : -1;
          let n = cur;
          for (let k = 0; k < m.players.length; k++) { n = (n + step + m.players.length) % m.players.length; if (aliveIdx.includes(n)) break; }
          r.cricketCam = aliveIdx.includes(n) ? n : cur;
        }
      }
    } else {
      const sp = 1120 * dt; // 自由移动平移速度（翻倍）
      if (inp0.left) r.camX -= sp;
      if (inp0.right) r.camX += sp;
      if (inp0.jump) r.camY -= sp;
      if (inp0.down) r.camY += sp;
    }
    input.leftEdge = input.rightEdge = false; // 边沿已消费
    state.meleePrevLeft = !!inp0.left;
    state.meleePrevRight = !!inp0.right;
    state.acc += dt;
    let steps = 0;
    while (state.acc >= DT && steps < 15) {
      stepMatch(m, m.players.map((p) => aiInput(m, p)));
      if (m.fx.length) state.renderer!.addFx(m.fx.map((f: any) => [f.t, f.x, f.y, f.dir || 0, f]));
      state.acc -= DT;
      steps++;
      handlePhaseChange();
    }
    state.acc = Math.min(state.acc, DT);
  } else if (state.mode === 'guest') {
    const inp = input.get();
    if (now - state.lastSend > 1000 / 60) {
      state.lastSend = now;
      state.net.send({ t: 'input', ...inp });
    }
  }
}

function handlePhaseChange() {
  const m = state.match;
  if (state.mode === 'guest') return;
  if (m.phase === 'matchEnd' && !state.finished) {
    state.finished = true;
    showResult(m.winner === state.localIndex);
    if (state.mode === 'host') {
      state.net.send({ t: 'end', winner: m.winner, scores: m.scores });
    }
  }
  // roundEnd → matchEnd / 下一回合的推进由 sim 状态机按 phaseTimer 处理，这里不再干预
  updateHud();
}

function updateHud() {
  const m = state.match;
  if (!m) return;
  const pct = (hp: number, max?: number) => Math.max(0, Math.min(100, (hp / (max || MAX_HP)) * 100)) + '%';
  const h1 = $('hp-p1'), h2 = $('hp-p2'), s1 = $('stam-p1'), s2 = $('stam-p2');
  const rs = $('round-score'), rl = $('round-label');
  if (m.melee) {
    // 大混战：完全隐藏左右上角血条/体力条（含外框空壳）与 YOU/RIVAL 标签（头顶已有等比血条/体力条）
    const hudEls: Array<HTMLElement | null | undefined> = [h1?.closest('.g-hpbar') as HTMLElement, h2?.closest('.g-hpbar') as HTMLElement, s1?.closest('.g-stambar') as HTMLElement, s2?.closest('.g-stambar') as HTMLElement, $('name-p1'), $('name-p2')];
    for (const el of hudEls) if (el) el.style.display = 'none';
  } else {
    const hudEls: Array<HTMLElement | null | undefined> = [h1?.closest('.g-hpbar') as HTMLElement, h2?.closest('.g-hpbar') as HTMLElement, s1?.closest('.g-stambar') as HTMLElement, s2?.closest('.g-stambar') as HTMLElement, $('name-p1'), $('name-p2')];
    for (const el of hudEls) if (el) el.style.display = '';
  }
  if (!m.melee) {
    if (h1) h1.style.width = pct(m.players[0].hp);
    if (h2) h2.style.width = pct(m.players[1].hp);
    if (s1) s1.style.width = Math.max(0, Math.min(100, m.players[0].stam)) + '%';
    if (s2) s2.style.width = Math.max(0, Math.min(100, m.players[1].stam)) + '%';
  }
  if (m.melee) {
    const alive = m.players.filter((p) => !p.dead && p.hp > 0).length;
    if (rs) rs.textContent = `存活 ${alive}/${m.melee}`;
    if (rl) rl.textContent = `MELEE`;
  } else {
    if (rs) rs.textContent = `${m.scores[0]} : ${m.scores[1]}`;
    if (rl) rl.textContent = `ROUND ${m.round}`;
  }
  // 阳光显示（究极太阳神）：P1 左上体力条下方、P2/CPU2 右上体力条下方；阳光>0才显示。
  // 斗蛐蛐跟随模式只显示跟随角色的阳光，自由移动显示双方
  const cam = state.renderer ? state.renderer.cricketCam : 'free';
  const followIdx = state.mode === 'cricket' && cam !== 'free' ? cam : -1; // -1=双方都显示
  updateSunText($('sun-p1'), followIdx === 1 ? 0 : Math.round(m.players[0].sun || 0));
  updateSunText($('sun-p2'), followIdx === 0 ? 0 : Math.round(m.players[1].sun || 0));
}

/** 阳光文本元素更新：阳光>0 显示，否则隐藏 */
function updateSunText(el: HTMLElement | null, sun: number) {
  if (!el) return;
  const show = sun > 0;
  el.style.display = show ? '' : 'none';
  if (show) el.textContent = '阳光 ' + sun;
}

function updateHudFromSnap(s: any) {
  const pct = (hp: number, max?: number) => Math.max(0, Math.min(100, (hp / (max || MAX_HP)) * 100)) + '%';
  const h1 = $('hp-p1'), h2 = $('hp-p2'), s1 = $('stam-p1'), s2 = $('stam-p2');
  const rs = $('round-score'), rl = $('round-label');
  if (h1) h1.style.width = pct(s.p[0].hp);
  if (h2) h2.style.width = pct(s.p[1].hp);
  if (s1) s1.style.width = Math.max(0, Math.min(100, s.p[0].sm ?? 100)) + '%';
  if (s2) s2.style.width = Math.max(0, Math.min(100, s.p[1].sm ?? 100)) + '%';
  if (rs) rs.textContent = `${s.scores[0]} : ${s.scores[1]}`;
  if (rl) rl.textContent = `ROUND ${s.round}`;
  // 联机：阳光显示（快照字段 sun），双方都显示（联机非斗蛐蛐观战）
  updateSunText($('sun-p1'), Math.round(s.p[0].sun || 0));
  updateSunText($('sun-p2'), Math.round(s.p[1].sun || 0));
}

/* 本地预测已移除：房客渲染完全依赖快照插值（按到达时间平滑过渡） */
function currentView() {
  const m = state.match;
  if (state.mode === 'guest') {
    const buf = state.snaps;
    if (buf.length === 0) return null;
    if (buf.length === 1) return viewFromSnap(buf[0].s);
    // 按到达时间插值：渲染时刻落后最新快照约1.5×间隔（60Hz≈25ms），抖动自适应
    const latest = buf[buf.length - 1];
    const delay = Math.max(state.snapIv ? state.snapIv * 1.5 : 25, 20);
    const renderT = performance.now() - delay;
    let a: any = null, b: any = null;
    for (let i = buf.length - 1; i > 0; i--) {
      if (buf[i - 1].at <= renderT && buf[i].at >= renderT) { a = buf[i - 1]; b = buf[i]; break; }
    }
    if (!a || !b) return viewFromSnap(latest.s);
    const span = b.at - a.at;
    if (span <= 0 || span > 150) return viewFromSnap(b.s);
    const t = Math.min(1, Math.max(0, (renderT - a.at) / span));
    return lerpView(viewFromSnap(a.s), viewFromSnap(b.s), t);
  }
  return viewFromMatch(m);
}

/* ---------------- 移动端摇杆与技能按钮 ---------------- */
function setupTouch() {
  const T = state.touch;
  const bindStick = (baseId: string, knobId: string, onMove: (dx: number, dy: number, len: number) => void) => {
    const base = document.getElementById(baseId);
    const knob = document.getElementById(knobId);
    if (!base || !knob || base.dataset.bound) return; // dataset 防重复绑定（元素可能被 React 重挂载）
    base.dataset.bound = '1';
    let pid: number | null = null;
    const setKnob = (dx: number, dy: number) => { knob.style.transform = `translate(${dx * 42}px, ${dy * 42}px)`; };
    const handle = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      const r = base.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      setKnob(dx, dy);
      onMove(dx, dy, len);
    };
    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pid = e.pointerId;
      try { base.setPointerCapture(pid); } catch (_) {}
      handle(e);
    });
    base.addEventListener('pointermove', handle);
    const end = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      pid = null;
      setKnob(0, 0);
      onMove(0, 0, 0);
    };
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
  };
  bindStick('joy-move', 'knob-move', (dx, dy) => {
    T.left = dx < -0.32;
    T.right = dx > 0.32;
    T.jump = dy < -0.5;
    T.down = dy > 0.5;
  });
  // 操作模式决定技能按钮布局（mobile=操作1左侧 / mobile2=操作2右侧）；普攻方向由点击屏幕确定
  const tu = document.getElementById('touch-ui');
  if (tu) tu.dataset.mode = controls.mode;
  const bindBtn = (id: string, key: string) => {
    const el = document.getElementById(id);
    if (!el || el.dataset.bound) return;
    el.dataset.bound = '1';
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); (T as any)[key] = true; el.classList.add('on'); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) =>
      el.addEventListener(ev, () => { (T as any)[key] = false; el.classList.remove('on'); }));
  };
  bindBtn('tb-e', 'ability');
  bindBtn('tb-q', 'q');
  bindBtn('tb-dodge', 'dodge');
}

function showResult(won: boolean) {
  const m = state.match;
  const title = $('result-title'), sub = $('result-sub');
  if (state.mode === 'br') {
    // 大逃杀：猎物胜/追捕者胜
    const preyWin = m.winner === (m.br && m.br.prey);
    const n = m.br ? m.players.length - 1 : 0;
    if (m.hasPlayer) {
      if (title) { title.textContent = preyWin ? '胜利' : '失败'; title.style.color = preyWin ? '#ffd27a' : '#ff5566'; }
      if (sub) sub.textContent = preyWin ? `${n}名追捕者全灭` : `你被${n}名追捕者击杀`;
    } else {
      const ci = state.brCfg?.prey?.char;
      if (title) { title.textContent = preyWin ? `猎物·${ci != null ? CHARACTERS[ci].name : ''} 获胜` : '追捕者获胜'; title.style.color = '#ffd27a'; }
      if (sub) sub.textContent = preyWin ? `${n}名追捕者全灭` : `猎物被${n}名追捕者击杀`;
    }
    show('result');
    return;
  }
  if (state.mode === 'melee') {
    const w = m.winner >= 0 ? m.players[m.winner] : null;
    const isYou = !!m.hasPlayer && !!w && w.i === 0;
    // 玩家模式下 players[0]=玩家、players[1..]=CPU：贴图索引相应偏移
    const ci = w && state.meleeCfg ? (m.hasPlayer ? (w.i === 0 ? state.meleeCfg.player?.char : state.meleeCfg.list[w.i - 1]?.char) : state.meleeCfg.list[w.i]?.char) : undefined;
    const name = isYou ? '你' : w ? `CPU${m.hasPlayer ? w.i : w.i + 1}·${ci != null ? CHARACTERS[ci].name : ''}` : '无人';
    if (title) { title.textContent = isYou ? '胜利' : `${name} 获胜`; title.style.color = isYou ? '#ffd27a' : '#ffd27a'; }
    if (sub) sub.textContent = `${m.melee}人大混战` + (isYou ? ' · 你活到了最后' : '');
    show('result');
    return;
  }
  if (state.mode === 'cricket') {
    const n1 = $('name-p1'), n2 = $('name-p2');
    const winnerName = m.winner === 0 ? (n1 ? n1.textContent : 'CPU1') : (n2 ? n2.textContent : 'CPU2');
    if (title) { title.textContent = winnerName + ' 获胜'; title.style.color = '#ffd27a'; }
  } else {
    if (title) { title.textContent = won ? '胜利' : '失败'; title.style.color = won ? '#ffd27a' : '#ff5566'; }
  }
  if (sub) sub.textContent = `${m.scores[0]} : ${m.scores[1]}`;
  show('result');
}

/** 当前花名册意图：applyRoster 最近一次请求。资源加载完成时按此重放，
 * 避免加载回调把对局中的 CPU 槽位覆盖回待机角色（贴图与角色不符的根源）。
 */
let rosterIntent: { h: number; hs: number; g: number; gs: number; melee?: Array<{ char: number; skin: number }> } | null = null;

function applyRoster(hostChar: number, hostSkin: number, guestChar: number, guestSkin: number) {
  rosterIntent = { h: hostChar, hs: hostSkin, g: guestChar, gs: guestSkin };
  const a = characterAt(hostChar, hostSkin);
  if (!a.skin.img) return; // 贴图未就绪（挂载早于资源加载完成）：加载完成后 reapplyRoster 会重放
  const b = guestChar === -1 ? null : characterAt(guestChar, guestSkin);
  state.sprites = [new CharacterSprite(a.skin.img), b && b.skin.img ? new CharacterSprite(b.skin.img) : null];
}

/** 大混战花名册：为N个CPU各建精灵（皮肤随机）；贴图未就绪时记录意图等重放 */
function applyMeleeRoster(list: Array<{ char: number }>) {
  const picks = list.map(({ char }) => ({
    char,
    skin: Math.floor(Math.random() * CHARACTERS[char].skins.length),
  }));
  rosterIntent = { h: picks[0].char, hs: picks[0].skin, g: -1, gs: -1, melee: picks };
  const ready = picks.every(({ char, skin }) => CHARACTERS[char].skins[skin].img);
  if (!ready) return; // 等资源加载完成后 reapplyRoster 重放
  state.sprites = picks.map(({ char, skin }) => new CharacterSprite(CHARACTERS[char].skins[skin].img!));
}

/** 按最近意图重放花名册（无意图时用选角待机组合） */
function reapplyRoster() {
  if (rosterIntent && rosterIntent.melee) {
    applyMeleeRoster(rosterIntent.melee);
    return;
  }
  if (rosterIntent) applyRoster(rosterIntent.h, rosterIntent.hs, rosterIntent.g, rosterIntent.gs);
  else applyRoster(selection.char, selection.skin, selection.char === 0 ? 1 : 0, 0);
}

function startMessage(net: Net) {
  const pi = net.peerInfo || {};
  return {
    t: 'start',
    seed: state.match.seed,
    hostChar: selection.char,
    hostSkin: selection.skin,
    guestChar: pi.guestChar ?? 0,
    guestSkin: pi.guestSkin ?? 0,
  };
}

function weaponsFor(charA: number, charB: number) {
  const wb = charB === -1 ? { type: 'none' } : CHARACTERS[charB]?.weapon;
  return [CHARACTERS[charA]?.weapon, wb];
}

function startGame(hostChar: number, hostSkin: number, guestChar: number, guestSkin: number, opts?: any) {
  applyRoster(hostChar, hostSkin, guestChar, guestSkin);
  state.weapons = weaponsFor(hostChar, guestChar);
  state.match = createMatch(Date.now() & 0xffff, state.weapons, opts);
  state.finished = false;
  state.acc = 0;
  state.snaps = [];
  state.renderer!.camInit = false;
  state.renderer!.cricketCam = 0;
  state.renderer!.melee = false; // 清理大混战头顶血条开关
  const cc = $('cam-ctrl');
  if (cc) cc.style.display = state.mode === 'cricket' ? 'flex' : 'none';
  show('hud');
  startLoop();
}

/* ---------------- 单机模式 ---------------- */
/** 大混战：N个CPU自由混战（3倍地图、随机出生、剩1人获胜） */
function startMelee() {
  const cfg = state.meleeCfg!;
  state.mode = 'melee';
  input.leftEdge = input.rightEdge = false; // 清残留边沿
  state.localIndex = 0;
  const hasPlayer = !!cfg.player;
  const cpuN = hasPlayer ? Math.min(cfg.count, constants.melee.maxCpus - 1) : cfg.count; // 玩家占1名额：总数≤maxCpus
  const cpuChars = cfg.list.slice(0, cpuN).map(({ char }) => CHARACTERS[char].weapon);
  const weapons = hasPlayer ? [CHARACTERS[cfg.player!.char].weapon, ...cpuChars] : cpuChars;
  meleePrevDead.length = 0; // 清死亡播报缓存
  state.match = createMatch(Date.now() & 0xffff, weapons, { melee: hasPlayer ? cpuN + 1 : cpuN });
  state.match.hasPlayer = hasPlayer; // 大混战玩家参战标记（P0人类操作，死亡后进入观战）
  state.finished = false;
  state.acc = 0;
  state.snaps = [];
  state.match.cpuDiffs = hasPlayer ? ['normal', ...cfg.list.slice(0, cpuN).map(({ diff }) => resolveDiff(diff))] : cfg.list.slice(0, cpuN).map(({ diff }) => resolveDiff(diff));
  applyMeleeRoster(hasPlayer ? [{ char: cfg.player!.char }, ...cfg.list.slice(0, cpuN)] : cfg.list.slice(0, cpuN)); // 全员贴图（含玩家）
  const r = state.renderer!;
  r.camInit = false;
  r.cricket = true;      // 启用观战相机（跟随/WASD平移+滚轮缩放）
  r.cricketCam = 0;      // 大混战开局跟随CPU1（A/D切换跟随）
  r.freeZoom = 1;
  r.melee = true;        // 头顶血条/体力条绘制开关
  const rb = $('room-badge'), pb = $('ping-badge');
  if (rb) rb.textContent = `MELEE ×${cfg.count}`;
  if (pb) pb.textContent = '-- ms';
  const cc = $('cam-ctrl');
  if (cc) cc.style.display = 'none';
  show('hud');
  startLoop();
}

/** 大逃杀：猎物（P0，1.5N倍血量/N倍伤害）被N名追捕者围剿；大地图随机出生（可在空中）；追捕者互不伤害/不阻挡/不索敌 */
function startBr() {
  const cfg = state.brCfg!;
  state.mode = 'br';
  input.leftEdge = input.rightEdge = false;
  state.localIndex = 0;
  const n = cfg.n;
  const preyChar = CHARACTERS[cfg.prey.char].weapon;
  const hunterChars = cfg.hunters.map(({ char }) => CHARACTERS[char].weapon);
  const weapons = [preyChar, ...hunterChars];
  meleePrevDead.length = 0; // 清死亡播报缓存
  state.match = createMatch(Date.now() & 0xffff, weapons, { melee: n + 1, br: { prey: 0, dmgMul: Math.sqrt(n) } }); // 猎物伤害=√N倍
  state.match.hasPlayer = !!cfg.prey.player; // 猎物=玩家：P0人类操作，死亡后观战
  state.finished = false;
  state.acc = 0;
  state.snaps = [];
  state.match.cpuDiffs = [cfg.prey.diff ? resolveDiff(cfg.prey.diff) : 'normal', ...cfg.hunters.map(({ diff }) => resolveDiff(diff))];
  const prey = state.match.players[0];
  prey.hpMax = Math.round(constants.game.maxHp * 1.5 * n); // 猎物1.5N倍血量
  prey.hp = prey.hpMax;
  applyMeleeRoster([{ char: cfg.prey.char }, ...cfg.hunters]); // 全员贴图
  const r = state.renderer!;
  r.cricket = true;      // 启用大地图相机/视野缩放管线（同大混战）
  r.cricketCam = 0;      // 开局跟随猎物（P0）
  r.freeZoom = 1;
  r.melee = true;        // 头顶血条/体力条绘制开关
  const rb = $('room-badge'), pb = $('ping-badge');
  if (rb) rb.textContent = `BR ×${cfg.n}`; // 大逃杀角标：追捕者数量
  if (pb) pb.textContent = '-- ms';
  const cc = $('cam-ctrl');
  if (cc) cc.style.display = 'none';
  show('hud');
  startLoop();
}

function startCricket() {
  const { c1, d1, c2, d2 } = state.cricketCfg!;
  state.mode = 'cricket';
  state.localIndex = 0;
  const s1 = Math.floor(Math.random() * CHARACTERS[c1].skins.length);
  const s2 = Math.floor(Math.random() * CHARACTERS[c2].skins.length);
  const n1 = $('name-p1'), n2 = $('name-p2'), rb = $('room-badge'), pb = $('ping-badge');
  if (n1) n1.textContent = 'CPU1·' + CHARACTERS[c1].name;
  if (n2) n2.textContent = 'CPU2·' + CHARACTERS[c2].name;
  if (rb) rb.textContent = 'CRICKET';
  if (pb) pb.textContent = '-- ms';
  startGame(c1, s1, c2, s2);
  state.match.cpuDiffs = [resolveDiff(d1), resolveDiff(d2)];
}

function startPractice(cpuChar: number, cpuDiff: string) {
  state.mode = 'practice';
  state.localIndex = 0;
  if (!Number.isInteger(cpuChar)) cpuChar = Math.floor(Math.random() * CHARACTERS.length);
  cpuDiff = resolveDiff(cpuDiff);
  const cpuSkin = Math.floor(Math.random() * CHARACTERS[cpuChar].skins.length);
  const n1 = $('name-p1'), n2 = $('name-p2'), rb = $('room-badge'), pb = $('ping-badge');
  if (n1) n1.textContent = 'YOU';
  if (n2) n2.textContent = 'CPU·' + CHARACTERS[cpuChar].name;
  if (rb) rb.textContent = 'PRACTICE';
  if (pb) pb.textContent = '-- ms';
  startGame(selection.char, selection.skin, cpuChar, cpuSkin);
  state.match.cpuDiff = cpuDiff;
}

function startDummy() {
  showDummyPicker();
}

/** 木桩模式选择：实战（选CPU难度，木桩会躲避）/ 打靶（当前木桩+右键长按重置交互） */
function showDummyPicker() {
  const old = document.getElementById('dummy-picker');
  if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'dummy-picker';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(10,14,20,0.86);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;z-index:9999;font-family:inherit';
  ov.innerHTML = `<div style="color:#ffd27a;font-size:22px;font-weight:700">木桩模式</div>` +
    `<div style="display:flex;gap:14px">` +
    `<button id="dp-live" style="padding:12px 30px;font-size:16px;background:#2b6cb0;color:#fff;border:none;border-radius:8px;cursor:pointer">实战（木桩会躲避）</button>` +
    `<button id="dp-target" style="padding:12px 30px;font-size:16px;background:#38a169;color:#fff;border:none;border-radius:8px;cursor:pointer">打靶</button>` +
    `</div><div id="dp-diff" style="display:none;flex-direction:column;align-items:center;gap:10px">` +
    `<div style="color:#cbd5e0">选择木桩CPU难度</div>` +
    `<div style="display:flex;gap:10px">` +
    `<button data-d="normal" style="padding:9px 22px;background:#4a5568;color:#fff;border:none;border-radius:6px;cursor:pointer">普通</button>` +
    `<button data-d="hard" style="padding:9px 22px;background:#4a5568;color:#fff;border:none;border-radius:6px;cursor:pointer">困难</button>` +
    `<button data-d="inferno" style="padding:9px 22px;background:#c53030;color:#fff;border:none;border-radius:6px;cursor:pointer">炼狱</button>` +
    `</div></div>` +
    `<button id="dp-cancel" style="margin-top:6px;padding:7px 18px;background:transparent;color:#718096;border:1px solid #4a5568;border-radius:6px;cursor:pointer">取消</button>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  $('dp-cancel')!.onclick = close;
  $('dp-target')!.onclick = () => { close(); startDummyReal(false, ''); };
  $('dp-live')!.onclick = () => {
    ($('dp-diff') as HTMLElement)!.style.display = 'flex';
    (ov.querySelector('#dp-diff')!.querySelectorAll('button[data-d]') as any).forEach((b: HTMLButtonElement) => {
      b.onclick = () => { close(); startDummyReal(true, b.dataset.d || 'hard'); };
    });
  };
}

function startDummyReal(live: boolean, diff: string) {
  try {
    const back = $('btn-dummy-back');
    if (back) back.style.display = '';
    state.mode = 'dummy';
    state.localIndex = 0;
    const n1 = $('name-p1'), n2 = $('name-p2'), rb = $('room-badge'), pb = $('ping-badge');
    if (n1) n1.textContent = 'YOU';
    if (n2) n2.textContent = live ? '木桩·僵尸火红莲（实战·只躲避）' : '木桩·僵尸火红莲（无限血·打靶）';
    if (rb) rb.textContent = live ? 'DUMMY·实战' : 'DUMMY·打靶';
    if (pb) pb.textContent = '-- ms';
    startGame(selection.char, selection.skin, -1, 0, { dummy: true, live, diff });
  } catch (err: any) {
    console.error('[dummy] 进入失败:', err);
    toast('进入木桩模式失败：' + (err && err.message ? err.message : err));
  }
}

/* ---------------- online ---------------- */
/** 房主进入已创建的房间。POST /api/room/create 已由菜单页完成，
 * code/token 经 URL 查询参数传入 /play 页面后再交到这里。
 */
async function hostRoom(code: string, token: string) {
  try {
    if (!code || !token) throw new Error('缺少房间参数');
    const net = new Net();
    net.adopt(code, token, 'host');
    state.net = net;
    state.mode = 'host';
    state.localIndex = 0;
    state.finished = false;
    state.snaps = [];
    state.fxAccum = [];

    const rc = $('room-code');
    if (rc) rc.textContent = code;
    const rb = $('room-badge');
    if (rb) rb.textContent = 'ROOM ' + code;
    const n1 = $('name-p1'), n2 = $('name-p2');
    if (n1) n1.textContent = 'YOU (HOST)';
    if (n2) n2.textContent = 'RIVAL';
    show('lobby');

    let startedSent = false;
    const doStart = () => {
      if (startedSent) return; // 中继/直连交接时只发一次开局
      startedSent = true;
      const pi = net.peerInfo || {};
      startGame(selection.char, selection.skin, pi.guestChar ?? 0, pi.guestSkin ?? 0);
      net.send(startMessage(net));
    };
    net.onOpen = doStart;
    net.onRelay = () => {
      const ls = $('lobby-status');
      if (ls) ls.textContent = '直连失败，已切换中继模式（延迟较高）';
      doStart();
    };
    net.onRelayError = (t: string) => toast(t);
    net.onMessage = (msg: any) => {
      if (msg.t === 'input') {
        state.remoteInput = {
          left: !!msg.left, right: !!msg.right, jump: !!msg.jump, shoot: !!msg.shoot,
          ability: !!msg.ability,
          q: !!msg.q,
          dodge: !!msg.dodge,
          mx: Number(msg.mx), my: Number(msg.my),
          mobile: !!msg.mobile,
        };
      }
      else if (msg.t === 'rematch') { resetForRematch(); net.send(startMessage(net)); }
    };
    net.onClose = () => {
      if (state.mode === 'host') { toast('对手已断开'); cleanupToMenu(); }
    };
    net.onPeerJoin = () => {
      const ls = $('lobby-status');
      if (ls) ls.textContent = '对手已加入，正在建立连接…';
    };
    await net.hostWaitForGuest(() => {
      const ls = $('lobby-status');
      if (ls) ls.textContent = '对手已加入，正在建立连接…';
    });
  } catch (e: any) {
    toast('进入房间失败：' + e.message);
  }
}

/** 房客加入房间。POST /api/room/join 已由菜单页完成，code/token 经 URL 查询参数传入。 */
async function guestJoin(code: string, token: string) {
  try {
    if (!code || !token) throw new Error('缺少房间参数');
    const net = new Net();
    net.adopt(code, token, 'guest');
    const st = await net.roomState(); // 校验房间存在并拿到对端（房主）token
    net.peer = st.host;
    net.peerInfo = st;
    state.net = net;
    state.mode = 'guest';
    state.localIndex = 1;
    state.finished = false;
    state.snaps = [];
    state.fxAccum = [];
    state.match = createMatch(0);

    const n1 = $('name-p1'), n2 = $('name-p2'), rb = $('room-badge'), hw = $('hud-wait'), hwt = $('hud-wait-text');
    if (n1) n1.textContent = 'RIVAL';
    if (n2) n2.textContent = 'YOU (GUEST)';
    if (rb) rb.textContent = 'ROOM ' + code;
    show('hud');
    if (hwt) hwt.textContent = '正在建立连接…';
    if (hw) hw.style.display = 'flex';

    net.onMessage = (msg: any) => {
      if (msg.t === 'start') {
        if (hw) hw.style.display = 'none';
        startGame(
          msg.hostChar ?? 0, msg.hostSkin ?? 0,
          msg.guestChar ?? selection.char, msg.guestSkin ?? selection.skin,
        );
      } else if (msg.t === 'snap') {
        const now = performance.now();
        const prev = state.snaps[state.snaps.length - 1];
        if (prev) {
          const d = now - prev.at;
          if (d > 0 && d < 120) state.snapIv = state.snapIv ? state.snapIv * 0.8 + d * 0.2 : d;
        }
        state.snaps.push({ s: msg, at: now });
        if (state.snaps.length > 60) state.snaps.shift();
        if (now - (state._hudSnapAt || 0) > 100) { state._hudSnapAt = now; updateHudFromSnap(msg); }
      } else if (msg.t === 'fx') {
        if (msg.list && msg.list.length) state.renderer!.addFx(msg.list);
      } else if (msg.t === 'end') {
        state.finished = true;
        state.match.scores = msg.scores;
        state.match.phase = 'matchEnd';
        showResult(msg.winner === state.localIndex);
      }
    };
    net.onOpen = () => {
      toast('已连接，等待开始…');
      net.startPing();
    };
    net.onRelay = () => {
      const hwt = $('hud-wait-text');
      if (hwt) hwt.textContent = '直连失败，已切换中继模式（延迟较高）';
      toast('直连失败，已切换中继模式（延迟较高）');
    };
    net.onRelayError = (t: string) => toast(t);
    net.onClose = () => {
      toast('连接已断开');
      cleanupToMenu();
    };
    await net.guestConnect();
    net.startPing(); // 中继模式下也要保活延迟测量
  } catch (e: any) {
    toast('加入失败：' + e.message);
  }
}

function resetForRematch() {
  state.match = createMatch(Date.now() & 0xffff, state.weapons);
  state.finished = false;
  state.snaps = [];
  state.fxAccum = [];
  state.acc = 0;
  show('hud');
  startLoop();
}

function cleanupToMenu() {
  teardownSession();
  show('menu');
}

/** 会话拆除：断网、停循环、清状态。页面卸载（dispose）与返回菜单共用。 */
function teardownSession() {
  const back = $('btn-dummy-back');
  if (back) back.style.display = 'none';
  cancelAnimationFrame(state.raf);
  state.net?.leave();
  state.net?.destroy();
  state.net = null;
  state.match = null;
  state.mode = null;
  state.snaps = [];
  const hw = $('hud-wait');
  if (hw) hw.style.display = 'none';
  state.sprites.forEach((s) => { if (s) { s.roll = 0; s.flash = 0; } });
  state.renderer?.clearIdle();
  const cc = $('cam-ctrl');
  if (cc) cc.style.display = 'none';
}

/* ---------------- boot ---------------- */
let booted = false;

/** 预加载的子弹/特效等贴图：attachRenderer 时注入渲染器（模块级缓存，路由切换不重复加载） */
const assets: Record<string, HTMLImageElement | undefined> = {};

function bootOnce() {
  if (booted) return;
  booted = true;
  input.init();
  updateStageScale();
  window.addEventListener('resize', updateStageScale);
  loadAllCharacters().then(() =>
    Promise.all([
      loadImage('/assets/ref/doombullet.png'), loadImage('/assets/ref/doombullet_big.png'),
      loadImage('/assets/ref/cherrybullet.png'), loadImage('/assets/ref/peabullet.png'),
      loadImage('/assets/ref/sprucebullet.png'), loadImage('/assets/ref/starbullet.png'),
      loadImage('/assets/ref/starmeteor.png'), loadImage('/assets/ref/dummy.png'),
      loadImage('/assets/ref/icegodmelon-bullet.png'), loadImage('/assets/ref/nebula.png'),
      loadImage('/assets/ref/cattail-bullet.png'), loadImage('/assets/ref/cactusb.png'),
      loadImage('/assets/ref/olive-bullet.png'), loadImage('/assets/ref/olive-big.png'),
      loadImage('/assets/ref/cattail-fly.png'), loadImage('/assets/fx/doom_blast.png'),
      loadImage('/assets/ref/crosshair.png'), loadImage('/assets/ref/accurate_heart.png'),
      loadImage('/assets/ref/sunbullet.png'), loadImage('/assets/ref/sunmeteor.png'),
      loadImage('/assets/ref/squashhop.png'), loadImage('/assets/ref/nukeb.png'),
      loadImage('/assets/fx/nukeblast.png'),
    ]).then(([doom, doomBig, cherry, pea, spruce, star, meteor, dummy, iceBullet, nebula, catBullet, cactusb, olive, oliveBig, drone, doomBlast, lock, heart, sunBullet, sunMeteor, squashhop, nukeb, nukeblast]) => {
      Object.assign(assets, { doom, doomBig, cherry, pea, spruce, star, meteor, dummy, iceBullet, nebula, catBullet, cactusb, olive, oliveBig, drone, doomBlast, lock, heart, sunBullet, sunMeteor, squashhop, nukeb, nukeblast });
      if (state.renderer) applyAssets(state.renderer);
      reapplyRoster();
    }).catch((e) => console.error('[boot] 资源加载失败', e)),
  ).catch((e) => console.error('[boot] 角色加载失败', e));
  window.__game = state;
  window.__currentView = currentView;
  window.__input = input;
  window.addEventListener('pagehide', () => { state.net?.leave(); });
  window.addEventListener('contextmenu', (e) => e.preventDefault());
}

/** 把缓存贴图注入渲染器（缺的资源跳过，等加载完成后由 bootOnce 回调补齐） */
function applyAssets(r: Renderer) {
  if (assets.doom) r.setBulletImage(assets.doom, 1);
  if (assets.doomBig) r.setBulletImage(assets.doomBig, 2);
  if (assets.cherry) {
    r.setBulletImage(assets.cherry, 3);
    r.setBulletImage(assets.cherry, 5); // 强化E巨型樱桃（200%绘制）
  }
  if (assets.pea) r.setBulletImage(assets.pea, 4);
  if (assets.spruce) r.setBulletImage(assets.spruce, 6);
  if (assets.star) r.setBulletImage(assets.star, 7);
  if (assets.meteor) r.setBulletImage(assets.meteor, 8);
  if (assets.dummy) r.dummyImg = assets.dummy;
  if (assets.catBullet) r.setBulletImage(assets.catBullet, 9);
  if (assets.cactusb) r.setBulletImage(assets.cactusb, 10);
  if (assets.olive) r.setBulletImage(assets.olive, 11);
  if (assets.oliveBig) r.setBulletImage(assets.oliveBig, 12);
  if (assets.sunBullet) r.setBulletImage(assets.sunBullet, 13);
  if (assets.iceBullet) r.setBulletImage(assets.iceBullet, 15); // 究极冰神西瓜冰瓜弹
  if (assets.squashhop) { r.setBulletImage(assets.squashhop, 16); r.setBulletImage(assets.squashhop, 17); } // 究极聚爆窝瓜：小窝瓜(16)/烟雾弹(17)
  if (assets.nukeb) r.setBulletImage(assets.nukeb, 18); // 核能爆破子弹（核爆樱桃爆炸环形弹）
  if (assets.nukeblast) r.setNukeImage(assets.nukeblast); // 核爆樱桃爆炸蘑菇云贴图
  if (assets.nebula) r.nebulaImg = assets.nebula; // 究极冰神西瓜Q极寒星云（青蓝云贴图）
  if (assets.sunMeteor) r.setBulletImage(assets.sunMeteor, 14);
  if (assets.drone) r.droneImg = assets.drone;
  if (assets.doomBlast) r.setDoomBlastImage(assets.doomBlast);
  if (assets.lock) r.lockImg = assets.lock;
  if (assets.heart) r.heartImg = assets.heart;
}

/** 每次页面挂载：为当前 canvas 重建渲染器并注入资源、绑定触控（元素随挂载重建） */
function attachRenderer(canvas: HTMLCanvasElement) {
  cancelAnimationFrame(state.raf);
  const r = new Renderer(canvas);
  state.renderer = r;
  applyAssets(r);
  reapplyRoster();
  setupTouch();
}

export function initGame(canvas: HTMLCanvasElement, shellCb: GameShell): GameApi {
  shell = shellCb;
  // 浏览器阶段恢复本地偏好（SSR 不访问 localStorage）
  controls.mode = readControlsMode();
  const sel = readSelection();
  selection.char = sel.char;
  selection.skin = sel.skin;
  bootOnce();
  attachRenderer(canvas);
  return {
    selection,
    setSelection(char: number, skin: number) {
      selection.char = char;
      selection.skin = skin;
      writeSelection(char, skin);
      applyRoster(char, skin, char === 0 ? 1 : 0, 0);
      shell.onSelectionChanged?.();
    },
    controlsMode: () => controls.mode,
    setControls(mode: ControlsMode) {
      controls.mode = mode;
      writeControlsMode(mode);
    },
    startPractice(cpuChar: number, cpuDiff: string) { startPractice(cpuChar, cpuDiff); },
    startDummy() { startDummy(); },
    startCricket(cfg: CricketCfg) { state.cricketCfg = cfg; startCricket(); },
    startMelee(cfg: MeleeCfg) { state.meleeCfg = cfg; startMelee(); },
    startBr(cfg: BrCfg) { state.brCfg = cfg; startBr(); },
    hostRoom,
    guestJoin,
    cleanupToMenu,
    dispose() { teardownSession(); },
    rematch() {
      if (state.mode === 'host') { resetForRematch(); state.net.send(startMessage(state.net)); }
      else if (state.mode === 'guest') { state.net.send({ t: 'rematch' }); toast('等待房主开始…'); }
      else if (state.mode === 'practice') { resetForRematch(); }
      else if (state.mode === 'dummy') { startDummy(); }
      else if (state.mode === 'cricket' && state.cricketCfg) { startCricket(); }
    },
    setCricketCam(v: number | 'free') {
      if (state.renderer) state.renderer.cricketCam = v;
    },
    leaveRoom() { state.net?.leave(); },
  };
}
