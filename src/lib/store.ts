/** 房间存储适配层：内存（本地开发/单实例）+ Upstash Redis REST（多实例生产）。
 * Upstash 凭据只从服务端环境变量读取，任何 API 响应都不携带（安全边界，实测核对过）。
 * 注：按需求已移除 Turso (libSQL) 数据持久化能力（原战绩入库功能一并移除）。
 */

import { Redis } from '@upstash/redis';
import { constants } from './constants';

const CODE_TTL = constants.net.roomTtlSec; // seconds（创建/加入/信令均刷新）

export interface Room {
  [key: string]: any;
  code: string; host: string; hostName: string; hostChar: number; hostSkin: number;
  guest: string | null; guestName: string | null; guestChar: number | null; guestSkin: number | null;
  seq?: number; signals?: SignalRow[]; createdAt: number;
}

export interface SignalRow { seq: number; from: string; to: string; msg: any }

export interface Store {
  shared: boolean;
  createRoom(code: string, hostToken: string, hostName: string, hostChar?: number, hostSkin?: number): Promise<Room>;
  getRoom(code: string): Promise<Room | null>;
  joinRoom(code: string, guestToken: string, guestName: string, guestChar?: number, guestSkin?: number): Promise<Room | { error: string }>;
  leaveRoom(code: string, token: string): Promise<{ ok: boolean; deleted?: boolean }>;
  addSignal(code: string, from: string, to: string, msg: any): Promise<{ ok: boolean; seq: number } | { error: string }>;
  listSignals(code: string): Promise<SignalRow[]>;
}

export function createStore(): Store {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return new UpstashStore(url, token);
  return new MemoryStore();
}

/** 是否跨实例共享：Vercel 多实例环境下内存存储不共享，联机必须用 Upstash */
export function storeIsShared(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

function publicRoom(room: Room): Room {
  return {
    code: room.code, host: room.host, hostName: room.hostName,
    hostChar: room.hostChar ?? 0, hostSkin: room.hostSkin ?? 0,
    guest: room.guest, guestName: room.guestName,
    guestChar: room.guestChar ?? null, guestSkin: room.guestSkin ?? null,
    createdAt: room.createdAt,
  };
}

/* ------------------------------ memory ------------------------------ */
export class MemoryStore implements Store {
  rooms = new Map<string, Room>();
  shared = false; // 仅单进程有效（本地开发）

  async createRoom(code: string, hostToken: string, hostName: string, hostChar = 0, hostSkin = 0): Promise<Room> {
    this.sweep();
    const room: Room = {
      code, host: hostToken, hostName, hostChar, hostSkin,
      guest: null, guestName: null, guestChar: null, guestSkin: null,
      signals: [], seq: 0,
      createdAt: Date.now(),
    };
    this.rooms.set(code, room);
    return publicRoom(room);
  }

  async getRoom(code: string): Promise<Room | null> {
    this.sweep();
    const room = this.rooms.get(code);
    return room ? publicRoom(room) : null;
  }

  async joinRoom(code: string, guestToken: string, guestName: string, guestChar = 0, guestSkin = 0): Promise<Room | { error: string }> {
    const room = this.rooms.get(code);
    if (!room) return { error: '房间不存在' };
    if (room.guest) return { error: '房间已满' };
    room.guest = guestToken;
    room.guestName = guestName;
    room.guestChar = guestChar;
    room.guestSkin = guestSkin;
    return publicRoom(room);
  }

  async leaveRoom(code: string, token: string) {
    const room = this.rooms.get(code);
    if (!room) return { ok: true };
    if (room.host === token) { this.rooms.delete(code); return { ok: true, deleted: true }; }
    if (room.guest === token) {
      room.guest = null; room.guestName = null; room.guestChar = null; room.guestSkin = null;
      return { ok: true };
    }
    return { ok: true };
  }

  async addSignal(code: string, from: string, to: string, msg: any) {
    const room = this.rooms.get(code);
    if (!room) return { error: '房间不存在' };
    room.seq = (room.seq || 0) + 1;
    room.signals!.push({ seq: room.seq, from, to, msg });
    if (room.signals!.length > constants.net.signalKeep) room.signals!.shift();
    return { ok: true, seq: room.seq };
  }

  async listSignals(code: string): Promise<SignalRow[]> {
    const room = this.rooms.get(code);
    return room ? room.signals! : [];
  }

  sweep() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (now - room.createdAt > CODE_TTL * 1000) this.rooms.delete(code);
    }
  }
}

/* ------------------------------ upstash ------------------------------ */
/** 基于官方 @upstash/redis SDK 的存储实现（REST，兼容边缘/无服务器环境） */
export class UpstashStore implements Store {
  redis: Redis;
  shared = true; // 跨实例共享（Vercel 等多实例环境）

  constructor(url: string, token: string) {
    this.redis = new Redis({ url, token });
  }

  parseRoom(raw: any): Room | null {
    try {
      const room = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return room && room.code ? room : null;
    } catch (e) { return null; }
  }

  key(code: string) { return `ga:room:${code}`; }
  sigKey(code: string) { return `ga:room:${code}:sig`; }

  async createRoom(code: string, hostToken: string, hostName: string, hostChar = 0, hostSkin = 0): Promise<Room> {
    const room: Room = {
      code, host: hostToken, hostName, hostChar, hostSkin,
      guest: null, guestName: null, guestChar: null, guestSkin: null, seq: 0,
      createdAt: Date.now(),
    };
    await this.redis.set(this.key(code), JSON.stringify(room), { ex: CODE_TTL });
    return publicRoom(room);
  }

  async getRoom(code: string): Promise<Room | null> {
    const room = this.parseRoom(await this.redis.get(this.key(code)));
    return room ? publicRoom(room) : null;
  }

  async joinRoom(code: string, guestToken: string, guestName: string, guestChar = 0, guestSkin = 0): Promise<Room | { error: string }> {
    const room = this.parseRoom(await this.redis.get(this.key(code)));
    if (!room) return { error: '房间不存在' };
    if (room.guest) return { error: '房间已满' };
    room.guest = guestToken;
    room.guestName = guestName;
    room.guestChar = guestChar;
    room.guestSkin = guestSkin;
    await this.redis.set(this.key(code), JSON.stringify(room), { ex: CODE_TTL });
    return publicRoom(room);
  }

  async leaveRoom(code: string, token: string) {
    const room = this.parseRoom(await this.redis.get(this.key(code)));
    if (!room) return { ok: true };
    if (room.host === token) { await this.redis.del(this.key(code)); return { ok: true, deleted: true }; }
    if (room.guest === token) {
      room.guest = null; room.guestName = null; room.guestChar = null; room.guestSkin = null;
      await this.redis.set(this.key(code), JSON.stringify(room), { ex: CODE_TTL });
    }
    return { ok: true };
  }

  async addSignal(code: string, from: string, to: string, msg: any) {
    const seq = await this.redis.incr(`${this.key(code)}:seq`);
    const p = this.redis.pipeline();
    p.rpush(this.sigKey(code), JSON.stringify({ seq, from, to, msg }));
    p.ltrim(this.sigKey(code), -constants.net.signalKeep, -1);        // 与内存版一致，只保留最近N条
    p.expire(this.sigKey(code), CODE_TTL);
    p.expire(this.key(code), CODE_TTL);              // 信令期间刷新房间TTL，对局中不失效
    p.expire(`${this.key(code)}:seq`, CODE_TTL);
    await p.exec();
    return { ok: true, seq };
  }

  async listSignals(code: string): Promise<SignalRow[]> {
    const raw = await this.redis.lrange(this.sigKey(code), 0, -1);
    return (raw || []).map((s: any) => (typeof s === 'string' ? JSON.parse(s) : s));
  }
}

/* 单例：开发模式 HMR 下复用全局实例，避免内存房间在热重载后丢失 */
const g = globalThis as any;
export const store: Store = g.__gaStore || (g.__gaStore = createStore());
