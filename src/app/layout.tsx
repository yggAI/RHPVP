import type { Metadata } from "next";
import "./globals.css";
import GameToast from "@/components/game/GameToast";
import VerBadge from "@/components/game/VerBadge";

export const metadata: Metadata = {
  title: "究极植物 PVP · 2D 平台对战",
  description: "究极植物PVP：2D平台对战射击，支持练习、斗蛐蛐观战与实时联机1v1。",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/icon-180.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">
        {children}
        <GameToast />
        <VerBadge />
      </body>
    </html>
  );
}
