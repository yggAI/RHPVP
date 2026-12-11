/** Room signalling + WebRTC data channel + host/guest game loops. */

const RTC_CFG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export class Net {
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
    this.ping = 0;
    this.tx = 0;
    this.rx = 0;
    this.lastRx = null;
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
    console.log('[signal]', this.role, msg.t, msg.candidate ? 'candidate' : '');
    if (msg.t === 'offer' && this.role === 'guest') {
      this.acceptOffer(msg.sdp);
    } else if (msg.t === 'answer' && this.role === 'host') {
      this.pc.setRemoteDescription(msg.sdp).catch(() => {});
    } else if (msg.t === 'ice') {
      this.pc?.addIceCandidate(msg.candidate).catch(() => {});
    }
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
  }

  async guestConnect() {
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
  }

  async acceptOffer(sdp) {
    console.log('[rtc] accepting offer');
    await this.pc.setRemoteDescription(sdp);
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    await this.sendSignal(this.peer, { t: 'answer', sdp: this.pc.localDescription });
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
    }
  }

  startPing() {
    setInterval(() => {
      if (this.dc?.readyState === 'open') this.send({ t: 'ping', id: performance.now() });
    }, 2000);
  }

  destroy() {
    clearTimeout(this.pollTimer);
    clearTimeout(this.stateTimer);
    try { this.dc?.close(); } catch (e) {}
    try { this.pc?.close(); } catch (e) {}
  }
}
