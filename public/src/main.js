/** App shell: menu, lobby, game loop, host/guest wiring. */
import { CharacterSprite } from './sprite.js?v=20261214z6l';
import { CHARACTERS, loadAllCharacters, characterAt, loadImage } from './chars.js?v=20261214z6l';
import { Renderer } from './render.js?v=20261214z6l';
import { Net } from './net.js?v=20261214z6l';
import { createMatch, stepMatch, snapshot, aiInput, DT, ARENA, MAX_HP } from './sim.js?v=20261214z6l';

const $ = (id) => document.getElementById(id);
const screens = { menu: $('menu'), 'cpu-pick': $('cpu-pick'), 'char-select': $('char-select'), codex: $('codex'), lobby: $('lobby'), hud: $('hud'), result: $('result'), settings: $('settings') };

function show(name) {
  for (const k of Object.keys(screens)) screens[k].classList.toggle('active', k === name);
  const direct = $(name); // 兜底：映射遗漏的新页面也能正常显示
  if (direct && direct.classList.contains('screen') && !screens[name]) {
    document.querySelectorAll('.screen.active').forEach((el) => { if (el !== direct) el.classList.remove('active'); });
    direct.classList.add('active');
  }
}

function toast(msg, ms = 2200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), ms);
}

/* ---------------- 操作模式：PC / 移动端 ---------------- */
const controls = {
  mode: localStorage.getItem('ga.controls') || (('ontouchstart' in window || navigator.maxTouchPoints > 0) ? 'mobile' : 'pc'),
};
/* 网页等比缩放：UI舞台与画布视野同一比例 */
function updateStageScale() {
  const sc = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
  document.documentElement.style.setProperty('--stage-scale', String(sc));
}
window.addEventListener('resize', updateStageScale);

function setControls(mode) {
  controls.mode = mode;
  localStorage.setItem('ga.controls', mode);
  const pc = $('btn-ctl-pc'), mb = $('btn-ctl-mobile');
  if (pc && mb) {
    pc.style.color = mode === 'pc' ? '#ffd27a' : '';
    pc.style.borderColor = mode === 'pc' ? '#ffd27a' : '';
    mb.style.color = mode === 'mobile' ? '#ffd27a' : '';
    mb.style.borderColor = mode === 'mobile' ? '#ffd27a' : '';
  }
}

const input = {
  keys: new Set(),
  clickEdge: false,
  mouse: null,
  leftPressT: 0,      // 左移键（A/←）最近按下时刻
  rightPressT: 0,     // 右移键（D/→）最近按下时刻
  moveWinner: null,   // 左右同按时的生效方向：'left'|'right'（后按者优先；同时按随机裁定）
  init() {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      // PC移动意图仲裁：AD/←→同时按住时，后按的按键生效并中断先按的按键；
      // 两键几乎同时按下（间隔≤40ms）视为同时按→随机取一生效、中断另一个
      if (!e.repeat) {
        const now = performance.now();
        const L = e.code === 'KeyA' || e.code === 'ArrowLeft';
        const R = e.code === 'KeyD' || e.code === 'ArrowRight';
        const otherLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
        const otherRight = this.keys.has('KeyD') || this.keys.has('ArrowRight');
        if (L) {
          this.leftPressT = now;
          if (otherRight) this.moveWinner = (now - this.rightPressT <= 40) ? (Math.random() < 0.5 ? 'left' : 'right') : 'left';
        } else if (R) {
          this.rightPressT = now;
          if (otherLeft) this.moveWinner = (now - this.leftPressT <= 40) ? (Math.random() < 0.5 ? 'left' : 'right') : 'right';
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      // 生效键松开：解除仲裁（另一键若仍按住则恢复生效）
      const L = e.code === 'KeyA' || e.code === 'ArrowLeft';
      const R = e.code === 'KeyD' || e.code === 'ArrowRight';
      if ((L && this.moveWinner === 'left') || (R && this.moveWinner === 'right')) this.moveWinner = null;
    });
    // Shift（左/右）触发闪避：e.repeat 过滤系统自动重复，保持一次按键一次闪避（与右键一致）；
    // 组合键（Ctrl/Alt/Meta+Shift，如开发者工具快捷键）不触发
    window.addEventListener('keydown', (e) => {
      if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && (e.code === 'ShiftLeft' || e.code === 'ShiftRight')) this.dodgeEdge = true;
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.moveWinner = null; });
    window.addEventListener('mousemove', (e) => { this.mouse = { x: e.clientX, y: e.clientY }; });
    // 左键=射击；右键=闪避（contextmenu 已全局拦截，右键不弹菜单）
    window.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        if (e.target && e.target.closest && e.target.closest('button')) return; // 点击按钮（如返回菜单）不触发普攻
        this.keys.add('Mouse0'); this.clickEdge = true;
      }
      else if (e.button === 2) this.dodgeEdge = true;
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.keys.delete('Mouse0'); });
    this.dodgeEdge = false;
  },
  get() {
    const k = this.keys;
    let left = k.has('KeyA') || k.has('ArrowLeft');
    let right = k.has('KeyD') || k.has('ArrowRight');
    if (left && right) {
      // 左右同按：按裁定结果只保留一个方向（后按者优先；同时按已随机裁定；状态丢失兜底随机）
      if (!this.moveWinner) this.moveWinner = Math.random() < 0.5 ? 'left' : 'right';
      if (this.moveWinner === 'left') right = false; else left = false;
    } else this.moveWinner = null;
    const out = {
      left,
      right,
      jump: k.has('KeyW') || k.has('ArrowUp') || k.has('Space'),
      shoot: k.has('KeyJ') || k.has('KeyK') || k.has('Mouse0') || this.clickEdge,
      ability: k.has('KeyE'),
      q: k.has('KeyQ'),
      dodge: this.dodgeEdge,
      down: k.has('KeyS') || k.has('ArrowDown'),
      mobile: controls.mode === 'mobile', // 闪避方向判定用：移动端无移动趋势时向右
    };
    const t = state.touch;
    if (t) {
      out.left = out.left || t.left;
      out.right = out.right || t.right;
      out.jump = out.jump || t.jump;
      out.down = out.down || t.down;
      out.shoot = out.shoot || t.shoot;
      out.ability = out.ability || t.ability;
      out.q = out.q || t.q;
      out.dodge = out.dodge || t.dodge;
    }
    const r = state.renderer;
    if (controls.mode === 'mobile') {
      // 移动端：普攻方向由摇杆决定（世界坐标 = 玩家 + 摇杆方向 × 距离）
      const me = state.match && state.match.players ? state.match.players[state.localIndex] : null;
      if (me) {
        out.mx = me.x + t.ax * 640;
        out.my = me.y - 34.75 + t.ay * 640;
      }
    } else if (r && this.mouse) {
      // 客户端坐标 -> 世界坐标（letterbox 变换 + 相机偏移；world = (screen-off)/scale + cam）
      out.mx = (this.mouse.x * r.dpr - r.offX) / r.scale + r.camX;
      out.my = (this.mouse.y * r.dpr - r.offY) / r.scale + r.camY;
    }
    this.clickEdge = false;
    this.dodgeEdge = false;
    return out;
  },
};

const storedInt = (key, max) => {
  const v = Number(localStorage.getItem(key));
  return Number.isFinite(v) && v >= 0 && v <= max ? v : 0;
};

const selection = {
  char: storedInt('ga.char', CHARACTERS.length - 1),
  skin: storedInt('ga.skin', 1),
};

const state = {
  touch: { left: false, right: false, jump: false, shoot: false, ability: false, q: false, ax: 1, ay: 0 },
  mode: null,          // practice | host | guest
  match: null,
  sprites: [],
  renderer: null,
  net: null,
  localIndex: 0,
  acc: 0,
  last: 0,
  raf: 0,
  remoteInput: { left: false, right: false, jump: false, shoot: false, dodge: false },
  snaps: [],
  snapIv: 0, // 快照到达间隔估计（ms）
  _hudSnapAt: 0,
  lastSend: 0,
  finished: false,
};

function viewFromMatch(m) {
  return {
    phase: m.phase,
    round: m.round,
    scores: m.scores,
    cd: m.countdown,
    players: m.players.map((p) => ({
      x: p.x, y: p.y, vx: p.vx, vy: p.vy, hp: p.hp, f: p.facing,
      og: p.onGround, inv: p.hurtTimer > 0 ? 1 : 0, k: p.kick, d: p.dead, st: p.animState, dm: p.dummy ? 1 : 0, drn: p.drs || 0,
      e: Math.round(p.abilityCd * 10) / 10, lk: p.lockT || 0, la: p.lockAnim || 0,
      qk: p.qLockT || 0, qa: p.qLockAnim || 0,
      qc: Math.round(p.qCharges || 0), qd: Math.round((p.qCd || 0) * 10) / 10,
      ds: Math.round((p.doomState || 0) * 10) / 10,
      fz: Math.round(p.fz || 0), fzn: Math.round((p.fzT || 0) * 10) / 10, en: Math.round(p.energy || 0),
      mg: Math.round((p.magT || 0) * 10) / 10,
      fzc: Math.round(p.fzCrit || 0), mr: Math.round(p.magR || 0),
    })),
    bullets: m.bullets.map((b) => [b.x, b.y, b.vx, b.vy, b.owner, b.bt, Math.round(b.sz || 0)]),
    drones: (m.drones || []).map((d) => ({ x: d.x, y: d.y, ow: d.ow, f: d.dir || (m.players[d.ow] ? m.players[d.ow].facing : 1) })),
  };
}

function viewFromSnap(s) {
  return {
    phase: s.phase,
    round: s.round,
    scores: s.scores,
    cd: s.cd,
    players: s.p.map((p) => ({
      x: p.x, y: p.y, vx: p.vx, vy: p.vy, hp: p.hp, f: p.f,
      og: p.og === 1, inv: p.inv === 1, k: p.k, d: p.d === 1, st: p.st, dm: p.dm || 0, drn: p.drn || 0,
      e: p.e || 0, lk: p.lk || 0, la: p.la || 0, qk: p.qk || 0, qa: p.qa || 0, qc: p.qc || 0, qd: p.qd || 0,
      ds: p.ds || 0,
      fz: p.fz || 0, fzn: p.fzn || 0, en: p.en || 0,
      mg: p.mg || 0,
      fzc: p.fzc || 0, mr: p.mr || 0,
    })),
    bullets: s.b || [],
    drones: (s.dr || []).map((d) => ({ x: d[0], y: d[1], ow: d[2], f: d[3] })),
  };
}

function lerpView(a, b, t) {
  const out = {
    phase: b.phase, round: b.round, scores: b.scores, cd: b.cd,
    players: [], bullets: b.bullets, drones: b.drones || [],
  };
  for (let i = 0; i < 2; i++) {
    const pa = a.players[i], pb = b.players[i];
    out.players.push({
      x: pa.x + (pb.x - pa.x) * t,
      y: pa.y + (pb.y - pa.y) * t,
      vx: pb.vx, vy: pb.vy, hp: pb.hp, f: pb.f,
      og: pb.og, inv: pb.inv, k: pb.k, d: pb.d, st: pb.st, dm: pb.dm || 0, drn: pb.drn || 0,
      e: pb.e || 0, lk: pb.lk || 0, la: pb.la || 0, qk: pb.qk || 0, qa: pb.qa || 0, qc: pb.qc || 0, qd: pb.qd || 0,
      ds: pb.ds || 0,
      fz: pb.fz || 0, fzn: pb.fzn || 0, en: pb.en || 0,
      mg: pb.mg || 0,
      fzc: pb.fzc || 0, mr: pb.mr || 0,
    });
  }
  return out;
}

function startLoop() {
  ensureBgLoop(); // 后台标签页兜底驱动（联机双方任一页面在后台也能推进对局）
  state.last = performance.now();
  cancelAnimationFrame(state.raf);
  const frame = (now) => {
    state.raf = requestAnimationFrame(frame); // 先续帧：单帧异常不会终止循环
    try {
      const dt = Math.min(0.25, (now - state.last) / 1000); // 低帧率机器最多补偿0.25s
      state.last = now;
      update(dt, now);
      state.renderer.update(dt);
      const view = currentView();
      if (view) {
        state.renderer.cricket = state.mode === 'cricket'; // 斗蛐蛐观战：镜头可跟随CPU1/CPU2或自由移动
        const tu = $('touch-ui');
        const showTouch = controls.mode === 'mobile' && state.match;
        const cricketFollow = state.mode === 'cricket' && state.renderer.cricketCam !== 'free';
        tu.style.display = showTouch && !cricketFollow ? 'block' : 'none'; // 跟随CPU1/CPU2观战时隐藏全部触控（含移动摇杆）
        tu.classList.toggle('cricket', state.mode === 'cricket'); // 斗蛐蛐自由视角：仅显示移动摇杆（自由镜头）
        state.renderer.mobileAim = (showTouch && state.mode !== 'cricket') ? { dx: state.touch.ax, dy: state.touch.ay } : null; // 细红瞄准线（长度固定640）
        state.renderer.draw(view, state.sprites, state.localIndex, dt);
      }
    } catch (err) { console.error('frame error:', err); }
  };
  state.raf = requestAnimationFrame(frame);
}

/* 后台标签页兜底：页面不可见时 rAF 暂停，联机对局会停摆（对方页面看起来"死"了）。
 * Worker 定时器不受标签页可见性节流：隐藏期间由它以固定节奏驱动同一套帧逻辑，
 * 页面可见时仍由 rAF 驱动（onmessage 直接跳过，双驱动互不叠加）。 */
function ensureBgLoop() {
  if (state.bgWorker) return;
  try {
    state.bgWorker = new Worker(URL.createObjectURL(new Blob(
      ['setInterval(()=>postMessage(1),16);'],
      { type: 'text/javascript' },
    )));
    let bgLast = 0;
    state.bgWorker.onmessage = () => {
      if (!document.hidden || !state.match || state.finished) return;
      const now = performance.now();
      const dt = Math.min(0.25, (now - (bgLast || now - 16.7)) / 1000);
      bgLast = now;
      try {
        update(dt, now);
        state.renderer.update(dt);
        const view = currentView();
        if (view) state.renderer.draw(view, state.sprites, state.localIndex, dt);
      } catch (err) { console.error('bg frame error:', err); }
    };
    document.addEventListener('visibilitychange', () => { bgLast = 0; });
  } catch (e) { /* Worker 不可用：退化为后台暂停（原行为） */ }
}

/* 徽章归属：斗蛐蛐观战跟随CPU1/CPU2时显示对应CPU的技能与冷却；自由视角不显示EQ徽章 */
function badgeIndex() {
  if (state.mode === 'cricket' && state.renderer) {
    return state.renderer.cricketCam === 'free' ? -1 : (state.renderer.cricketCam === 1 ? 1 : 0);
  }
  return state.localIndex;
}

function update(dt, now) {
  const m = state.match;
  if (!m) return;

  const eB = $('e-badge');
  if (eB) {
    const bi = badgeIndex();
    const ab = state.match && state.match.weapons && state.match.weapons[bi];
    const view = currentView();
    const my = view && view.players[bi];
    if (ab && ab.ability && my) {
      eB.style.display = '';
      // 寒霜回涌（究极杉叶）：徽标附带能量读数
      const en = Math.round(my.en || 0);
      const base = my.e > 0 ? 'E ' + my.e.toFixed(1) + 's' : 'E 就绪';
      eB.textContent = ab.ability.kind === 'heal' ? base + ' · 能量' + en : base;
      eB.style.color = my.e > 0 ? '#5a6678' : '#ffd27a';
    } else eB.style.display = 'none';

    // 木桩模式：30秒滚动窗口伤害统计（平均/最大/最后）
    const dS = $('dummy-stats');
    if (dS) {
      if (state.mode === 'dummy' && state.match) {
        const now = state.match.time || 0;
        const winStart = Math.max(0, now - 30);
        const hits = (state.match.dummyHits || []).filter((h) => h.t >= winStart);
        const total = hits.reduce((acc, h) => acc + h.dmg, 0);
        const dur = Math.max(1, now - winStart);
        const mx = hits.reduce((acc, h) => Math.max(acc, h.dmg), 0);
        const last = hits.length ? hits[hits.length - 1].dmg : 0;
        dS.style.display = '';
        dS.innerHTML = `<div class="ds-title">木桩 · 30秒统计</div>` +
          `<div>总伤害 <b>${total}</b></div>` +
          `<div>平均伤害 <b>${(total / dur).toFixed(1)}</b>/s</div>` +
          `<div>最大伤害 <b>${mx}</b></div>` +
          `<div>最后一次 <b>${last}</b></div>`;
      } else dS.style.display = 'none';
    }

    // Q大招徽标：显示当前充能层数，>2点（即可释放）时高亮
    const qB = $('q-badge');
    if (qB) {
      const w = state.match && state.match.weapons && state.match.weapons[bi];
      const myView = currentView();
      const me = myView && myView.players[bi];
      if (w && w.ult && me) {
        qB.style.display = '';
        if (w.ult.kind === 'nova' || w.ult.kind === 'selfblast' || w.ult.kind === 'spruceQ' || w.ult.kind === 'starmeteor' || w.ult.kind === 'dronstate' || w.ult.kind === 'sweepq') {
          // 冷却制Q（樱桃新星15秒 / 毁灭菇自爆15秒 / 永冻霜叶20秒 / 杨桃流星20秒）：显示剩余秒数
          const cd = Math.max(0, me.qd || 0);
          const ready = cd <= 0.05;
          qB.textContent = ready ? 'Q 就绪' : 'Q 冷却 ' + cd.toFixed(1) + 's';
          qB.style.color = ready ? '#ff8a9a' : '#5a6678';
        } else {
          const ready = me.qc >= w.ult.minCharges;
          qB.textContent = ready ? 'Q 就绪 ' + me.qc : 'Q 充能 ' + me.qc + '/' + w.ult.minCharges;
          qB.style.color = ready ? '#ff8a9a' : '#5a6678';
        }
      } else qB.style.display = 'none';
    }
  }
  if (state.net && now - (update._pingAt || 0) > 1000) {
    update._pingAt = now;
    $('ping-badge').textContent = state.mode === 'practice' ? '-- ms' : (state.net.ping || 0) + ' ms';
  }

  if (state.mode === 'host') {
    state.acc += dt;
    let steps = 0;
    while (state.acc >= DT && steps < 15) {
      stepMatch(m, [input.get(), state.remoteInput]);
      if (m.fx.length) {
        state.renderer.addFx(m.fx.map((f) => [f.t, f.x, f.y, f.dir || 0]));
        // 本地渲染之外累积特效，随下一次快照发给房客（快照每3帧采样，逐帧累积才不丢特效）
        for (const f of m.fx) state.fxAccum.push([f.t, Math.round(f.x), Math.round(f.y), f.dir || 0]);
      }
      state.acc -= DT;
      steps++;
      // 每帧都发快照（直连60Hz：插值平滑+低延迟；中继模式 rLast 按tick去重自动降为节拍频率）
      state.net.send(snapshot(m));
      if (state.fxAccum.length) {
        state.net.send({ t: 'fx', list: state.fxAccum.splice(0, state.fxAccum.length) });
      }
      handlePhaseChange();
    }
    state.acc = Math.min(state.acc, DT); // 机器过慢时丢弃积压，避免恢复后快进
  } else if (state.mode === 'dummy') {
    // 木桩模式：敌人无输入（不移动不攻击），本地统计伤害
    state.acc += dt;
    let steps = 0;
    while (state.acc >= DT && steps < 15) {
      stepMatch(m, [input.get(), {}]);
      if (m.fx.length) state.renderer.addFx(m.fx.map((f) => [f.t, f.x, f.y, f.dir || 0]));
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
      if (m.fx.length) state.renderer.addFx(m.fx.map((f) => [f.t, f.x, f.y, f.dir || 0]));
      state.acc -= DT;
      steps++;
      handlePhaseChange();
    }
    state.acc = Math.min(state.acc, DT); // 机器过慢时丢弃积压，避免恢复后快进
  } else if (state.mode === 'cricket') {
    // 斗蛐蛐：CPU1 与 CPU2 全 AI 对战；自由镜头时 WASD 移动画面
    if (state.renderer.cricketCam === 'free') {
      const inp = input.get();
      const sp = 560 * dt;
      const r = state.renderer;
      if (inp.left) r.camX -= sp;
      if (inp.right) r.camX += sp;
      if (inp.jump) r.camY -= sp;
      if (inp.down) r.camY += sp;
    }
    state.acc += dt;
    let steps = 0;
    while (state.acc >= DT && steps < 15) {
      stepMatch(m, [aiInput(m, m.players[0]), aiInput(m, m.players[1])]);
      if (m.fx.length) state.renderer.addFx(m.fx.map((f) => [f.t, f.x, f.y, f.dir || 0]));
      state.acc -= DT;
      steps++;
      handlePhaseChange();
    }
    state.acc = Math.min(state.acc, DT);
  } else if (state.mode === 'guest') {
    if (now - state.lastSend > 1000 / 60) {
      state.lastSend = now;
      state.net.send({ t: 'input', ...input.get() });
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
      fetch('/api/match/history', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          roomCode: state.net.code,
          hostName: 'HOST',
          guestName: 'GUEST',
          hostScore: m.scores[0],
          guestScore: m.scores[1],
          winner: m.winner,
          durationS: Math.round(m.tick / 60),
        }),
        keepalive: true,
      }).catch(() => {});
    }
  }
  updateHud();
}

function updateHud() {
  const m = state.match;
  if (!m) return;
  const pct = (hp) => Math.max(0, Math.min(100, (hp / MAX_HP) * 100)) + '%';
  $('hp-p1').style.width = pct(m.players[0].hp);
  $('hp-p2').style.width = pct(m.players[1].hp);
  $('stam-p1').style.width = Math.max(0, Math.min(100, m.players[0].stam)) + '%'; // 体力条（黄橘色，上限100）
  $('stam-p2').style.width = Math.max(0, Math.min(100, m.players[1].stam)) + '%';
  $('round-score').textContent = `${m.scores[0]} : ${m.scores[1]}`;
  $('round-label').textContent = `ROUND ${m.round}`;
}

function updateHudFromSnap(s) {
  const pct = (hp) => Math.max(0, Math.min(100, (hp / MAX_HP) * 100)) + '%';
  $('hp-p1').style.width = pct(s.p[0].hp);
  $('hp-p2').style.width = pct(s.p[1].hp);
  $('stam-p1').style.width = Math.max(0, Math.min(100, s.p[0].sm ?? 100)) + '%'; // 客端体力随快照
  $('stam-p2').style.width = Math.max(0, Math.min(100, s.p[1].sm ?? 100)) + '%';
  $('round-score').textContent = `${s.scores[0]} : ${s.scores[1]}`;
  $('round-label').textContent = `ROUND ${s.round}`;
}

function currentView() {
  const m = state.match;
  if (state.mode === 'guest') {
    const buf = state.snaps;
    if (buf.length === 0) return null;
    if (buf.length === 1) return viewFromSnap(buf[0].s);
    // 按到达时间插值：渲染时刻落后最新快照约1.5×间隔（60Hz≈25ms，20Hz≈83ms），抖动自适应；
    // 偶发快照断流时钳制在最新位置（不外推，避免穿墙假象）
    const latest = buf[buf.length - 1];
    const delay = Math.max(state.snapIv ? state.snapIv * 1.5 : 25, 20);
    const renderT = performance.now() - delay;
    // 找括住 renderT 的相邻快照对（b 可以比 renderT 新——插值向已到达的较新快照推进）
    let a = null, b = null;
    for (let i = buf.length - 1; i > 0; i--) {
      if (buf[i - 1].at <= renderT && buf[i].at >= renderT) { a = buf[i - 1]; b = buf[i]; break; }
    }
    if (!a || !b) return viewFromSnap(latest.s); // renderT 越过最新快照（断流）或早于缓冲起点：钳制最新
    const span = b.at - a.at;
    if (span <= 0 || span > 150) return viewFromSnap(b.s); // 丢包/断流：直接用较新快照
    const t = Math.min(1, Math.max(0, (renderT - a.at) / span));
    return lerpView(viewFromSnap(a.s), viewFromSnap(b.s), t);
  }
  return viewFromMatch(m);
}

/* ---------------- 移动端摇杆与技能按钮 ---------------- */
function setupTouch() {
  const T = state.touch;
  const bindStick = (baseId, knobId, onMove) => {
    const base = document.getElementById(baseId);
    const knob = document.getElementById(knobId);
    let pid = null;
    const setKnob = (dx, dy) => { knob.style.transform = `translate(${dx * 42}px, ${dy * 42}px)`; };
    const handle = (e) => {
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
    const end = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      setKnob(0, 0);
      onMove(0, 0, 0);
    };
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
  };
  // 左摇杆：移动（左右推动+上推跳）；斗蛐蛐自由镜头时兼作镜头移动摇杆（下推=下移）
  bindStick('joy-move', 'knob-move', (dx, dy) => {
    T.left = dx < -0.32;
    T.right = dx > 0.32;
    T.jump = dy < -0.5;
    T.down = dy > 0.5;
  });
  // 右摇杆：普攻方向+发射（推杆超过阈值即瞄准并发射）
  // 方向恒为单位向量（推满超出底盘也归一化），辅助红线长度恒为640不变
  bindStick('joy-atk', 'knob-atk', (dx, dy, len) => {
    T.shoot = len > 0.28;
    if (len > 0.28) {
      const n = Math.hypot(dx, dy) || 1;
      T.ax = dx / n;
      T.ay = dy / n;
    }
  });
  const bindBtn = (id, key) => {
    const el = document.getElementById(id);
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); T[key] = true; el.classList.add('on'); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) =>
      el.addEventListener(ev, () => { T[key] = false; el.classList.remove('on'); }));
  };
  bindBtn('tb-e', 'ability');
  bindBtn('tb-q', 'q');
  bindBtn('tb-dodge', 'dodge'); // 移动端闪避按钮（EQ技能按钮左上方）
}

function showResult(won) {
  const m = state.match;
  if (state.mode === 'cricket') {
    const winnerName = m.winner === 0 ? $('name-p1').textContent : $('name-p2').textContent;
    $('result-title').textContent = winnerName + ' 获胜';
    $('result-title').style.color = '#ffd27a';
  } else {
    $('result-title').textContent = won ? '胜利' : '失败';
    $('result-title').style.color = won ? '#ffd27a' : '#ff5566';
  }
  $('result-sub').textContent = `${m.scores[0]} : ${m.scores[1]}`;
  show('result');
}

/* ---------------- character picker ---------------- */
function saveSelection() {
  localStorage.setItem('ga.char', String(selection.char));
  localStorage.setItem('ga.skin', String(selection.skin));
}

/* ---------------- character select page ---------------- */
const selSkins = JSON.parse(localStorage.getItem('ga.skins') || '{}'); // 每个角色记住上次选择的皮肤
function saveSelSkins() { localStorage.setItem('ga.skins', JSON.stringify(selSkins)); }

function updateMenuCharName() {
  const el = $('menu-char-name');
  if (el) el.textContent = CHARACTERS[selection.char].name + ' · ' + CHARACTERS[selection.char].subtitle;
}

function renderCharSelect() {
  const grid = $('char-grid');
  grid.innerHTML = '';
  CHARACTERS.forEach((c, i) => {
    const curSkin = selSkins[c.id] != null ? selSkins[c.id] : 0;
    const hasSkins = c.skins.length > 1;
    const card = document.createElement('button');
    card.className = 'char-card' + (i === selection.char ? ' active' : '');
    card.innerHTML = `
      <div class="cc-img"><img src="${c.skins[curSkin].file}" alt="" /></div>
      <div class="cc-name">${c.name}</div>
      <div class="cc-sub">${c.subtitle}</div>
      ${hasSkins ? `<div class="cc-skins">${c.skins.map((sk, j) => `<span class="cs-thumb${j === curSkin ? ' on' : ''}" data-j="${j}" title="${sk.name}"><img src="${sk.file}" alt="" /></span>`).join('')}</div>` : ''}
    `;
    card.onclick = (e) => {
      const th = e.target.closest('.cs-thumb');
      if (th) { // 皮肤选项：切换该角色的皮肤，不离开页面
        selSkins[c.id] = Number(th.dataset.j);
        saveSelSkins();
        renderCharSelect();
        return;
      }
      selection.char = i; // 选中角色：记住其皮肤并返回主菜单
      selection.skin = selSkins[c.id] != null ? selSkins[c.id] : 0;
      saveSelection();
      renderCharSelect();
      updateMenuCharName();
      show('menu');
    };
    grid.appendChild(card);
  });
}

function applyRoster(hostChar, hostSkin, guestChar, guestSkin) {
  const a = characterAt(hostChar, hostSkin);
  const b = guestChar === -1 ? null : characterAt(guestChar, guestSkin); // 木桩：无角色精灵（渲染层画立绘）
  state.sprites = [new CharacterSprite(a.skin.img), b ? new CharacterSprite(b.skin.img) : null];
}

function startMessage(net) {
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

function weaponsFor(charA, charB) {
  const wb = charB === -1 ? { type: 'none' } : CHARACTERS[charB]?.weapon; // 木桩：无武器
  return [CHARACTERS[charA]?.weapon, wb];
}

function startGame(hostChar, hostSkin, guestChar, guestSkin, opts) {
  applyRoster(hostChar, hostSkin, guestChar, guestSkin);
  state.weapons = weaponsFor(hostChar, guestChar);
  state.match = createMatch(Date.now() & 0xffff, state.weapons, opts);
  state.finished = false;
  state.acc = 0;
  state.snaps = [];
  state.renderer.camInit = false; // 重置镜头：新模式重新定位
  state.renderer.cricketCam = 0;  // 斗蛐蛐默认跟随CPU1
  document.querySelectorAll('#cam-ctrl button').forEach((x, i) => {
    x.style.color = i === 0 ? '#ffd27a' : '';
    x.style.borderColor = i === 0 ? '#ffd27a' : '';
  });
  const cc = $('cam-ctrl');
  if (cc) cc.style.display = state.mode === 'cricket' ? 'flex' : 'none';
  show('hud');
  startLoop();
}

/* ---------------- practice ---------------- */
function renderCodex() {
  const list = $('codex-list');
  list.innerHTML = '';
  CHARACTERS.forEach((c, i) => {
    const item = document.createElement('div');
    item.className = 'codex-item';
    const attack = c.codex && c.codex.attack ? c.codex.attack : '—';
    const ability = c.codex && c.codex.ability ? c.codex.ability : '无 E 技能';
    const ult = c.codex && c.codex.ult ? `<p><b>Q 大招</b>${c.codex.ult}</p>` : '';

    item.innerHTML = `
      <h3>${i + 1}. ${c.name}</h3>
      <div class="codex-sub">${c.subtitle} · HP <span class="codex-hp">${MAX_HP}</span></div>
      <p><b>普攻</b>${attack}</p>
      <p><b>E 技能</b>${ability}</p>${ult}`;
    list.appendChild(item);
  });
}

function openCpuPick() {
  state.pendingCpuChar = null;
  $('cpu-pick-title').textContent = '选择对手植物';
  const row = $('cpu-tabs');
  row.innerHTML = '';
  CHARACTERS.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = 'char-tab';
    b.textContent = c.name;
    b.onclick = () => showCpuDiff(i);
    row.appendChild(b);
  });
  const rnd = document.createElement('button');
  rnd.className = 'char-tab';
  rnd.textContent = '随机对手';
  rnd.onclick = () => showCpuDiff(Math.floor(Math.random() * CHARACTERS.length));
  row.appendChild(rnd);
  $('cpu-tabs').style.display = '';
  $('cpu-diff').style.display = 'none';
  show('cpu-pick');
}

function showCpuDiff(cpuChar) {
  state.pendingCpuChar = cpuChar;
  $('cpu-pick-title').textContent = '选择对手难度';
  $('cpu-tabs').style.display = 'none';
  const row = $('cpu-diff');
  row.innerHTML = '';
  [['普通', 'normal'], ['困难', 'hard'], ['炼狱', 'inferno']].forEach(([label, diff]) => {
    const b = document.createElement('button');
    b.className = 'char-tab';
    b.textContent = label;
    b.onclick = () => startPractice(state.pendingCpuChar, diff);
    row.appendChild(b);
  });
  row.style.display = '';
}

/* ---------------- 斗蛐蛐：CPU1 vs CPU2 ---------------- */
function openCricketPick() {
  state.cricketCfg = { c1: null, d1: null, c2: null, d2: null };
  cricketStep(0);
}

function cricketStep(step) {
  const cfg = state.cricketCfg;
  const row = $('cpu-tabs');
  const dRow = $('cpu-diff');
  row.innerHTML = '';
  dRow.innerHTML = '';
  const isPlantStep = step === 0 || step === 2;
  const who = step <= 1 ? 'CPU1' : 'CPU2';
  $('cpu-pick-title').textContent = '选择 ' + who + (isPlantStep ? ' 植物' : ' 难度');
  if (isPlantStep) {
    CHARACTERS.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'char-tab';
      b.textContent = c.name;
      b.onclick = () => { cfg['c' + (step === 0 ? 1 : 2)] = i; cricketStep(step + 1); };
      row.appendChild(b);
    });
    const rnd = document.createElement('button');
    rnd.className = 'char-tab';
    rnd.textContent = '随机';
    rnd.onclick = () => { cfg['c' + (step === 0 ? 1 : 2)] = Math.floor(Math.random() * CHARACTERS.length); cricketStep(step + 1); };
    row.appendChild(rnd);
    row.style.display = '';
    dRow.style.display = 'none';
  } else {
    [['普通', 'normal'], ['困难', 'hard'], ['炼狱', 'inferno']].forEach(([label, diff]) => {
      const b = document.createElement('button');
      b.className = 'char-tab';
      b.textContent = label;
      b.onclick = () => {
        cfg['d' + (step === 1 ? 1 : 2)] = diff;
        if (step === 3) startCricket(); // 最后一步：CPU2难度选完即开局
        else cricketStep(step + 1);
      };
      dRow.appendChild(b);
    });
    row.style.display = 'none';
    dRow.style.display = '';
  }
  show('cpu-pick');
}

function startCricket() {
  const { c1, d1, c2, d2 } = state.cricketCfg;
  show('menu');
  state.mode = 'cricket';
  state.localIndex = 0;
  const s1 = Math.floor(Math.random() * CHARACTERS[c1].skins.length); // 皮肤随机
  const s2 = Math.floor(Math.random() * CHARACTERS[c2].skins.length);
  $('name-p1').textContent = 'CPU1·' + CHARACTERS[c1].name;
  $('name-p2').textContent = 'CPU2·' + CHARACTERS[c2].name;
  $('room-badge').textContent = 'CRICKET';
  $('ping-badge').textContent = '-- ms';
  startGame(c1, s1, c2, s2);
  state.match.cpuDiffs = [d1, d2];
}

function startPractice(cpuChar, cpuDiff) {
  show('menu');
  state.mode = 'practice';
  state.localIndex = 0;
  if (!Number.isInteger(cpuChar)) cpuChar = Math.floor(Math.random() * CHARACTERS.length); // 未指定时随机
  if (cpuDiff !== 'normal' && cpuDiff !== 'inferno') cpuDiff = 'hard'; // 默认困难CPU（normal/困难/炼狱）
  const cpuSkin = Math.floor(Math.random() * CHARACTERS[cpuChar].skins.length); // 皮肤按该角色的皮肤数随机
  $('name-p1').textContent = 'YOU';
  $('name-p2').textContent = 'CPU·' + CHARACTERS[cpuChar].name; // 显示CPU随机到的植物
  $('room-badge').textContent = 'PRACTICE';
  $('ping-badge').textContent = '-- ms';
  startGame(selection.char, selection.skin, cpuChar, cpuSkin);
  state.match.cpuDiff = cpuDiff; // AI难度：normal=瞄准带±15°随机偏移，hard=精确瞄准
}

/* ---------------- 木桩模式 ---------------- */
function startDummy() {
  try {
    const back = $('btn-dummy-back');
    if (back) back.style.display = ''; // 木桩模式：显示返回菜单按钮
    show('menu');
    state.mode = 'dummy';
    state.localIndex = 0;
    $('name-p1').textContent = 'YOU';
    $('name-p2').textContent = '木桩·僵尸火红莲（无限血）';
    $('room-badge').textContent = 'DUMMY';
    $('ping-badge').textContent = '-- ms';
    startGame(selection.char, selection.skin, -1, 0, { dummy: true });
  } catch (err) {
    console.error('[dummy] 进入失败:', err);
    toast('进入木桩模式失败：' + (err && err.message ? err.message : err));
  }
}

/* ---------------- online ---------------- */
async function createRoom() {
  try {
    const net = new Net();
    const r = await net.createRoom('HOST', selection.char, selection.skin);
    state.net = net;
    state.mode = 'host';
    state.localIndex = 0;
    state.finished = false;
    state.snaps = [];
    state.fxAccum = []; // 待随快照发给房客的特效批次

    $('room-code').textContent = r.code;
    $('room-badge').textContent = 'ROOM ' + r.code;
    $('name-p1').textContent = 'YOU (HOST)';
    $('name-p2').textContent = 'RIVAL';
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
      $('lobby-status').textContent = '直连失败，已切换中继模式（延迟较高）';
      doStart();
    };
    net.onRelayError = (t) => toast(t);
    net.onMessage = (msg) => {
      if (msg.t === 'input') {
        state.remoteInput = {
          left: !!msg.left, right: !!msg.right, jump: !!msg.jump, shoot: !!msg.shoot,
          ability: !!msg.ability,
          q: !!msg.q,
          dodge: !!msg.dodge,
          mx: Number(msg.mx), my: Number(msg.my),
          mobile: !!msg.mobile, // 闪避方向判定用
        };
      }
      else if (msg.t === 'rematch') { resetForRematch(); net.send(startMessage(net)); }
    };
    net.onClose = () => {
      if (state.mode === 'host') { toast('对手已断开'); cleanupToMenu(); }
    };
    net.onPeerJoin = () => {
      $('lobby-status').textContent = '对手已加入，正在建立连接…';
    };
    await net.hostWaitForGuest(() => {
      $('lobby-status').textContent = '对手已加入，正在建立连接…';
    });
  } catch (e) {
    toast('创建房间失败：' + e.message);
  }
}

async function joinRoom() {
  const code = $('join-code').value.trim().toUpperCase();
  if (code.length !== 4) { toast('请输入 4 位房间码'); return; }
  try {
    const net = new Net();
    const r = await net.joinRoom(code, 'GUEST', selection.char, selection.skin);
    state.net = net;
    state.mode = 'guest';
    state.localIndex = 1;
    state.finished = false;
    state.snaps = [];
    state.match = createMatch(0);

    $('name-p1').textContent = 'RIVAL';
    $('name-p2').textContent = 'YOU (GUEST)';
    $('room-badge').textContent = 'ROOM ' + r.code;
    show('hud');
    $('hud-wait-text').textContent = '正在建立连接…';
    $('hud-wait').style.display = 'flex'; // 连接建立前不再显示空血条，明确等待状态

    net.onMessage = (msg) => {
      if (msg.t === 'start') {
        $('hud-wait').style.display = 'none';
        startGame(
          msg.hostChar ?? 0, msg.hostSkin ?? 0,
          msg.guestChar ?? selection.char, msg.guestSkin ?? selection.skin,
        );
      } else if (msg.t === 'snap') {
        const now = performance.now();
        const prev = state.snaps[state.snaps.length - 1];
        if (prev) {
          const d = now - prev.at;
          if (d > 0 && d < 120) state.snapIv = state.snapIv ? state.snapIv * 0.8 + d * 0.2 : d; // 平滑估计快照间隔
        }
        state.snaps.push({ s: msg, at: now });
        if (state.snaps.length > 60) state.snaps.shift();
        if (now - (state._hudSnapAt || 0) > 100) { state._hudSnapAt = now; updateHudFromSnap(msg); } // HUD 10Hz 足够，避免60Hz DOM写
      } else if (msg.t === 'fx') {
        // 房客播放房主同步的特效（毁灭菇爆炸/命中/枪口焰等）
        if (msg.list && msg.list.length) state.renderer.addFx(msg.list);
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
      $('hud-wait-text').textContent = '直连失败，已切换中继模式（延迟较高）';
      toast('直连失败，已切换中继模式（延迟较高）');
    };
    net.onRelayError = (t) => toast(t);
    net.onClose = () => {
      toast('连接已断开');
      cleanupToMenu();
    };
    await net.guestConnect();
    net.startPing(); // 中继模式下也要保活延迟测量（直连场景重复调用无副作用）
  } catch (e) {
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
  const back = $('btn-dummy-back');
  if (back) back.style.display = 'none'; // 返回按钮随对局结束隐藏
  cancelAnimationFrame(state.raf);
  state.net?.leave();
  state.net?.destroy();
  state.net = null;
  state.match = null;
  state.mode = null;
  state.snaps = [];
  const hw = $('hud-wait'); // 房客等待提示随对局结束一并隐藏
  if (hw) hw.style.display = 'none';
  state.sprites.forEach((s) => { if (s) { s.roll = 0; s.flash = 0; } }); // 木桩模式精灵槽为null，跳过
  state.renderer.clearIdle(); // 清掉画布上的对局残影
  const cc = $('cam-ctrl'); // 斗蛐蛐视角选择随对局结束一并隐藏，不残留到主菜单
  if (cc) cc.style.display = 'none';
  show('menu');
}

/* ---------------- boot ---------------- */
// 构建一致性守卫：HTML(meta) 与 main.js 的版本号不一致（SW旧缓存混搭）时，清SW与缓存并自愈刷新一次
(() => {
  const META_BUILD = document.querySelector('meta[name="build"]')?.content || '';
  const JS_BUILD = '20261214z6l';
  if (!META_BUILD || META_BUILD === JS_BUILD) return;
  let fixed = false;
  try { fixed = sessionStorage.getItem('build-fix') === JS_BUILD; } catch (e) {}
  if (fixed) return; // 已修复过仍不一致：放弃刷新避免死循环
  try { sessionStorage.setItem('build-fix', JS_BUILD); } catch (e) {}
  if (navigator.serviceWorker?.getRegistrations) navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
  if (window.caches?.keys) caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k))));
  location.reload();
})();

async function boot() {
  input.init();
  state.renderer = new Renderer($('game'));
  await loadAllCharacters();
  state.renderer.setBulletImage(await loadImage('/assets/ref/doombullet.png'), 1);
  state.renderer.setBulletImage(await loadImage('/assets/ref/doombullet_big.png'), 2);
  state.renderer.setBulletImage(await loadImage('/assets/ref/cherrybullet.png'), 3);
  state.renderer.setBulletImage(await loadImage('/assets/ref/cherrybullet.png'), 5); // 强化E巨型樱桃（200%绘制）
  state.renderer.setBulletImage(await loadImage('/assets/ref/peabullet.png'), 4); // 狙击豌豆弹
  state.renderer.setBulletImage(await loadImage('/assets/ref/sprucebullet.png'), 6); // 究极杉叶子弹（自转）
  state.renderer.setBulletImage(await loadImage('/assets/ref/starbullet.png'), 7); // 究极杨桃星弹
  state.renderer.setBulletImage(await loadImage('/assets/ref/starmeteor.png'), 8); // 杨桃流星（750px自转）
  state.renderer.dummyImg = await loadImage('/assets/ref/dummy.png'); // 木桩·僵尸火红莲立绘
  state.renderer.setBulletImage(await loadImage('/assets/ref/cattail-bullet.png'), 9); // 魔法猫尾草尖刺子弹
  state.renderer.setBulletImage(await loadImage('/assets/ref/cactusb.png'), 10); // 究极仙人掌水晶尖刺子弹
  state.renderer.droneImg = await loadImage('/assets/ref/cattail-fly.png'); // 僚机贴图
  state.renderer.setDoomBlastImage(await loadImage('/assets/fx/doom_blast.png')); // [毁灭菇爆炸]特效图（紫云高350px）
  state.renderer.lockImg = await loadImage('/assets/ref/crosshair.png'); // 狙击锁定准心
  state.renderer.heartImg = await loadImage('/assets/ref/accurate_heart.png'); // Q大招准心
  applyRoster(selection.char, selection.skin, selection.char === 0 ? 1 : 0, 0);
  renderCharSelect();
  updateMenuCharName();
  $('btn-charselect').addEventListener('click', () => { renderCharSelect(); show('char-select'); });
  $('btn-charselect-back').addEventListener('click', () => show('menu'));

  window.__game = state;
  window.__currentView = currentView; // 调试句柄：页面内可验证快照插值
  window.__input = input; // 调试/测试句柄
  window.addEventListener('pagehide', () => { state.net?.leave(); });
  // 禁用右键检查：屏蔽右键菜单与开发者工具快捷键（F12 / Ctrl+Shift+I/J/C / Ctrl+U）
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F12'
      || (e.ctrlKey && e.shiftKey && ['KeyI', 'KeyJ', 'KeyC'].includes(e.code))
      || (e.ctrlKey && e.code === 'KeyU')) {
      e.preventDefault();
    }
  });
  $('btn-practice').addEventListener('click', openCpuPick);
  $('btn-dummy').addEventListener('click', startDummy);
  $('btn-dummy-back').addEventListener('click', () => { if (state.mode === 'dummy') cleanupToMenu(); });
  $('btn-cricket').addEventListener('click', openCricketPick);
  // 斗蛐蛐镜头控制：跟随CPU1 / 跟随CPU2 / 自由移动（WASD）
  document.querySelectorAll('#cam-ctrl button').forEach((b) => {
    b.addEventListener('click', () => {
      const v = b.dataset.cam;
      state.renderer.cricketCam = v === 'free' ? 'free' : Number(v);
      document.querySelectorAll('#cam-ctrl button').forEach((x) => {
        x.style.color = '';
        x.style.borderColor = '';
      });
      b.style.color = '#ffd27a';
      b.style.borderColor = '#ffd27a';
    });
  });
  $('btn-cpu-back').addEventListener('click', () => show('menu'));
  $('btn-codex').addEventListener('click', () => { renderCodex(); show('codex'); });
  $('btn-codex-back').addEventListener('click', () => show('menu'));
  $('btn-create').addEventListener('click', createRoom);
  $('btn-join').addEventListener('click', joinRoom);
  $('join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinRoom(); });
  $('btn-copy').addEventListener('click', async () => {
    const code = $('room-code').textContent;
    try { await navigator.clipboard.writeText(code); toast('房间码已复制'); }
    catch (e) { toast('复制失败，请手动记录：' + code); }
  });
  $('btn-leave').addEventListener('click', cleanupToMenu);
  $('btn-menu').addEventListener('click', cleanupToMenu);
  $('btn-settings').addEventListener('click', () => show('settings'));
  $('btn-ctl-pc').addEventListener('click', () => setControls('pc'));
  $('btn-ctl-mobile').addEventListener('click', () => setControls('mobile'));
  $('btn-settings-back').addEventListener('click', () => show('menu'));
  setupTouch();
  $('btn-rematch').addEventListener('click', () => {
    if (state.mode === 'host') { resetForRematch(); state.net.send(startMessage(state.net)); }
    else if (state.mode === 'guest') { state.net.send({ t: 'rematch' }); toast('等待房主开始…'); }
    else if (state.mode === 'practice') { resetForRematch(); }
    else if (state.mode === 'dummy') { startDummy(); }
    else if (state.mode === 'cricket' && state.cricketCfg) { startCricket(); }
  });
}

setControls(controls.mode);
updateStageScale();
boot();

// 菜单右下角版本徽标：便于核对当前实际运行的版本（随每次发版 bump）
{
  const v = '20261214z6l';
  const el = document.createElement('div');
  el.id = 'ver-badge';
  el.textContent = 'v' + v;
  el.style.cssText = 'position:fixed;right:10px;bottom:8px;font:600 11px/1 ui-monospace,monospace;color:#5a6678;z-index:50;pointer-events:none;letter-spacing:.5px';
  document.body.appendChild(el);
}

/* PWA：注册 Service Worker（静态资源离线缓存；http/https 环境下生效）
 * 升级机制：新SW安装完成并接管页面（controllerchange）后自动刷新一次，
 * 确保同源旧缓存立即切换到新版本（会话内只刷一次，避免死循环） */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    let reloaded = false;
    try { reloaded = sessionStorage.getItem('sw-claimed') === '1'; } catch (e) {}
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return;
      try { sessionStorage.setItem('sw-claimed', '1'); } catch (e) {}
      location.reload(); // 新SW接管：自动刷新一次以加载新资源
    });
  });
}
