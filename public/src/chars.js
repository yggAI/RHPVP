/** Character roster: 2 characters x 2 skins. */

export const CHARACTERS = [
  {
    id: 'doomgatling',
    name: '毁灭菇机枪射手',
    subtitle: 'DOOM GATLING',
    weapon: { type: 'burst', count: 4, dmg: 300, cooldown: 2, interval: 0.15, bullet: 'doom', finisher: { dmg: 1800, bullet: 'doomBig', r: 36.8 }, ai: { prefDist: 340, prefRange: 110 } }, // 普攻冷却2秒；AI理想距离实时在340±110内漂移
    codex: {
      attack: '毁灭菇爆发：每 2 秒向鼠标方向连射 4 发毁灭菇（每发 300 伤害），第 4 发为终结弹——伤害 1800、体积 300%。',
      ability: null,
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/doomgatling.png' },
      { id: 'steel', name: '皮肤', file: '/assets/ref/doomgatling1.png' },
    ],
  },
  {
    id: 'ultimategatling',
    name: '究极樱桃射手',
    subtitle: 'ULTIMATE PEA',
    weapon: {
      type: 'burst', count: 4, dmg: 300, cooldown: 1.5, interval: 0.15, bullet: 'cherry',
      ai: { prefDist: 230, prefRange: 90 }, // AI理想距离：实时在230±90内平滑漂移
      ability: { dmg: 900, columns: 4, perColumn: 3, interval: 0.15, cooldown: 6.5, bullet: 'cherry' },
    },
    codex: {
      attack: '樱桃爆发：每 1.5 秒连射 4 发樱桃弹（每发 300 伤害），射速全场最快。',
      ability: '樱桃弹幕（E）：沿瞄准方向的垂直轴打出 4 列 × 每列 3 发共 12 颗樱桃弹（每颗 900 伤害，体积 150%），冷却 6.5 秒。近距离覆盖极强，适合贴脸瞬秒。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/ultimategatling.png' },
      { id: 'goggles', name: '皮肤', file: '/assets/ref/ultimategatling1.png' },
    ],
  },
  {
    id: 'sniperpea',
    name: '狙击豌豆射手',
    subtitle: 'SNIPER PEA',
    weapon: {
      type: 'auto', dmg: 1000, cooldown: 3, speed: 3920, bullet: 'snipe', life: 2.2, // 普攻3秒一发（弹速为基准400%），朝鼠标方向，伤害1000
      ai: { prefDist: 460, prefRange: 120 }, // AI理想距离：实时在460±120内平滑漂移
      ability: { kind: 'lock', dmg: 1000, delay: 1, cooldown: 10 }, // E狙击锁定：追踪准心1秒后结算1000伤害，冷却10秒
      ult: { dmgPerCharge: 2500, offset: -1000, minCharges: 3, delay: 1 }, // Q大招：消耗全部充能，accurate_heart准心锁定后结算 层数*2500-1000，无冷却
    },
    codex: {
      attack: '狙击：每 3 秒发射一发高速豌豆弹，直指鼠标方向（伤害 1000，弹速为普通子弹的 400%，弹道存活 2.2 秒），超远距离精确点名。命中积攒 1 点 Q 充能。',
      ability: '狙击锁定（E）：锁定敌人结算 1000 伤害（必中），冷却 10 秒。命中积攒 1 点 Q 充能。',
      ult: '毁灭狙击（Q）：充能大于 2 点时可释放，消耗全部充能锁定敌人并结算（充能层数 × 2500 − 1000）点伤害，无冷却。3 层 6500、4 层 9000、5 层 11500。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/sniperpea.png' },
    ],
  },
];

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('failed to load ' + src));
    img.src = src;
  });
}

export async function loadAllCharacters() {
  await Promise.all(
    CHARACTERS.flatMap((c) => c.skins.map((s) => loadImage(s.file).then((img) => { s.img = img; }))),
  );
  return CHARACTERS;
}

export function characterAt(charIndex, skinIndex) {
  const c = CHARACTERS[charIndex] || CHARACTERS[0];
  const s = c.skins[skinIndex] || c.skins[0];
  return { char: c, skin: s };
}
