import { store } from '@/lib/store';
import { json, readJsonBody } from '@/lib/http';

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  const code = String(body.code || '').toUpperCase().trim();
  await store.leaveRoom(code, String(body.token || ''));
  return json({ ok: true });
}
