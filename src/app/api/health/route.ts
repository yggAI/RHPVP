import { storeIsShared } from '@/lib/store';
import { json } from '@/lib/http';

const MISSING_SHARED_MSG =
  '多实例环境下联机需要配置 UPSTASH_REDIS_REST_URL 与 UPSTASH_REDIS_REST_TOKEN（共享存储）';

export async function GET() {
  const shared = storeIsShared();
  return json({
    ok: true,
    store: shared ? 'upstash' : 'memory',
    shared,
    warning: !shared && process.env.VERCEL ? MISSING_SHARED_MSG : undefined,
  });
}
