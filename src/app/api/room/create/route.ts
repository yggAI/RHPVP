import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { store, storeIsShared } from '@/lib/store';
import { json, readJsonBody } from '@/lib/http';

/** 房间码字符集：去掉易混淆的 0/O/1/I */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += ALPHABET[(Math.random() * ALPHABET.length) | 0];
  return s;
}

/** 多实例部署（如 Vercel）必须用共享存储，否则房间会随机失效——直接报错而不是悄悄失败 */
function requireSharedStore() {
  if (storeIsShared() || !process.env.VERCEL) return null;
  return json(
    { error: '多实例环境下联机需要配置 UPSTASH_REDIS_REST_URL 与 UPSTASH_REDIS_REST_TOKEN（共享存储），配置后重新部署' },
    503,
  );
}

export async function POST(req: NextRequest) {
  const guard = requireSharedStore();
  if (guard) return guard;
  const body = await readJsonBody(req);
  const name = String(body.name || 'PLAYER').slice(0, 16);
  const code = newCode();
  const token = randomUUID();
  const room = await store.createRoom(code, token, name, Number(body.char || 0), Number(body.skin || 0));
  return json({ code, token, role: 'host', room });
}
