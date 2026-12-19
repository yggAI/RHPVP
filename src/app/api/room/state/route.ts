import { NextRequest } from 'next/server';
import { store } from '@/lib/store';
import { json } from '@/lib/http';

export async function GET(req: NextRequest) {
  const code = String(req.nextUrl.searchParams.get('code') || '').toUpperCase().trim();
  if (!code) return json({ error: '缺少房间码' }, 400);
  const room = await store.getRoom(code);
  if (!room) return json({ error: '房间不存在' }, 404);
  return json(room);
}
