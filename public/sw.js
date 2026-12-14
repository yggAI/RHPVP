/* 究极植物PVP Service Worker
 * 缓存策略：
 *  - 导航请求（index.html）网络优先，失败回退缓存（保证发版即时生效 + 离线可玩）
 *  - 静态资源（js/css/图标/manifest）缓存优先（版本化缓存名，新版本部署后自动重建）
 *  - API（/api/）与跨源请求不缓存
 */
const VERSION = '20261214z6i';
const CACHE = `ga-static-${VERSION}`;

const ASSETS = [
  'assets/ref/accurate_heart.png', 'assets/ref/cherrybullet.png', 'assets/ref/crosshair.png',
  'assets/ref/doombullet.png', 'assets/ref/doombullet_big.png', 'assets/ref/doomgatling.png',
  'assets/ref/doomgatling1.png', 'assets/ref/peabullet.png', 'assets/ref/sniperpea.png',
  'assets/ref/ultimategatling.png', 'assets/ref/ultimategatling1.png',
  'assets/ref/sprucebullet.png', 'assets/ref/ultimatestar.png', 'assets/ref/ultimatestar1.png',
  'assets/ref/starmeteor.png', 'assets/ref/dummy.png',
  'assets/ref/cattail.png', 'assets/ref/cattail1.png', 'assets/ref/cattail-fly.png', 'assets/ref/cattail-bullet.png',
  'assets/ref/ultimatecactus.png', 'assets/ref/cactusb.png', // 究极仙人掌：角色贴图与水晶尖刺子弹
];

const CORE = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-180.png',
  './icons/icon-maskable-512.png',
  `./src/main.js?v=${VERSION}`,
  `./src/sprite.js?v=${VERSION}`,
  `./src/chars.js?v=${VERSION}`,
  `./src/render.js?v=${VERSION}`,
  `./src/net.js?v=${VERSION}`,
  `./src/sim.js?v=${VERSION}`,
  ...ASSETS,
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // 跨源不处理
  if (url.pathname.startsWith('/api/')) return;         // API 直连

  // 导航请求：网络优先（发版即时生效），离线回缓存
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 静态资源：缓存优先
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }))
  );
});
