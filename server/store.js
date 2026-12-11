/**
 * Storage adapters: in-memory (dev / single instance) and Upstash Redis REST (prod).
 * Upstash 通过官方 SDK @upstash/redis 访问（不再手写 REST 调用）。
 * Turso (libSQL) is used for match history when configured.
 */

import { Redis } from '@upstash/redis';

const CODE_TTL = 60 * 10; // seconds

export function createStore() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return new UpstashStore(url, token);
  return new MemoryStore();
}

/** 是否跨实例共享：Vercel 多实例环境下内存存储不共享，联机必须用 Upstash */
export function storeIsShared() {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

/* ------------------------------ memory ------------------------------ */
export class MemoryStore {
  constructor() {
    this.rooms = new Map();
    this.shared = false; // 仅单进程有效（本地开发）
  }

  async createRoom(code, hostToken, hostName, hostChar = 0, hostSkin = 0) {
    this.sweep();
    const room = {
      code, host: hostToken, hostName, hostChar, hostSkin,
      guest: null, guestName: null, guestChar: null, guestSkin: null,
      signals: [], seq: 0,
      createdAt: Date.now(),
    };
    this.rooms.set(code, room);
    return this.publicRoom(room);
  }

  async getRoom(code) {
    this.sweep();
    const room = this.rooms.get(code);
    return room ? this.publicRoom(room) : null;
  }

  async joinRoom(code, guestToken, guestName, guestChar = 0, guestSkin = 0) {
    const room = this.rooms.get(code);
    if (!room) return { error: '房间不存在' };
    if (room.guest) return { error: '房间已满' };
    room.guest = guestToken;
    room.guestName = guestName;
    room.guestChar = guestChar;
    room.guestSkin = guestSkin;
    return this.publicRoom(room);
  }

  async leaveRoom(code, token) {
    const room = this.rooms.get(code);
    if (!room) return { ok: true };
    if (room.host === token) { this.rooms.delete(code); return { ok: true, deleted: true }; }
    if (room.guest === token) {
      room.guest = null; room.guestName = null; room.guestChar = null; room.guestSkin = null;
      return { ok: true };
    }
    return { ok: true };
  }

  async addSignal(code, from, to, msg) {
    const room = this.rooms.get(code);
    if (!room) return { error: '房间不存在' };
    room.seq += 1;
    room.signals.push({ seq: room.seq, from, to, msg });
    if (room.signals.length > 200) room.signals.shift();
    return { ok: true, seq: room.seq };
  }

  async listSignals(code) {
    const room = this.rooms.get(code);
    return room ? room.signals : [];
  }

  async saveMatch(match) {
    if (!process.env.TURSO_DATABASE_URL) return { ok: false, reason: 'no-turso' };
    const { createClient } = await import('@libsql/client');
    const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
    await db.executeMultiple(`CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY, room_code TEXT, host_name TEXT, guest_name TEXT,
      host_score INTEGER, guest_score INTEGER, winner INTEGER,
      duration_s INTEGER, created_at TEXT
    )`);
    await db.execute({
      sql: `INSERT INTO matches (id, room_code, host_name, guest_name, host_score, guest_score, winner, duration_s, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [match.id, match.roomCode, match.hostName, match.guestName, match.hostScore, match.guestScore,
        match.winner, match.durationS, new Date().toISOString()],
    });
    return { ok: true };
  }

  sweep() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (now - room.createdAt > CODE_TTL * 1000) this.rooms.delete(code);
    }
  }

  publicRoom(room) {
    return {
      code: room.code, host: room.host, hostName: room.hostName,
      hostChar: room.hostChar ?? 0, hostSkin: room.hostSkin ?? 0,
      guest: room.guest, guestName: room.guestName,
      guestChar: room.guestChar ?? null, guestSkin: room.guestSkin ?? null,
      createdAt: room.createdAt,
    };
  }
}

/* ------------------------------ upstash ------------------------------ */
/** 基于官方 @upstash/redis SDK 的存储实现（REST，兼容边缘/无服务器环境） */
class UpstashStore {
  constructor(url, token) {
    this.redis = new Redis({ url, token });
    this.shared = true; // 跨实例共享（Vercel 等多实例环境）
  }

  parseRoom(raw) {
    try {
      const room = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return room && room.code ? room : null;
    } catch (e) { return null; }
  }

  key(code) { return `ga:room:${code}`; }
  sigKey(code) { return `ga:room:${code}:sig`; }

  async createRoom(code, hostToken, hostName, hostChar = 0, hostSkin = 0) {
    const room = {
      code, host: hostToken, hostName, hostChar, hostSkin,
      guest: null, guestName: null, guestChar: null, guestSkin: null, seq: 0,
      createdAt: Date.now(),
    };
    await this.redis.set(this.key(code), JSON.stringify(room), { ex: CODE_TTL });
    return this.publicRoom(room);
  }

  async getRoom(code) {
    const room = this.parseRoom(await this.redis.get(this.key(code)));
    return room ? this.publicRoom(room) : null;
  }

  async joinRoom(code, guestToken, guestName, guestChar = 0, guestSkin = 0) {
    const room = this.parseRoom(await this.redis.get(this.key(code)));
    if (!room) return { error: '房间不存在' };
    if (room.guest) return { error: '房间已满' };
    room.guest = guestToken;
    room.guestName = guestName;
    room.guestChar = guestChar;
    room.guestSkin = guestSkin;
    await this.redis.set(this.key(code), JSON.stringify(room), { ex: CODE_TTL });
    return this.publicRoom(room);
  }

  async leaveRoom(code, token) {
    const room = this.parseRoom(await this.redis.get(this.key(code)));
    if (!room) return { ok: true };
    if (room.host === token) { await this.redis.del(this.key(code)); return { ok: true, deleted: true }; }
    if (room.guest === token) {
      room.guest = null; room.guestName = null; room.guestChar = null; room.guestSkin = null;
      await this.redis.set(this.key(code), JSON.stringify(room), { ex: CODE_TTL });
    }
    return { ok: true };
  }

  async addSignal(code, from, to, msg) {
    const seq = await this.redis.incr(`${this.key(code)}:seq`);
    const p = this.redis.pipeline();
    p.rpush(this.sigKey(code), JSON.stringify({ seq, from, to, msg }));
    p.ltrim(this.sigKey(code), -200, -1);            // 与内存版一致，只保留最近200条
    p.expire(this.sigKey(code), CODE_TTL);
    p.expire(this.key(code), CODE_TTL);               // 信令期间刷新房间TTL，对局中不失效
    p.expire(`${this.key(code)}:seq`, CODE_TTL);
    await p.exec();
    return { ok: true, seq };
  }

  async listSignals(code) {
    const raw = await this.redis.lrange(this.sigKey(code), 0, -1);
    return (raw || []).map((s) => (typeof s === 'string' ? JSON.parse(s) : s));
  }

  async saveMatch(match) {
    if (!process.env.TURSO_DATABASE_URL) return { ok: false, reason: 'no-turso' };
    const { createClient } = await import('@libsql/client');
    const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
    await db.executeMultiple(`CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY, room_code TEXT, host_name TEXT, guest_name TEXT,
      host_score INTEGER, guest_score INTEGER, winner INTEGER,
      duration_s INTEGER, created_at TEXT
    )`);
    await db.execute({
      sql: `INSERT INTO matches (id, room_code, host_name, guest_name, host_score, guest_score, winner, duration_s, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [match.id, match.roomCode, match.hostName, match.guestName, match.hostScore, match.guestScore,
        match.winner, match.durationS, new Date().toISOString()],
    });
    return { ok: true };
  }

  publicRoom(room) {
    return {
      code: room.code, host: room.host, hostName: room.hostName,
      hostChar: room.hostChar ?? 0, hostSkin: room.hostSkin ?? 0,
      guest: room.guest, guestName: room.guestName,
      guestChar: room.guestChar ?? null, guestSkin: room.guestSkin ?? null,
      createdAt: room.createdAt,
    };
  }
}
