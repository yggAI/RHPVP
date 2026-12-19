/** Room signalling + WebRTC data channel + HTTP relay fallback（直连优先，失败切中继）.
 *
 * 安全边界（实测核对）：Upstash 凭据只在服务端环境变量中，任何 API 响应与 P2P 通道都不携带；
 * 直连暴露的仅是双方 IP（P2P 固有）。中继兜底经 /api/room/signal 转发游戏消息。
 */

const RTC_CFG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }, // 必须带 stun: 前缀，否则 RTCPeerConnection 构造直接抛错，联机完全不可用
    // 公共 TURN 中继：跨网络 / 对称 NAT（手机蜂窝网络等）下 P2P 直连失败时的兜底路径
    { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
  ],
  iceCandidatePoolSize: 4,
};

const HAS_RTC = typeof RTCPeerConnection !== 'undefined'; // Node 测试环境无 RTC：直接中继

export interface RoomInfo {
  code: string; host: string; hostName: string; hostChar: number; hostSkin: number;
  guest: string | null; guestName: string | null; guestChar: number | null; guestSkin: number | null;
  createdAt: number;
}

export interface SignalMsg { seq: number; from: string; to: string; msg: any }

export class Net {
  [key: string]: any;
  constructor() {
    this.code = null;
    this.token = null;
    this.role = null;
    this.peer = null;
    this.pc = null;
    this.dc = null;
    this.since = 0;
    this.pollTimer = null;
    this.stateTimer = null;
    this.onOpen = null;
    this.onMessage = null;
    this.onClose = null;
    this.onPeerJoin = null;
    this.onRelay = null; // 直连失败切换中继模式时触发
    this.ping = 0;
    this.tx = 0;
    this.rx = 0;
    this.lastRx = null;
    // ICE 候选缓冲：远端描述就绪前到达的候选先缓存，避免被静默丢弃（跨网络致命）
    this.pendingIce = [];
    this.remoteSet = false;
    // 中继兜底：直连超时后经由 HTTP 信令通道转发游戏消息
    this.relayMode = false;
    this.relayTimer = null;
    this.relayArmTimer = null;
    this.pingTimer = null;
    this.inputResend = 0;
    this.dcOpen = false;
    this.rLast = { input: null, inputKey: '', snap: null, snapKey: '', pingMsg: null, fx: null };
  }

  async api(path: string, opts?: RequestInit) {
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

  /** 采用已创建/已加入的房间：创建与加入的 POST 请求在菜单页完成，
   * code/token 经 URL 查询参数传入 /play 页面后由此接入后续信令流程。
   */
  adopt(code: string, token: string, role: 'host' | 'guest') {
    this.code = code;
    this.token = token;
    this.role = role;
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
    console.log('[signal]', this.role, msg.t, msg.candidate ? 'candidate' : '');
    if (msg.t === 'g') {
      // 中继模式下的游戏消息（与数据通道同构）：支持单条或合并数组；ping/pong 在此就地处理
      const list = Array.isArray(msg.d) ? msg.d : msg.d ? [msg.d] : [];
      for (const d of list) {
        if (d.t === 'ping') { this.send({ t: 'pong', id: d.id }); continue; }
        if (d.t === 'pong') { this.ping = Math.round(performance.now() - d.id); continue; }
        this.rx++;
        this.lastRx = d.t;
        this.onMessage?.(d);
      }
    } else if (msg.t === 'offer' && this.role === 'guest') {
      this.acceptOffer(msg.sdp);
    } else if (msg.t === 'answer' && this.role === 'host') {
      this.pc.setRemoteDescription(msg.sdp)
        .then(() => { this.remoteSet = true; this.flushIce(); })
        .catch(() => {});
    } else if (msg.t === 'ice') {
      if (this.pc && this.remoteSet) this.pc.addIceCandidate(msg.candidate).catch(() => {});
      else if (this.pc) this.pendingIce.push(msg.candidate); // 远端描述未就绪，先缓存
    }
  }

  flushIce() {
    const list = this.pendingIce;
    this.pendingIce = [];
    for (const c of list) this.pc?.addIceCandidate(c).catch(() => {});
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
    if (HAS_RTC) {
      this.pc = new RTCPeerConnection(RTC_CFG);
      this.pc.oniceconnectionstatechange = () => console.log('[rtc] host ice', this.pc.iceConnectionState);
      this.pc.onconnectionstatechange = () => console.log('[rtc] host conn', this.pc.connectionState);
      this.dc = this.pc.createDataChannel('game', { ordered: true });
      this.wireChannel();
      this.pc.onicecandidate = (e) => {
        if (e.candidate) this.sendSignal(this.peer, { t: 'ice', candidate: e.candidate }).catch(() => {});
      };
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      await this.sendSignal(this.peer, { t: 'offer', sdp: this.pc.localDescription });
      this.startPolling();
      this.armRelay(); // 直连迟迟未建立时启用 HTTP 中继兜底
    } else {
      this.enableRelay(); // 无 RTC 环境（Node 测试）：直接中继
      this.startPolling();
      this.onOpen?.();
    }
  }

  async guestConnect() {
    if (HAS_RTC) {
      this.pc = new RTCPeerConnection(RTC_CFG);
      this.pc.oniceconnectionstatechange = () => console.log('[rtc] guest ice', this.pc.iceConnectionState);
      this.pc.onconnectionstatechange = () => console.log('[rtc] guest conn', this.pc.connectionState);
      this.pc.ondatachannel = (e) => {
        this.dc = e.channel;
        this.wireChannel();
      };
      this.pc.onicecandidate = (e) => {
        if (e.candidate) this.sendSignal(this.peer, { t: 'ice', candidate: e.candidate }).catch(() => {});
      };
      this.startPolling();
      this.armRelay();
    } else {
      this.enableRelay();
      this.startPolling();
      this.onOpen?.();
    }
  }

  async acceptOffer(sdp) {
    console.log('[rtc] accepting offer');
    await this.pc.setRemoteDescription(sdp);
    this.remoteSet = true;
    this.flushIce();
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    await this.sendSignal(this.peer, { t: 'answer', sdp: this.pc.localDescription });
  }

  /* ------------ HTTP 中继兜底（直连失败时经信令服务器转发游戏消息） ------------ */

  armRelay(delayMs = 8000) {
    if (this.relayMode) return;
    clearTimeout(this.relayArmTimer);
    this.relayArmTimer = setTimeout(() => {
      if (!this.dcOpen) this.enableRelay();
    }, delayMs);
  }

  enableRelay() {
    if (this.relayMode || this.dcOpen) return;
    console.log('[net] relay mode on', this.role);
    this.relayMode = true;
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
    if (!this.relayMode || this.dcOpen) return;
    const r = this.rLast;
    const batch: any[] = []; // 每拍最多一次 HTTP POST：输入+快照+ping 合并为一个信令，降低服务端指令量
    if (r.input) {
      const k = JSON.stringify(r.input);
      if (k !== r.inputKey || ++this.inputResend >= 5) { // 未变化也每约1秒兜底重发（防丢失导致按键卡死）
        r.inputKey = k;
        this.inputResend = 0;
        batch.push(r.input);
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
      this.relayErrs = (this.relayErrs || 0) + 1;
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

  wireChannel() {
    this.dc.onopen = () => {
      console.log('[rtc] datachannel open', this.role);
      this.dcOpen = true;
      this.stopRelay(); // 直连已恢复，停用 HTTP 中继
      this.onOpen?.();
    };
    this.dc.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.t === 'ping') {
          this.send({ t: 'pong', id: msg.id });
          return;
        }
        if (msg.t === 'pong') {
          this.ping = Math.round(performance.now() - msg.id);
          return;
        }
        this.rx++;
        this.lastRx = msg.t;
        this.onMessage?.(msg);
      } catch (err) { /* ignore malformed */ }
    };
    this.dc.onclose = () => { console.log('[rtc] datachannel closed', this.role); this.onClose?.(); };
    this.dc.onerror = (e) => { console.log('[rtc] datachannel error', this.role, e); this.onClose?.(); };
  }

  send(msg) {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(msg));
      this.tx++;
      return;
    }
    if (this.relayMode) {
      // 中继模式：高频消息（输入/快照/ping）只保留最新一份，按节拍合并发送；其余立即转发
      const r = this.rLast;
      if (msg.t === 'input') {
        // 新按下沿（点按攻击/跳/闪避/技能/方向）立即转发：避免合并窗口内按下+松开被去重吞掉
        // （松开沿走正常节拍：对端按住至松开，仿真边沿只触发一次，行为与本地一致）
        const ACTION_BITS = ['left', 'right', 'jump', 'shoot', 'dodge', 'ability', 'q'];
        const prev = r.input;
        const newPress = ACTION_BITS.some((k) => msg[k] && !(prev && prev[k]));
        r.input = msg;
        if (newPress) this.flush();
        return;
      }
      if (msg.t === 'snap') r.snap = msg;
      else if (msg.t === 'fx') r.fx = msg;
      else if (msg.t === 'ping' || msg.t === 'pong') r.pingMsg = msg;
      else this.sendRelayNow({ t: 'g', d: msg }); // 必须包 g 信封，否则对端 handleSignal 会静默丢弃
    }
  }

  startPing() {
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (this.dcOpen || this.relayMode) this.send({ t: 'ping', id: performance.now() });
    }, 2000);
  }

  destroy() {
    clearTimeout(this.pollTimer);
    clearTimeout(this.stateTimer);
    clearTimeout(this.relayArmTimer);
    this.stopRelay();
    try { this.dc?.close(); } catch (e) {}
    try { this.pc?.close(); } catch (e) {}
  }
}
