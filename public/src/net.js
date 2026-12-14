/** Room signalling + HTTP relay game loops（纯中继模式）.
 *
 * 安全说明：联机不再建立 WebRTC P2P 直连（原实现前 8 秒尝试直连）。
 * 全部游戏消息经服务器 /api/room/signal 转发：双方只持有服务端签发的房间令牌，
 * Upstash 凭据始终留在服务端环境变量中，绝不经过任何 P2P 通道下发。
 * 顺带消除了 P2P 场景下的 IP 暴露与公共 TURN 凭据依赖。
 */

export class Net {
  constructor() {
    this.code = null;
    this.token = null;
    this.role = null;
    this.peer = null;
    this.since = 0;
    this.pollTimer = null;
    this.stateTimer = null;
    this.onOpen = null;
    this.onMessage = null;
    this.onClose = null;
    this.onPeerJoin = null;
    this.onRelay = null;      // 中继模式启动时触发（纯中继：开局即触发）
    this.onRelayError = null; // 中继持续失败提示
    this.ping = 0;
    this.tx = 0;
    this.rx = 0;
    this.lastRx = null;
    // 中继模式：游戏消息经 HTTP 信令通道合并转发
    this.relayMode = false;
    this.relayTimer = null;
    this.relayErrs = 0;
    this.inputResend = 0;
    this.rLast = { input: null, inputKey: '', snap: null, snapKey: '', pingMsg: null, fx: null };
  }

  async api(path, opts) {
    const res = await fetch(path, {
      headers: { 'content-type': 'application/json' },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || res.statusText);
    return data;
  }

  async createRoom(name, char = 0, skin = 0) {
    const r = await this.api('/api/room/create', { method: 'POST', body: JSON.stringify({ name, char, skin }) });
    this.code = r.code;
    this.token = r.token;
    this.role = 'host';
    return r;
  }

  async joinRoom(code, name, char = 0, skin = 0) {
    const r = await this.api('/api/room/join', { method: 'POST', body: JSON.stringify({ code, name, char, skin }) });
    this.code = r.code;
    this.token = r.token;
    this.role = 'guest';
    this.peer = r.host;
    return r;
  }

  async roomState() {
    return this.api(`/api/room/state?code=${encodeURIComponent(this.code)}`);
  }

  async leave() {
    if (!this.code || !this.token) return;
    try {
      await fetch('/api/room/leave', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: this.code, token: this.token }),
        keepalive: true,
      });
    } catch (e) { /* best effort */ }
  }

  async sendSignal(to, msg) {
    return this.api('/api/room/signal', {
      method: 'POST',
      body: JSON.stringify({ code: this.code, from: this.token, to, msg }),
    });
  }

  async pollSignals() {
    const r = await this.api(
      `/api/room/signal?code=${encodeURIComponent(this.code)}&client=${encodeURIComponent(this.token)}&since=${this.since}`,
    );
    for (const m of r.msgs || []) {
      this.since = Math.max(this.since, m.seq);
      this.handleSignal(m.msg);
    }
    return r;
  }

  handleSignal(msg) {
    if (!msg) return;
    if (msg.t === 'g') {
      // 中继模式下的游戏消息（与原数据通道同构）：支持单条或合并数组；ping/pong 在此就地处理
      const list = Array.isArray(msg.d) ? msg.d : msg.d ? [msg.d] : [];
      for (const d of list) {
        if (d.t === 'ping') { this.send({ t: 'pong', id: d.id }); continue; }
        if (d.t === 'pong') { this.ping = Math.round(performance.now() - d.id); continue; }
        this.rx++;
        this.lastRx = d.t;
        this.onMessage?.(d);
      }
    }
    // 旧版本的 offer/answer/ice 信令不再处理：纯中继模式下不会产生，也不需要 WebRTC
  }

  async hostWaitForGuest(onJoin) {
    const tick = async () => {
      try {
        const st = await this.roomState();
        if (st.guest) {
          this.peer = st.guest;
          this.peerInfo = st;
          onJoin?.(st);
          await this.startHost();
          return;
        }
      } catch (e) { /* keep waiting */ }
      this.stateTimer = setTimeout(tick, 900);
    };
    tick();
  }

  async startHost() {
    this.enableRelay(); // 纯中继：开局即经服务器转发，不建立 P2P 直连
    this.startPolling();
    this.onOpen?.();    // 中继即刻可用：触发开局流程
  }

  async guestConnect() {
    this.enableRelay();
    this.startPolling();
    this.onOpen?.();
  }

  /* ------------ HTTP 中继（经信令服务器转发游戏消息） ------------ */

  enableRelay() {
    if (this.relayMode) return;
    console.log('[net] relay mode', this.role);
    this.relayMode = true;
    this.relayErrs = 0;
    this.flush();
    this.relayTimer = setInterval(() => this.flush(), 200); // 200ms 合并发送一次，控制服务端指令量
    this.onRelay?.();
  }

  stopRelay() {
    clearInterval(this.relayTimer);
    clearInterval(this.pingTimer);
    this.pingTimer = null;
    this.inputResend = 0;
    this.relayTimer = null;
    this.rLast = { input: null, inputKey: '', snap: null, snapKey: '', pingMsg: null, fx: null };
  }

  flush() {
    if (!this.relayMode) return;
    const r = this.rLast;
    const batch = []; // 每拍最多一次 HTTP POST：输入+快照+ping 合并为一个信令，降低服务端指令量
    if (r.input) {
      const k = JSON.stringify(r.input);
      if (k !== r.inputKey || ++this.inputResend >= 5) { // 未变化也每约1秒兜底重发（防丢失导致按键卡死）
        r.inputKey = k; this.inputResend = 0; batch.push(r.input);
      }
    }
    if (r.snap) {
      const k = r.snap.tick ?? 0;
      if (k !== r.snapKey) { r.snapKey = k; batch.push(r.snap); }
    }
    if (r.pingMsg) { batch.push(r.pingMsg); r.pingMsg = null; }
    if (r.fx) { batch.push(r.fx); r.fx = null; }
    if (batch.length === 1) this.sendRelayNow({ t: 'g', d: batch[0] });
    else if (batch.length > 1) this.sendRelayNow({ t: 'g', d: batch });
  }

  sendRelayNow(msg) {
    this.tx++;
    this.sendSignal(this.peer, msg).catch((e) => {
      this.relayErrs++;
      if (this.relayErrs === 12) this.onRelayError?.('中继发送持续失败，请检查网络或稍后重试');
    });
  }

  startPolling() {
    const loop = async () => {
      try { await this.pollSignals(); } catch (e) { /* retry */ }
      this.pollTimer = setTimeout(loop, 350);
    };
    loop();
  }

  send(msg) {
    if (!this.relayMode) return;
    // 中继模式：高频消息（输入/快照/ping）只保留最新一份，按节拍合并发送；其余立即转发
    const r = this.rLast;
    if (msg.t === 'input') {
      // 新按下沿（点按攻击/跳/闪避/技能/方向）立即转发：避免合并窗口内按下+松开被去重吞掉
      // （松开沿走正常节拍：房主侧按住至松开，仿真边沿只触发一次，行为与本地一致）
      const ACTION_BITS = ['left', 'right', 'jump', 'shoot', 'dodge', 'ability', 'q'];
      const prev = r.input;
      const newPress = ACTION_BITS.some((k) => msg[k] && !(prev && prev[k]));
      r.input = msg;
      if (newPress) this.flush();
      return;
    }
    else if (msg.t === 'snap') r.snap = msg;
    else if (msg.t === 'fx') r.fx = msg;
    else if (msg.t === 'ping' || msg.t === 'pong') r.pingMsg = msg;
    else this.sendRelayNow({ t: 'g', d: msg }); // 必须包 g 信封，否则对端 handleSignal 会静默丢弃
  }

  startPing() {
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (this.relayMode) this.send({ t: 'ping', id: performance.now() });
    }, 2000);
  }

  destroy() {
    clearTimeout(this.pollTimer);
    clearTimeout(this.stateTimer);
    this.stopRelay();
  }
}
