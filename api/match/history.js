import { handle } from '../../server/api.js';

// 必须透传完整 req.url（含查询串）：GET /api/room/state?code=、/api/room/signal?code=&client=&since=
// 依赖查询参数；此前传写死路径导致 searchParams 全为 null，联机在 Vercel 上完全失效
export default function handler(req, res) {
  return handle(req, res, req.url || '/api/match/history');
}
