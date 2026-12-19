/** 联机 API 共享的小工具：JSON 响应与请求体读取。 */

import { NextResponse } from 'next/server';

/** JSON 响应：房间状态与信令禁止缓存，避免代理层/多实例间读到过期数据 */
export function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'cache-control': 'no-store' },
  });
}

/** 读取 JSON 请求体；空体或解析失败返回空对象（联机接口全部容忍缺字段） */
export async function readJsonBody(req: Request): Promise<Record<string, any>> {
  try {
    const raw = await req.text();
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
