import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 关闭 StrictMode：/play 页在 effect 中初始化命令式引擎并建立 WebRTC 会话，
  // 开发期的双重挂载会重复建房/误删房间，引擎以「挂载即会话」为契约设计。
  reactStrictMode: false,
};

export default nextConfig;
