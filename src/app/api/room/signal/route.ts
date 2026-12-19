import { NextRequest } from 'next/server';
import { store } from '@/lib/store';
import { json, readJsonBody } from '@/lib/http';

/** 信令转发：WebRTC offer/answer/ICE 候选与中继兜底都走这里 */
export async function POST(req: NextRequest) {
  const body = await readJsonBody(req);
  const code = String(body.code || '').toUpperCase().trim();
  const { from, to, msg } = body;
  if (!code || !from || !to || !msg) return json({ error: '参数不完整' }, 400);
  const r = await store.addSignal(code, from, to, msg);
  if ('error' in r) return json(r, 404);
  return json({ ok: true, seq: r.seq });
}

/** 拉取发给自己的信令（长轮询，since 之后的消息） */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const code = String(sp.get('code') || '').toUpperCase().trim();
  const client = String(sp.get('client') || '');
  const since = Number(sp.get('since') || 0);
  if (!code) return json({ error: '缺少房间码' }, 400);
  const all = await store.listSignals(code);
  const msgs = all.filter((m) => m.to === client && m.seq > since);
  return json({ msgs });
}
