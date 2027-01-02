/** Canvas renderer: arena, sprites, bullets, particles. */
import { ARENA, PLATFORMS } from './sim.ts';
import { constants } from '../lib/constants.ts';
const U = constants.ui;
const G = constants.game;
import { CharacterSprite } from './sprite.ts';

// 玩家视野固定为原地图尺寸（世界单位），相机在 4 倍地图内取景
const MAX_HP_R = constants.game.maxHp; // 大混战头顶血条用最大血量
const VIEW_W = U.viewW;
const VIEW_H = U.viewH;

export interface ViewPlayer {
  x: number; y: number; vx: number; vy: number; hp: number; f: number;
  og: boolean | number; inv: number; k: number; d: boolean | number; st?: any; dm: number; drn: number;
  e: number; lk: number; la: number; qk: number; qa: number; qc: number; qd: number;
  ds: number; fz: number; fzn: number; en: number; mg: number; fzc: number; mr: number;
  dummy?: boolean;
  sun?: number; qst?: number; // 阳光/太阳神Q特殊状态剩余秒数
  sm?: number; // 体力（大混战头顶体力条）
  hm?: number; // 血量上限（大逃杀猎物1.5N倍血量）
  lt?: number; qt?: number; // 锁定准心目标索引（大混战多目标）
}

export interface View {
  phase: string; round: number; scores: number[]; cd: number;
  players: ViewPlayer[];
  bullets: Array<[number, number, number, number, number, number, number?]>;
  drones: Array<{ x: number; y: number; ow: number; f: number }>;
  auras?: Array<{ x: number; y: number; r: number; ow: number }>; // 圣光降临光圈
  neb?: Array<{ x: number; y: number; vx: number; vy: number; life: number; ow: number }>; // 极寒星云
  rad?: Array<{ x: number; y: number; t: number; dur: number; r: number }>; // 【辐射】场
}

export class Renderer {
  [key: string]: any;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  dpr: number;
  particles: any[] = [];
  bulletImages: Record<number, HTMLImageElement> = {};
  cricketCam: number | string = 0;
  lockImg: HTMLImageElement | null = null;
  heartImg: HTMLImageElement | null = null;
  dummyImg: HTMLImageElement | null = null;
  droneImg: HTMLImageElement | null = null;
  doomBlastImg: HTMLImageElement | null = null;
  nebulaImg: HTMLImageElement | null = null;
  cricket = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.particles = [];
    this.bulletImages = {};
    this.cricketCam = 0;   // 斗蛐蛐镜头：0=跟随CPU1 1=跟随CPU2 'free'=自由移动
    this.maskBands = '';   // letterbox遮罩方向缓存
    this.lockImg = null;   // 狙击锁定准心贴图
    this.heartImg = null;  // Q大招准心贴图（accurate_heart）
    this.doomBlastImg = null; // [毁灭菇爆炸]特效图（紫云高350px）
    this.nebulaImg = null;    // 极寒星云贴图（究极冰神西瓜Q，青蓝云）
    this.bigFx = [];       // 大型持续特效（毁灭菇爆炸：爆炸云+淡紫覆盖圈）
    this.lockSpin = 0;     // 准心持续旋转角
    this.spruceSpin = 0;   // 杉叶子弹自转角（转速为狙击准心的5倍：13 rad/s）
    this.meteorSpin = 0;   // 杨桃流星落地前旋转角
    this.shake = 0;
    this.camX = 0;      // 相机左上角（世界坐标）
    this.camY = 0;
    this.camInit = false;
    this.visionMul = 1;    // 目标视野倍率（狙击豌豆1.3：取景窗口放大30%），由引擎按本机角色每帧设置
    this.visionZoom = 1;   // 当前视野倍率（向 visionMul 平滑过渡，避免开局突变）
    this.vw = VIEW_W;      // 当前帧实际取景尺寸（世界单位，= VIEW_* × visionZoom）
    this.vh = VIEW_H;
    this.flashFx = [];
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** 待机画面：清成启动时的空黑底，用于退出对局后不留残影 */
  clearIdle() {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.fillStyle = '#0d0f12';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.particles.length = 0;
    this.flashFx = [];
    this.shake = 0;
    this.camX = 0;
    this.camY = 0;
    this.camInit = false;
  }

  drawViewMask(ctx: CanvasRenderingContext2D) {
    // 视野外遮罩：等比缩放时视野外的地图内容不可见（修复压扁窗口看到整张地图）
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#07090c';
    if (this.offX > 0.5) {
      ctx.fillRect(0, 0, this.offX + 1, this.canvas.height);
      ctx.fillRect(this.canvas.width - this.offX - 1, 0, this.offX + 2, this.canvas.height);
    }
    if (this.offY > 0.5) {
      ctx.fillRect(0, 0, this.canvas.width, this.offY + 1);
      ctx.fillRect(0, this.canvas.height - this.offY - 1, this.canvas.width, this.offY + 2);
    }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.scale = Math.min((w * this.dpr) / VIEW_W, (h * this.dpr) / VIEW_H);
    this.offX = (this.canvas.width - VIEW_W * this.scale) / 2;
    this.offY = (this.canvas.height - VIEW_H * this.scale) / 2;
  }

  setBulletImage(img: HTMLImageElement, bt = 1) {
    this.bulletImages[bt] = img;
  }

  nukeImg: HTMLImageElement | null = null;

  setNukeImage(img: HTMLImageElement) {
    this.nukeImg = img;
  }

  setNebulaImage(img: HTMLImageElement) {
    this.nebulaImg = img;
  }

  setDoomBlastImage(img: HTMLImageElement) {
    this.doomBlastImg = img;
  }

  addFx(list: Array<[string, number, number, number?, any?]>) {
    for (const [type, x, y, dir, fx] of list) {
      if (type === 'muzzle') this.burst(x, y, dir, 7, ['#ffd27a', '#ff7a3c', '#ff3b3b'], 260, 0.28);
      else if (type === 'dash') { this.burst(x, y - 34.75, dir, 12, ['#ffd27a', '#ff9a3c', '#ffe9b8'], 320, 0.34); this.shake = Math.max(this.shake, 3); } // 闪避瞬移：橙金残影
      else if (type === 'hit') this.burst(x, y, dir, 12, ['#ff5566', '#d3273b', '#ffd0d0'], 340, 0.4);
      else if (type === 'jump') this.burst(x, y, 0, 6, ['#9aa3ad', '#6b737d'], 120, 0.35, true);
      else if (type === 'land') { this.burst(x, y, 0, 8, ['#9aa3ad', '#6b737d'], 150, 0.4, true); this.shake = Math.max(this.shake, 4); }
      else if (type === 'ko') { this.burst(x, y, dir, 26, ['#ff5566', '#ffd27a', '#7a1f2b'], 520, 0.8); this.shake = 12; }
      else if (type === 'lockhit') { this.burst(x, y, 0, 18, ['#ff5566', '#ffd27a', '#ffffff'], 420, 0.5); this.shake = 10; }
      else if (type === 'lockbig') { this.burst(x, y, 0, 30, ['#ff2233', '#ffd27a', '#ffffff', '#ff5566'], 560, 0.7); this.shake = 14; }
      else if (type === 'heal') this.burst(x, y, 0, 16, ['#7ef29a', '#b8ffd0', '#5ad0a0', '#e8fff2'], 240, 0.55, true); // 寒霜回涌：冰绿粒子上升
      else if (type === 'magtick') this.burst(x, y, 0, 6, ['#7ab8ff', '#cfe8ff', '#a8ccff'], 160, 0.3); // 磁场tick：蓝白小电花
      else if (type === 'starmeteor') { // [杨桃流星]：落地冲击环+红白星屑爆发
        this.bigFx.push({ x, y, life: 0.8, max: 0.8, ring: true, r: 375, color: '207,235,255' });
        this.burst(x, y - 100, 0, 30, ['#ff8a9a', '#ffffff', '#7ab8ff', '#ffd0d8'], 520, 0.7);
        this.shake = Math.max(this.shake, 14);
      }
      else if (type === 'sunblast') { // [太阳神流星]：落地淡金色冲击环+金色星屑爆发（无散射，与杨桃流星不同）
        this.bigFx.push({ x, y, life: 0.8, max: 0.8, ring: true, r: 200, color: '255,213,120' });
        this.burst(x, y - 100, 0, 30, ['#ffd76a', '#ffffff', '#ffb14a', '#fff2c8'], 520, 0.7);
        this.shake = Math.max(this.shake, 14);
      }
      else if (type === 'iceblast') { // [冰爆]：淡青色冲击环+冰晶星屑（究极冰神西瓜弹消失）
        this.bigFx.push({ x, y, life: 0.55, max: 0.55, ring: true, r: 75, color: '143,232,255' });
        this.burst(x, y, 0, 14, ['#8fe8ff', '#c9f2ff', '#ffffff'], 180, 0.5);
      }
      else if (type === 'stpart') { // 【超时空值】粒子：淡白色半透明小粒，自角色身上向外缓慢飘散
        const a = Math.random() * Math.PI * 2;
        this.particles.push({ x: x + (Math.random() - 0.5) * 30, y: y + (Math.random() - 0.5) * 36, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40 - 20, life: 0.6, max: 0.6, r: 2.6, c: 'rgba(255,255,255,0.5)' });
      }
      else if (type === 'pressurefx') { // 【高压聚爆】粒子：红橙电光小粒自角色身上向外爆散
        const a = Math.random() * Math.PI * 2;
        this.particles.push({ x: x + (Math.random() - 0.5) * 34, y: y + (Math.random() - 0.5) * 40, vx: Math.cos(a) * 70, vy: Math.sin(a) * 70, life: 0.4, max: 0.4, r: 3, c: 'rgba(255,120,50,0.85)' });
      }
      else if (type === 'smokefx') { // 【烟雾弥漫】粒子：深灰烟粒自角色身上缓慢上飘
        this.particles.push({ x: x + (Math.random() - 0.5) * 40, y: y + (Math.random() - 0.5) * 30, vx: (Math.random() - 0.5) * 30, vy: -30 - Math.random() * 40, life: 0.7, max: 0.7, r: 4.5, c: 'rgba(70,62,56,0.55)' });
      }
      else if (type === 'jump2') { // 二段跳：白色脚环碎屑
        this.burst(x, y, 0, 10, ['#ffffff', '#e8e8e8'], 160, 0.35, true);
      }
      else if (type === 'stburst') { // 【超时空值】爆发：白色冲击环+白屑爆发（≥40触发）
        this.bigFx.push({ x, y, life: 0.6, max: 0.6, ring: true, r: 220, color: '255,255,255' });
        this.burst(x, y, 0, 22, ['#ffffff', '#e8f0ff', '#c8d8ff'], 420, 0.6);
        this.shake = Math.max(this.shake, 10);
      }
      else if (type === 'trapblast') { // 【聚爆猛砸/荒芜俯冲/聚爆狂澜/黑暗降临】等腰梯形范围闪光（黑红窝瓜爆裂）
        const bw = (fx as any).bw || 500, tw = (fx as any).tw || 75, th = (fx as any).th || 150;
        this.bigFx.push({ x, y, life: 0.45, max: 0.45, trap: { bw, tw, th }, color: '255,120,60' });
        this.burst(x, y - 20, 0, 24, ['#ff7043', '#ffb74d', '#3a2418', '#ff5722'], 460, 0.55);
        this.burst(x - bw / 2 + 30, y - 10, 0, 8, ['#ffc107', '#4a2c10'], 260, 0.4);
        this.burst(x + bw / 2 - 30, y - 10, 0, 8, ['#ffc107', '#4a2c10'], 260, 0.4);
      }
      else if (type === 'teleport') { // 瞬移：起落两点竖直光柱+橙色碎屑
        const x2 = (fx as any).x2 != null ? (fx as any).x2 : x, y2 = (fx as any).y2 != null ? (fx as any).y2 : y;
        this.bigFx.push({ x: x2, y: y2, life: 0.3, max: 0.3, ring: true, r: 60, color: '255,140,70' });
        const steps = 8;
        for (let k = 0; k <= steps; k++) {
          const ty = y + (y2 - y) * (k / steps);
          const tx = x + (x2 - x) * (k / steps);
          this.particles.push({ x: tx, y: ty, vx: (Math.random() - 0.5) * 120, vy: (Math.random() - 0.5) * 120, life: 0.3, max: 0.3, r: 3, c: 'rgba(255,150,80,0.8)' });
        }
      }
      else if (type === 'hopblast') { // 小窝瓜落地爆炸：橙色冲击环+黑红碎屑（半径100）
        const r = (fx as any).r || 100;
        this.bigFx.push({ x, y, life: 0.4, max: 0.4, ring: true, r, color: '255,120,50' });
        this.burst(x, y, 0, 10, ['#ff9800', '#3a2418', '#ff5722'], 240, 0.4);
      }
      else if (type === 'nukeblast') { // 【核爆樱桃爆炸】：红黑蘑菇云贴图（红黑部分等比缩放到高500px）+冲击环
        this.bigFx.push({ x, y, life: 1.1, max: 1.1, nuke: true });
        this.bigFx.push({ x, y, life: 0.7, max: 0.7, ring: true, r: 600, color: '255,80,50' });
        this.burst(x, y - 40, 0, 30, ['#ff5722', '#8a1a0a', '#ffc107', '#3a1010'], 520, 0.7);
        this.shake = Math.max(this.shake, 16);
      }
      else if (type === 'nukebBlast') { // 核能爆破子弹爆炸：黑黄冲击环+碎屑（半径300）
        const r = (fx as any).r || 300;
        this.bigFx.push({ x, y, life: 0.45, max: 0.45, ring: true, r, color: '255,193,7' });
        this.burst(x, y, 0, 14, ['#ffc107', '#2a2a20', '#ff9800'], 320, 0.45);
      }
      else if (type === 'smokeblast') { // 烟雾弹爆炸：深灰烟团+黑黄碎屑（半径300）
        const r = (fx as any).r || 300;
        this.bigFx.push({ x, y, life: 0.55, max: 0.55, ring: true, r, color: '120,110,100' });
        this.burst(x, y, 0, 26, ['#4a4038', '#6a6058', '#ffc107', '#3a3430'], 420, 0.6);
        this.shake = Math.max(this.shake, 9);
      }
      else if (type === 'doomblast') { // [毁灭菇爆炸]：爆炸云图（紫云高350px）+ 半透明淡紫覆盖圈（半径400）
        this.bigFx.push({ x, y, life: 0.95, max: 0.95 });
        this.burst(x, y - 120, 0, 26, ['#b48ae0', '#8a5cc8', '#e6d4ff', '#6a3fa0'], 480, 0.7);
        this.shake = Math.max(this.shake, 13);
      }
    }
  }

  burst(x: number, y: number, dir: number | undefined, n: number, colors: string[], speed: number, life: number, upward = false) {
    for (let i = 0; i < n; i++) {
      const a = upward ? Math.PI + (Math.random() - 0.5) * 1.6 : (Math.random() - 0.5) * 1.4;
      const sp = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp + (dir || 0) * 60,
        vy: Math.sin(a) * sp - (upward ? 0 : 40),
        life: life * (0.6 + Math.random() * 0.7),
        max: life,
        r: 2 + Math.random() * 4,
        c: colors[(Math.random() * colors.length) | 0],
      });
    }
  }

  update(dt: number) {
    this.shake = Math.max(0, this.shake - dt * 30);
    this.lockSpin += dt * 2.6;       // 准心旋转（追踪子弹转速为它的5倍）
    this.spruceSpin += dt * 13;      // 杉叶子弹自转：13 rad/s = 狙击准心(2.6)的5倍
    this.meteorSpin += dt * 6;       // 流星落地前旋转
    for (let i = this.bigFx.length - 1; i >= 0; i--) {
      this.bigFx[i].life -= dt;
      if (this.bigFx[i].life <= 0) this.bigFx.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.vy += 900 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  draw(state: View, sprites: Array<CharacterSprite | null>, localIndex: number, dt = 1 / 60) {
    const ctx = this.ctx;
    // 视野倍率：狙击豌豆（ai.visionMul=1.3）取景窗口放大30%，scale 相应缩小（同屏显示更多世界）；
    // 平滑过渡避免选角/回合重置时的画面突变。scale/offX/offY 每帧更新——鼠标→世界坐标换算（engine）自动跟随
    // 自由观战（斗蛐蛐自由移动/大混战）：鼠标滚轮缩放视野（freeZoom 0.4~3，上滚放大视野）
    const zoomTarget = (this.visionMul || 1) * (this.cricket && this.cricketCam === 'free' ? (this.freeZoom || 1) : 1);
    this.visionZoom += (zoomTarget - this.visionZoom) * Math.min(1, dt * U.visionZoomLerp);
    const vw = (this.vw = VIEW_W * this.visionZoom);
    const vh = (this.vh = Math.min(ARENA.h, VIEW_H * this.visionZoom)); // 大地图高度有限：视野不超世界高
    this.scale = Math.min(this.canvas.width / vw, this.canvas.height / vh);
    this.offX = (this.canvas.width - vw * this.scale) / 2;
    this.offY = (this.canvas.height - vh * this.scale) / 2;
    const { scale, offX, offY } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#07090c';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // 相机：平滑跟随本机植物；斗蛐蛐观战可跟随CPU1/CPU2或自由移动（WASD，主循环推动camX/camY），夹紧在地图边界内；视野大小随角色倍率变化
    let me = state.players[localIndex];
    if (this.cricket) {
      me = this.cricketCam === 'free' ? null : (state.players[this.cricketCam] || state.players[0]);
    }
    if (me) {
      const tx = Math.max(0, Math.min(ARENA.w - vw, me.x - vw / 2));
      const ty = Math.max(0, Math.min(ARENA.h - vh, me.y - vh / 2));
      if (!this.camInit) { this.camX = tx; this.camY = ty; this.camInit = true; }
      this.camX += (tx - this.camX) * Math.min(1, dt * U.camFollowX);
      this.camY += (ty - this.camY) * Math.min(1, dt * U.camFollowY);
    } else if (this.cricket && this.cricketCam === 'free') {
      this.camX = Math.max(0, Math.min(ARENA.w - vw, this.camX));
      this.camY = Math.max(0, Math.min(ARENA.h - vh, this.camY));
    }

    ctx.setTransform(scale, 0, 0, scale, offX, offY);
    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;
    ctx.translate(sx - this.camX, sy - this.camY);

    this.drawBackground(ctx);
    this.drawPlatforms(ctx);

    // 圣光降临光圈（究极太阳神Q）：半透明淡金色扩散环，碰敌人不消失，扩至最大半径后消散
    // 【辐射】场（究极聚爆窝瓜Q核爆）：红黑半透明圆场，随存在时间越来越透明（alpha=t/dur）
    for (const r of state.rad || []) {
      const a = Math.max(0, Math.min(1, r.t / (r.dur || 8)));
      const g = ctx.createRadialGradient(r.x, r.y, r.r * 0.1, r.x, r.y, r.r);
      g.addColorStop(0, `rgba(120,10,10,${0.42 * a})`);
      g.addColorStop(0.7, `rgba(80,8,8,${0.30 * a})`);
      g.addColorStop(1, `rgba(30,4,4,0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.fill();
      // 边缘细描边（红黑）
      ctx.globalAlpha = 0.5 * a;
      ctx.strokeStyle = 'rgba(160,30,20,1)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const n of state.neb || []) {
      // 极寒星云（究极冰神西瓜Q）：青蓝云贴图，横向长300px，边缘呼吸脉动
      const nx = n.x, ny = n.y, life = n.life;
      if (this.nebulaImg) {
        const w2 = 300;
        const h2 = w2 * (this.nebulaImg.height / this.nebulaImg.width);
        ctx.save();
        ctx.globalAlpha = Math.min(1, 0.92 * Math.min(1, life / 0.5)) * (0.94 + Math.sin(this.lockSpin * 2) * 0.06);
        ctx.drawImage(this.nebulaImg, nx - w2 / 2, ny - h2 / 2, w2, h2);
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = '#4dd8e8';
        ctx.beginPath();
        ctx.ellipse(nx, ny, 150, 38, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    for (const a of state.auras || []) {
      if (a.r <= 2) continue;
      const pulse = 0.42 + 0.12 * Math.sin(performance.now() / 110 + a.x);
      ctx.strokeStyle = `rgba(255,213,120,${pulse.toFixed(3)})`;
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,238,190,${(pulse * 0.55).toFixed(3)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(a.x, a.y, Math.max(1, a.r - 12), 0, Math.PI * 2);
      ctx.stroke();
    }

    // players
    const order = state.players.map((p, i) => ({ p, i })).sort((a, b) => a.p.y - b.p.y);
    for (const { p, i } of order) {
      const spr = sprites[i];
      if (!spr) {
        if (p.dummy || p.dm === 1) this.drawDummy(ctx, p); // 木桩模式：僵尸火红莲立绘
        continue;
      }
      if ((p.drn || 0) > 0) { // 猫尾草Q特殊状态：淡青光环
        const pulse = 0.16 + 0.07 * Math.sin(performance.now() / 90);
        ctx.fillStyle = `rgba(140,230,225,${pulse.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 34.75, 46, 0, Math.PI * 2);
        ctx.fill();
      }
      if ((p.ds || 0) > 0) { // 毁灭菇特殊状态：淡紫光环
        const pulse = 0.16 + 0.07 * Math.sin(performance.now() / 90); // 呼吸明暗
        ctx.fillStyle = `rgba(190,140,230,${pulse.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 34.75, 62, 0, Math.PI * 2);
        ctx.fill();
      }
      if ((p.mg || 0) > 0) { // 杨桃磁场：半透明蓝白圆（半径取mr，随自身移动，呼吸明暗）
        const mr = p.mr || 400;
        const pulse = 0.10 + 0.05 * Math.sin(performance.now() / 130);
        const fg = ctx.createRadialGradient(p.x, p.y - 34.75, mr * 0.2, p.x, p.y - 34.75, mr);
        fg.addColorStop(0, `rgba(150,205,255,${(pulse * 0.6).toFixed(3)})`);
        fg.addColorStop(0.7, `rgba(120,180,255,${pulse.toFixed(3)})`);
        fg.addColorStop(1, `rgba(190,225,255,${(pulse * 0.85).toFixed(3)})`);
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 34.75, mr, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(225,240,255,0.65)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 34.75, mr, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (this.melee && p.d) continue; // 大混战：死亡CPU不绘制（避免贴图残留）
      spr.update(
        {
          vx: p.vx, vy: p.vy,
          onGround: p.og === 1 || p.og === true,
          hurt: p.inv > 0,
        },
        dt,
      );
      if (p.inv > 0 && !spr._flashed) { spr.hit(); spr._flashed = true; }
      if (p.inv <= 0) spr._flashed = false;
      spr.draw(ctx, p.x, p.y, p.f || 1);
      // 大混战头顶血量条/体力条：宽200px（HUD条等比缩小），显示在植物上方；死亡不显示
      if (this.melee && !p.d) {
        const bw = 200, bh = 11, sh = 5, bx = p.x - bw / 2, by = p.y - 112;
        // 血量条
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        roundRect(ctx, bx - 1, by - 1, bw + 2, bh + 2, 5);
        ctx.fill();
        const hpPct = Math.max(0, Math.min(1, (p.hp || 0) / (p.hm || MAX_HP_R)));
        if (hpPct > 0) {
          const hg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
          hg.addColorStop(0, '#ff5566'); hg.addColorStop(1, '#d3273b');
          ctx.fillStyle = hg;
          roundRect(ctx, bx, by, Math.max(4, bw * hpPct), bh, 4);
          ctx.fill();
        }
        // 体力条
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        roundRect(ctx, bx - 1, by + bh + 2, bw + 2, sh + 2, 3);
        ctx.fill();
        const stPct = Math.max(0, Math.min(1, (p.sm || 0) / 100));
        if (stPct > 0) {
          const sg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
          sg.addColorStop(0, '#ffd27a'); sg.addColorStop(1, '#ff9a3c');
          ctx.fillStyle = sg;
          roundRect(ctx, bx, by + bh + 2, Math.max(3, bw * stPct), sh, 3);
          ctx.fill();
        }
      }
      // 冻结值视觉（究极杉叶）：完全冰冻=冰蓝覆盖+冰晶；仅减速=环形冰霜指示
      if ((p.fzn || 0) > 0) {
        ctx.save();
        ctx.fillStyle = 'rgba(130,195,255,0.38)';
        roundRect(ctx, p.x - 26, p.y - 66, 52, 68, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(224,242,255,0.92)';
        ctx.lineWidth = 2;
        roundRect(ctx, p.x - 26, p.y - 66, 52, 68, 10);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(240,250,255,0.85)';
        ctx.lineWidth = 1.6;
        for (let k = -1; k <= 1; k++) { // 冰晶斜线
          ctx.beginPath();
          ctx.moveTo(p.x + k * 14 - 5, p.y - 58);
          ctx.lineTo(p.x + k * 14 + 5, p.y - 14);
          ctx.stroke();
        }
        ctx.restore();
      } else if ((p.fz || 0) > 0) {
        ctx.strokeStyle = 'rgba(130,195,255,0.6)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 34.75, 43, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 狙击锁定准心：画在目标植物身上，持续旋转；追踪1秒后放大再缩小消失
    // （lockSpin/spruceSpin 自增统一在 update() 中，主循环每帧调用）
    for (const c of state.players) {
      if (!c || c.d) continue; // 死亡玩家不画准心（防残留）
      const lk = c.lk || 0, la = c.la || 0;
      const qk = c.qk || 0, qa = c.qa || 0;
      if (lk <= 0 && la <= 0 && qk <= 0 && qa <= 0) continue;
      // E准心目标=lt、Q大招准心目标=qt（各自独立的锁定目标；大混战多目标；双人等价唯一对手）
      if (lk > 0 || la > 0) {
        const ti = c.lt != null && c.lt >= 0 ? c.lt : -1;
        const t2 = ti >= 0 ? state.players[ti] : null;
        if (t2 && !t2.d) this.drawLock(ctx, t2.x, t2.y - 34.75, lk, la, false);
      }
      if (qk > 0 || qa > 0) {
        const qi = c.qt != null && c.qt >= 0 ? c.qt : -1;
        const t3 = qi >= 0 ? state.players[qi] : null;
        if (t3 && !t3.d) this.drawHeartLock(ctx, t3.x, t3.y - 34.75, qk, qa);
      }
    }

    // bullets
    for (const [x, y, vx, vy, owner, bt, sz] of state.bullets || []) {
      this.drawBullet(ctx, x, y, vx, vy, bt, sz);
    }

    // particles
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + a * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // [毁灭菇爆炸]：半透明淡紫覆盖圈（半径400）+ 爆炸云图（紫云高350px，云底落在爆点上）
    // [杨桃流星]：蓝白冲击环（半径375，扩散淡出）
    for (const f of this.bigFx) {
      const a = Math.max(0, f.life / f.max);
      if ((f as any).trap) { // 【聚爆窝瓜】等腰梯形闪光：下底在脚底、上底在高处，快速淡出
        const tr = (f as any).trap as { bw: number; tw: number; th: number };
        ctx.globalAlpha = 0.55 * a;
        ctx.fillStyle = `rgba(${f.color || '255,120,60'},1)`;
        ctx.beginPath();
        ctx.moveTo(f.x - tr.bw / 2, f.y);
        ctx.lineTo(f.x + tr.bw / 2, f.y);
        ctx.lineTo(f.x + tr.tw / 2, f.y - tr.th);
        ctx.lineTo(f.x - tr.tw / 2, f.y - tr.th);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.85 * a;
        ctx.strokeStyle = 'rgba(255,193,7,1)';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      if ((f as any).nuke && this.nukeImg) { // 核爆樱桃爆炸：蘑菇云贴图（原样保留红黑部分与文字），整体等比缩放到高500px，云底落在爆点上
        const img = this.nukeImg;
        const scale = 500 / img.height;
        const nw = img.width * scale;
        ctx.globalAlpha = Math.min(1, a * 1.6);
        ctx.drawImage(img, f.x - nw / 2, f.y - 500, nw, 500);
        ctx.globalAlpha = 1;
        continue;
      }
      if (f.ring) {
        ctx.globalAlpha = 0.45 * a;
        ctx.strokeStyle = `rgba(${f.color || '207,235,255'},1)`;
        ctx.lineWidth = 10 * a + 2;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * (1.15 - 0.15 * a), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.16 * a;
        ctx.fillStyle = `rgba(${f.color || '207,235,255'},1)`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.globalAlpha = 0.30 * a;
      ctx.fillStyle = '#c9a6ef';
      ctx.beginPath();
      ctx.arc(f.x, f.y, 400, 0, Math.PI * 2);
      ctx.fill();
      if (this.doomBlastImg) {
        ctx.globalAlpha = Math.min(1, a * 1.9);
        const w = this.doomBlastImg.width * (350 / this.doomBlastImg.height);
        ctx.drawImage(this.doomBlastImg, f.x - w / 2, f.y - 350, w, 350);
      }
      ctx.globalAlpha = 1;
    }

    this.drawDrones(ctx, state);
    this.drawEnemyIndicator(ctx, state, localIndex);
    this.drawMeleeIndicators(ctx, state);

    if (state.phase === 'countdown') this.drawCountdown(ctx, state);
    if (state.phase === 'roundEnd') this.drawRoundBanner(ctx, state);
    this.drawViewMask(ctx); // 等比缩放：视野外地图内容遮罩（修复压扁窗口看到整张地图）

    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  drawBackground(ctx: CanvasRenderingContext2D) {
    const g = ctx.createLinearGradient(0, 0, 0, ARENA.h);
    g.addColorStop(0, '#0b1220');
    g.addColorStop(0.45, '#16283a');
    g.addColorStop(0.72, '#2c4448');
    g.addColorStop(1, '#39543c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, ARENA.w, ARENA.h);

    // moon glow（世界坐标：右侧出生点抬头可见）
    const mg = ctx.createRadialGradient(2400, 200, 10, 2400, 200, 240);
    mg.addColorStop(0, 'rgba(255,214,150,0.30)');
    mg.addColorStop(1, 'rgba(255,214,150,0)');
    ctx.fillStyle = mg;
    ctx.fillRect(2140, 0, 520, 420);
    ctx.fillStyle = 'rgba(255,236,200,0.85)';
    ctx.beginPath();
    ctx.arc(2400, 200, 42, 0, Math.PI * 2);
    ctx.fill();

    // far hills
    ctx.fillStyle = '#122430';
    ctx.beginPath();
    ctx.moveTo(0, ARENA.ground - 180);
    for (let x = 0; x <= ARENA.w; x += 80) {
      ctx.lineTo(x, ARENA.ground - 260 + Math.sin(x * 0.004) * 60 + Math.sin(x * 0.011) * 22);
    }
    ctx.lineTo(ARENA.w, ARENA.ground - 60);
    ctx.lineTo(0, ARENA.ground - 60);
    ctx.closePath();
    ctx.fill();

    // near hills
    ctx.fillStyle = '#17352f';
    ctx.beginPath();
    ctx.moveTo(0, ARENA.ground - 100);
    for (let x = 0; x <= ARENA.w; x += 60) {
      ctx.lineTo(x, ARENA.ground - 130 + Math.sin(x * 0.006 + 1.7) * 34);
    }
    ctx.lineTo(ARENA.w, ARENA.ground - 20);
    ctx.lineTo(0, ARENA.ground - 20);
    ctx.closePath();
    ctx.fill();

    // ground
    const gg = ctx.createLinearGradient(0, ARENA.ground, 0, ARENA.h);
    gg.addColorStop(0, '#3d6b3c');
    gg.addColorStop(0.25, '#2c5030');
    gg.addColorStop(1, '#16281b');
    ctx.fillStyle = gg;
    ctx.fillRect(0, ARENA.ground, ARENA.w, ARENA.h - ARENA.ground);

    // grass blades
    ctx.strokeStyle = 'rgba(120,180,110,0.35)';
    ctx.lineWidth = 3;
    for (let x = 8; x < ARENA.w; x += 26) {
      const h = 10 + ((x * 37) % 17);
      ctx.beginPath();
      ctx.moveTo(x, ARENA.ground + 2);
      ctx.lineTo(x + ((x * 13) % 7) - 3, ARENA.ground - h);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(10,20,14,0.55)';
    ctx.fillRect(0, ARENA.ground - 6, ARENA.w, 8);
  }

  drawPlatforms(ctx: CanvasRenderingContext2D) {
    for (const pl of PLATFORMS) {
      if (pl.solid) continue;
      const r = 10;
      ctx.fillStyle = '#1b2a22';
      roundRect(ctx, pl.x, pl.y, pl.w, pl.h, r);
      ctx.fill();
      const g = ctx.createLinearGradient(0, pl.y, 0, pl.y + pl.h);
      g.addColorStop(0, '#4c8a45');
      g.addColorStop(1, '#2c5230');
      ctx.fillStyle = g;
      roundRect(ctx, pl.x, pl.y, pl.w, pl.h * 0.55, r);
      ctx.fill();
      ctx.fillStyle = 'rgba(160,220,140,0.45)';
      ctx.fillRect(pl.x + 4, pl.y + 2, pl.w - 8, 3);
    }
  }

  /** 对手在视野外时，在屏幕边缘画指向箭头 */
  drawEnemyIndicator(ctx: CanvasRenderingContext2D, state: View, localIndex: number) {
    const me = state.players[localIndex], foe = state.players[1 - localIndex];
    if (!me || !foe || foe.d) return;
    const vw = this.vw || VIEW_W, vh = this.vh || VIEW_H; // 当前帧实际取景尺寸（随视野倍率变化）
    const inView = foe.x > this.camX + U.enemyIndicator.margin && foe.x < this.camX + vw - U.enemyIndicator.margin
      && foe.y > this.camY + U.enemyIndicator.margin && foe.y < this.camY + vh - U.enemyIndicator.margin;
    if (inView) return;
    const cx = this.camX + vw / 2, cy = this.camY + vh / 2;
    const dx = foe.x - cx, dy = (foe.y - 40) - cy;
    const tX = dx > 0 ? (this.camX + vw - U.enemyIndicator.edge - cx) / dx : dx < 0 ? (this.camX + U.enemyIndicator.edge - cx) / dx : Infinity;
    const tY = dy > 0 ? (this.camY + vh - U.enemyIndicator.edge - cy) / dy : dy < 0 ? (this.camY + U.enemyIndicator.edge - cy) / dy : Infinity;
    const t = Math.min(tX, tY);
    if (!isFinite(t) || t <= 0) return;
    const ex = cx + dx * t, ey = cy + dy * t;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillStyle = 'rgba(255,85,102,0.9)';
    ctx.beginPath();
    ctx.moveTo(15, 0); ctx.lineTo(-10, -10); ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** 大混战/大逃杀视野：小红箭头指向视野外的每个存活敌人（屏幕边缘），距离最近者放大1.5倍；死亡者箭头消失 */
  drawMeleeIndicators(ctx: CanvasRenderingContext2D, state: View) {
    const players = state.players;
    if (!players.length) return;
    const camIdx = this.cricketCam === 'free' || this.cricketCam == null ? -1 : Number(this.cricketCam);
    if (!Number.isFinite(camIdx) || camIdx < 0 || !players[camIdx] || players[camIdx].d) return; // 自由观战/主体死亡：无箭头
    const me = players[camIdx];
    const vw = this.vw || VIEW_W, vh = this.vh || VIEW_H;
    const cx = this.camX + vw / 2, cy = this.camY + vh / 2;
    type Out = { dx: number; dy: number; dist: number };
    const outs: Out[] = [];
    for (let i = 0; i < players.length; i++) {
      if (i === camIdx) continue;
      const foe = players[i];
      if (!foe || foe.d) continue; // 死亡者：无箭头
      const inView = foe.x > this.camX + U.enemyIndicator.margin && foe.x < this.camX + vw - U.enemyIndicator.margin
        && foe.y > this.camY + U.enemyIndicator.margin && foe.y < this.camY + vh - U.enemyIndicator.margin;
      if (inView) continue; // 视野内不画
      const dx = foe.x - cx, dy = (foe.y - 40) - cy;
      outs.push({ dx, dy, dist: Math.hypot(me.x - foe.x, me.y - foe.y) }); // 距离按玩家实际位置算
    }
    if (!outs.length) return;
    let nearest = 0;
    for (let k = 1; k < outs.length; k++) if (outs[k].dist < outs[nearest].dist) nearest = k;
    outs.forEach((o, k) => {
      const tX = o.dx > 0 ? (this.camX + vw - U.enemyIndicator.edge - cx) / o.dx : o.dx < 0 ? (this.camX + U.enemyIndicator.edge - cx) / o.dx : Infinity;
      const tY = o.dy > 0 ? (this.camY + vh - U.enemyIndicator.edge - cy) / o.dy : o.dy < 0 ? (this.camY + U.enemyIndicator.edge - cy) / o.dy : Infinity;
      const t = Math.min(tX, tY);
      if (!isFinite(t) || t <= 0) return;
      const ex = cx + o.dx * t, ey = cy + o.dy * t;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(Math.atan2(o.dy, o.dx));
      const sc = k === nearest ? 1.5 : 1; // 最近的视野外敌人箭头×1.5
      ctx.scale(sc, sc);
      ctx.fillStyle = 'rgba(255,85,102,0.9)';
      ctx.beginPath();
      ctx.moveTo(15, 0); ctx.lineTo(-10, -10); ctx.lineTo(-10, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
  }

  /** 僚机（魔法猫尾草E/Q）：白色球体猫头漂浮于主人侧前方，随主人朝向翻转 */
  drawDrones(ctx: CanvasRenderingContext2D, state: View) {
    if (!state.drones || !state.drones.length) return;
    for (const d of state.drones) {
      ctx.save();
      ctx.translate(d.x, d.y);
      if ((d.f || 1) < 0) ctx.scale(-1, 1);
      if (this.droneImg) {
        const S = 62;
        const bob = Math.sin(performance.now() / 180 + d.x * 0.01) * 3; // 轻微浮动
        ctx.drawImage(this.droneImg, -S / 2, -S / 2 + bob, S, S * (this.droneImg.height / this.droneImg.width));
      } else {
        ctx.fillStyle = '#e8e2ea';
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#7ee29a';
        ctx.beginPath();
        ctx.arc(-8, -4, 5, 0, Math.PI * 2);
        ctx.arc(4, -2, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /** 木桩：僵尸火红莲立绘+光环；不移动不攻击，受击闪红反馈 */
  drawDummy(ctx: CanvasRenderingContext2D, p: ViewPlayer) {
    const cx = p.x, cy = p.y - 34.75;
    ctx.save();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(16,20,26,0.85)';
    ctx.beginPath();
    ctx.arc(cx, cy, 39.75, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,140,140,0.9)';
    ctx.beginPath();
    ctx.arc(cx, cy, 39.75, 0, Math.PI * 2);
    ctx.stroke();
    const S = 96;
    if (this.dummyImg) ctx.drawImage(this.dummyImg, cx - S / 2, cy - S / 2, S, S);
    else {
      ctx.fillStyle = '#3a4250';
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.fill();
    }
    if (p.inv > 0) {
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = '#ff5566';
      ctx.beginPath();
      ctx.arc(cx, cy, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  drawBullet(ctx: CanvasRenderingContext2D, x: number, y: number, vx: number, vy: number, bt: number, sz = 0) {
    const ang = Math.atan2(vy || 0, vx || 1);
    const img = this.bulletImages[bt];
    if (img) {
      // 默认绘制尺寸表见 constants.ui.bulletDraw；带 sz 的子弹（E毁灭菇弹/星弹/流星/Q大弹）由弹体覆盖
      const BD = U.bulletDraw;
      const size = sz && sz > 0 ? sz
        : bt === 2 ? BD.doomBig : bt === 3 ? BD.cherry : bt === 5 ? BD.cherryBig
        : bt === 6 ? BD.spruce : bt === 7 ? BD.star : bt === 9 ? BD.cattail
        : bt === 11 ? BD.olive : bt === 12 ? BD.oliveBig : bt === 13 ? BD.cabbage : bt === 15 ? BD.icegodmelon
        : bt === 16 ? BD.squashhop : bt === 17 ? BD.smokebomb : bt === 18 ? 49 : BD.small;
      ctx.save();
      ctx.translate(x, y);
      if (bt === 6) {
        // 究极杉叶子弹：持续自转（13 rad/s，狙击准心的5倍），不随弹道方向翻转
        ctx.rotate(this.spruceSpin);
      } else if (bt === 8 || bt === 14) {
        // 杨桃流星/太阳神流星：落地前持续旋转
        ctx.rotate(this.meteorSpin);
      } else if (bt === 16 || bt === 17 || bt === 18) {
        // 小窝瓜/烟雾弹/核能爆破子弹：持续自转
        ctx.rotate(this.meteorSpin);
      } else if (bt === 9) {
        // 魔法猫尾草尖刺：原图斜向右上约45°，顺时针转平后随弹道方向对齐；
        // rotate(ang+0.75) 对左右飞行都正确（左飞时 rotate(π+0.75) 尖刺指向左），
        // 不可加 scale(1,-1) 翻转（会双重补偿把尖刺转成竖直——实扫验证）
        ctx.rotate(ang + 0.75);
      } else {
        ctx.rotate(ang);
        if (Math.cos(ang) < 0) ctx.scale(1, -1); // 向左飞时保持贴图正立
      }
      if (bt === 10) {
        const aspect = img.width / img.height; // 水晶尖刺原贴图为横长形（96x39）
        ctx.drawImage(img, (-size * aspect) / 2, -size / 2, size * aspect, size); // 左右拉长：高不变宽按原比例
      } else {
        ctx.drawImage(img, -size / 2, -size / 2, size, size);
      }
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = '#2a0d12';
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff8a5c';
    ctx.beginPath();
    ctx.ellipse(-2.1, 0, 3.5, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    // trail
    ctx.strokeStyle = 'rgba(255,85,102,0.35)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(-30, 0);
    ctx.stroke();
    ctx.restore();
  }

  drawLock(ctx: CanvasRenderingContext2D, x: number, y: number, lockT: number, lockAnim: number, charged: boolean) {
    if (!this.lockImg) return;
    let scale = 1.05 + Math.sin(this.lockSpin * 3) * 0.08; // 追踪阶段轻微呼吸
    let alpha = 0.95;
    if (charged) scale += 0.12; // 强化态稍大
    if (lockAnim > 0) {
      const e = 0.4 - lockAnim; // 消失动画开始后经过的时间
      if (e < G.lock.growSec) scale = 1 + (e / G.lock.growSec) * 0.9;          // 放大 1 → 1.9
      else { const k = (e - G.lock.growSec) / G.lock.shrinkSec; scale = Math.max(0, 1.9 * (1 - k)); alpha = 1 - k * 0.7; } // 缩小消失
    }
    const size = 120 * scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.lockSpin);
    if (charged) { // 强化态红光底
      ctx.fillStyle = 'rgba(255, 70, 80, 0.32)';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.58, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.drawImage(this.lockImg, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  // Q大招准心：accurate_heart贴图，动画与强化E一致（红光底、稍大、放大后缩小消失）
  drawHeartLock(ctx: CanvasRenderingContext2D, x: number, y: number, lockT: number, lockAnim: number) {
    if (!this.heartImg) return;
    let scale = 1.05 + Math.sin(this.lockSpin * 3) * 0.08 + 0.12; // 追踪阶段呼吸，强化同级稍大
    let alpha = 0.95;
    if (lockAnim > 0) {
      const e = 0.4 - lockAnim;
      if (e < G.lock.growSec) scale = 1.17 + (e / G.lock.growSec) * 0.85;          // 放大
      else { const k = (e - G.lock.growSec) / G.lock.shrinkSec; scale = Math.max(0, 2.02 * (1 - k)); alpha = 1 - k * 0.7; } // 缩小消失
    }
    const size = 132 * scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.lockSpin);
    ctx.fillStyle = 'rgba(255, 70, 80, 0.32)';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.drawImage(this.heartImg, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  drawCountdown(ctx: CanvasRenderingContext2D, state: View) {
    const n = Math.max(1, Math.ceil(state.cd ?? 3));
    const frac = (state.cd ?? 3) - Math.floor(state.cd ?? 3);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 150px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.globalAlpha = 0.25 + frac * 0.75;
    ctx.fillStyle = '#fff';
    ctx.shadowColor = '#d3273b';
    ctx.shadowBlur = 40;
    ctx.fillText(String(Math.ceil(state.cd ?? 3)), this.camX + VIEW_W / 2, this.camY + 380);
    ctx.restore();
  }

  drawRoundBanner(ctx: CanvasRenderingContext2D, state: View) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '800 64px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.shadowColor = 'rgba(211,39,59,0.9)';
    ctx.shadowBlur = 30;
    const txt = state.scores[0] >= 2 || state.scores[1] >= 2 ? 'MATCH' : 'ROUND';
    ctx.fillText(txt, this.camX + VIEW_W / 2, this.camY + 380);
    ctx.restore();
  }

}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
