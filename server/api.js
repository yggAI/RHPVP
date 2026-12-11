/** Shared HTTP API: used by both the local dev server and Vercel functions. */
import { createStore, storeIsShared } from './store.js';
import { randomUUID } from 'node:crypto';

const store = createStore();
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += ALPHABET[(Math.random() * ALPHABET.length) | 0];
  return s;
}

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch (e) { return {}; }
}

const MISSING_SHARED_MSG = 'Vercel 函数多实例运行、内存不共享：联机需要在项目环境变量配置 UPSTASH_REDIS_REST_URL 与 UPSTASH_REDIS_REST_TOKEN（Upstash Redis 免费），配置后重新部署';

/** Vercel 等多实例环境必须使用共享存储，否则房间与信令会随机失效——直接给出明确报错而不是悄悄失败 */
function requireSharedStore(res) {
  if (storeIsShared() || !process.env.VERCEL) return true;
  json(res, 503, { error: MISSING_SHARED_MSG });
  return false;
}

export async function handle(req, res, pathname) {
  const url = new URL(pathname, 'http://localhost');
  const path = url.pathname;
  const method = (req.method || 'GET').toUpperCase();

  try {
    if (path === '/api/room/create' && method === 'POST' && !requireSharedStore(res)) return;
    if (path === '/api/room/join' && method === 'POST' && !requireSharedStore(res)) return;
    if (path === '/api/room/create' && method === 'POST') {
      const body = await readBody(req);
      const name = String(body.name || 'PLAYER').slice(0, 16);
      const code = newCode();
      const token = randomUUID();
      const room = await store.createRoom(code, token, name, Number(body.char || 0), Number(body.skin || 0));
      return json(res, 200, { code, token, role: 'host', room });
    }

    if (path === '/api/room/join' && method === 'POST') {
      const body = await readBody(req);
      const code = String(body.code || '').toUpperCase().trim();
      const name = String(body.name || 'PLAYER').slice(0, 16);
      if (!code) return json(res, 400, { error: '缺少房间码' });
      const token = randomUUID();
      const room = await store.joinRoom(code, token, name, Number(body.char || 0), Number(body.skin || 0));
      if (room.error) return json(res, 404, room);
      return json(res, 200, { code, token, role: 'guest', host: room.host, room });
    }

    if (path === '/api/room/leave' && method === 'POST') {
      const body = await readBody(req);
      const code = String(body.code || '').toUpperCase().trim();
      await store.leaveRoom(code, String(body.token || ''));
      return json(res, 200, { ok: true });
    }

    if (path === '/api/room/state' && method === 'GET') {
      const code = String(url.searchParams.get('code') || '').toUpperCase().trim();
      if (!code) return json(res, 400, { error: '缺少房间码' });
      const room = await store.getRoom(code);
      if (!room) return json(res, 404, { error: '房间不存在' });
      return json(res, 200, room);
    }

    if (path === '/api/room/signal' && method === 'POST') {
      const body = await readBody(req);
      const code = String(body.code || '').toUpperCase().trim();
      const { from, to, msg } = body;
      if (!code || !from || !to || !msg) return json(res, 400, { error: '参数不完整' });
      const r = await store.addSignal(code, from, to, msg);
      if (r.error) return json(res, 404, r);
      return json(res, 200, { ok: true, seq: r.seq });
    }

    if (path === '/api/room/signal' && method === 'GET') {
      const code = String(url.searchParams.get('code') || '').toUpperCase().trim();
      const client = String(url.searchParams.get('client') || '');
      const since = Number(url.searchParams.get('since') || 0);
      if (!code) return json(res, 400, { error: '缺少房间码' });
      const all = await store.listSignals(code);
      const msgs = all.filter((m) => m.to === client && m.seq > since);
      return json(res, 200, { msgs });
    }

    if (path === '/api/match/history' && method === 'POST') {
      const body = await readBody(req);
      const id = randomUUID();
      await store.saveMatch({
        id,
        roomCode: String(body.roomCode || ''),
        hostName: String(body.hostName || ''),
        guestName: String(body.guestName || ''),
        hostScore: Number(body.hostScore || 0),
        guestScore: Number(body.guestScore || 0),
        winner: Number(body.winner ?? -1),
        durationS: Number(body.durationS || 0),
      });
      return json(res, 200, { ok: true, id });
    }

    if (path === '/api/health') {
      const shared = storeIsShared();
      return json(res, 200, {
        ok: true,
        store: shared ? 'upstash' : 'memory',
        shared,
        vercel: Boolean(process.env.VERCEL),
        warning: !shared && process.env.VERCEL ? MISSING_SHARED_MSG : undefined,
      });
    }

    return json(res, 404, { error: 'not found' });
  } catch (err) {
    console.error('[api]', err);
    return json(res, 500, { error: '服务器开小差了' });
  }
}
