/**
 * Character sprite: the assembled plant illustration wrapped in a ring.
 * The whole thing rolls while moving and stops when idle.
 */

const TARGET_MAX = 59.5;     // 对局中植物最大边：34 × 1.75（放大75%）
const RING_PAD = 5;          // 光环比植物大出的余量

export interface SpriteInput { vx: number; vy: number; onGround: boolean; hurt: boolean }

export class CharacterSprite {
  img: HTMLImageElement;
  radius: number;
  scale: number;
  roll = 0;
  squash = 0;
  stretch = 0;
  time = 0;
  flash = 0;
  wasOnGround = true;
  _flashed = false;

  constructor(img: HTMLImageElement) {
    this.img = img;
    this.radius = TARGET_MAX / 2 + RING_PAD;
    this.scale = TARGET_MAX / Math.max(img.width, img.height);
    this.roll = 0;
    this.squash = 0;     // 0..1, landing impact
    this.stretch = 0;    // 0..1, jump anticipation
    this.time = 0;
    this.flash = 0;
    this.wasOnGround = true;
  }

  /** @param {{vx:number, vy:number, onGround:boolean, hurt:boolean}} s */
  update(s: SpriteInput, dt: number) {
    this.time += dt;
    this.roll += (s.vx * dt) / (this.radius * 1.35);
    this.squash = Math.max(0, this.squash - dt * 5.5);
    this.stretch = Math.max(0, this.stretch - dt * 4.5);
    this.flash = Math.max(0, this.flash - dt * 4);

    if (!s.onGround && this.wasOnGround) this.stretch = 1;
    if (s.onGround && !this.wasOnGround) this.squash = 1;
    this.wasOnGround = s.onGround;
  }

  hit() { this.flash = 1; }

  draw(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number) {
    const R = this.radius;
    const s = this.scale;
    const lw = Math.max(1.4, R * 0.085);   // ring stroke width

    // landing squash / jump stretch
    const sq = this.squash * 0.10;
    const st = this.stretch * 0.06;
    const sx = 1 + sq - st * 0.5;
    const sy = 1 - sq + st;

    ctx.save();
    ctx.translate(x, y - R);
    ctx.scale(sx, sy);

    // outer glow
    const glow = ctx.createRadialGradient(0, 0, R * 0.72, 0, 0, R * 1.3);
    glow.addColorStop(0, 'rgba(150, 230, 110, 0.22)');
    glow.addColorStop(0.7, 'rgba(110, 200, 90, 0.10)');
    glow.addColorStop(1, 'rgba(110, 200, 90, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.3, 0, Math.PI * 2);
    ctx.fill();

    // dark backing ring for contrast
    ctx.strokeStyle = 'rgba(8, 20, 12, 0.55)';
    ctx.lineWidth = lw + Math.max(1.5, R * 0.06);
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.stroke();

    // plant-colored ring
    ctx.save();
    ctx.rotate(this.roll);
    const rg = ctx.createLinearGradient(-R, -R, R, R);
    rg.addColorStop(0, '#c8f27a');
    rg.addColorStop(0.35, '#7ed957');
    rg.addColorStop(0.7, '#3f9d4a');
    rg.addColorStop(1, '#1f6b35');
    ctx.strokeStyle = rg;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.stroke();

    // rolling notches
    const nl = Math.max(1.6, R * 0.12);
    ctx.strokeStyle = 'rgba(226, 255, 190, 0.95)';
    ctx.lineWidth = Math.max(1, R * 0.05);
    ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (R - nl), Math.sin(a) * (R - nl));
      ctx.lineTo(Math.cos(a) * (R + nl), Math.sin(a) * (R + nl));
      ctx.stroke();
    }
    ctx.restore();

    // plant sprite, mirrored to face the movement direction
    ctx.save();
    ctx.rotate(this.roll);
    ctx.scale(facing, 1);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = Math.max(2, R * 0.12);
    ctx.shadowOffsetY = Math.max(1, R * 0.05);
    ctx.drawImage(
      this.img,
      -this.img.width * s * 0.5,
      -this.img.height * s * 0.5,
      this.img.width * s,
      this.img.height * s,
    );
    ctx.restore();

    // hit flash
    if (this.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, 70, 80, ${this.flash * 0.35})`;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.restore();
  }
}
