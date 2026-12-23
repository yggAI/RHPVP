import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { store, storeIsShared } from '@/lib/store';
import { constants } from '@/lib/constants';
import { json, readJsonBody } from '@/lib/http';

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
  const code = String(body.code || '').toUpperCase().trim();
  const name = String(body.name || 'PLAYER').slice(0, constants.net.nameMaxLen);
  if (!code) return json({ error: '缺少房间码' }, 400);
  const token = randomUUID();
  const room = await store.joinRoom(code, token, name, Number(body.char || 0), Number(body.skin || 0));
  if ('error' in room) return json(room, 404);
  return json({ code, token, role: 'guest', host: room.host, room });
}
