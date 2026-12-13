/** Character roster: 2 characters x 2 skins. */

export const CHARACTERS = [
  {
    id: 'doomgatling',
    name: '毁灭菇机枪射手',
    subtitle: 'DOOM GATLING',
    weapon: {
      type: 'burst', count: 4, dmg: 300, cooldown: 1.5, interval: 0.15, bullet: 'doom', // 每1.5秒向鼠标方向连射4发小毁灭子弹（每发300伤害）
      bigEvery: 4, bigDmg: 1800, bigBullet: 'doomBig', bigR: 24.5, bigCd: 4.5, // 每4次普攻的第4次：第4发为大毁灭子弹（1800/200%），该发出膛后4.5秒不能普攻
      ai: { prefDist: 340, prefRange: 110 }, // AI理想距离实时在340±110内漂移
      ability: { kind: 'blastshell', dmg: 1800, cooldown: 7.5, startCd: 7.5, bullet: 'doomBig', r: 36.8 }, // E：向鼠标方向发射大毁灭子弹（直伤1800，体积为普通子弹300%），命中或消失时触发毁灭菇爆炸
      ult: { kind: 'selfblast', cooldown: 17, startCd: 17, blastR: 400, blastDmg: 1800, stateDur: 7, eCd: 2 }, // Q：自身处毁灭菇爆炸+7秒特殊状态（禁普攻、E冷却2秒、下一次E无CD）
    },
    codex: {
      attack: '毁灭菇连射：每 1.5 秒向鼠标方向连射 4 发小毁灭子弹（每发 300 伤害）。每 4 次普攻的第 4 次普攻中，第 4 发子弹变为大毁灭子弹——伤害 1800、体积为普通子弹的 200%，该发射出后 4.5 秒内不能普攻。',
      ability: '毁灭菇弹（E）：向鼠标方向发射一发大毁灭子弹（体积为普通子弹的 300%），命中造成 1800 伤害，并在命中处或弹道消失处释放[毁灭菇爆炸]，冷却 7.5 秒，开局即进入 7.5 秒冷却。',
      ult: '毁灭菇自爆（Q）：冷却 17 秒（开局即进入 17 秒冷却），立即在自身处释放[毁灭菇爆炸]，并进入 7 秒特殊状态：下一次 E 无冷却（可立即施放），期间无法普攻，E 的冷却降为 2 秒。',
      // 理论最高平均DPS（对单体·全命中·无限续航·按Q大循环稳态）：17s周期=Q自爆1800 + 特殊状态内E×4（免费+2s冷却）+状态外E×2（合计21600）+普攻7500 → 30900/17≈1818
      dps: { total: 1818, parts: '普攻 441 + E 1271（含免费E）+ Q 106' },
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
      ability: { dmg: 900, columns: 4, perColumn: 3, interval: 0.15, cooldown: 6.5, startCd: 6.5, bullet: 'cherry' }, // 开局即进入6.5秒冷却
      // Q大招「樱桃新星」：冷却12秒（开局即进入12秒冷却，战斗开始后计时），向周围360°均匀散射20发樱桃弹（900伤害/150%）；
      // 释放后立即刷新E冷却，并将下一次E强化为「强化E」：上下±10~60°各2发（每发1200伤害/200%）
      ult: { kind: 'nova', cooldown: 15, startCd: 15, novaCount: 20, novaDmg: 900, bullet: 'cherry', eDmg: 1200, eBullet: 'cherryBig', angles: [10, 20, 30, 40, 50, 60] }, // Q：冷却15秒
    },
    codex: {
      attack: '樱桃爆发：每 1.5 秒连射 4 发樱桃弹（每发 300 伤害），射速全场最快。',
      ability: '樱桃弹幕（E）：沿瞄准方向的垂直轴打出 4 列 × 每列 3 发共 12 颗樱桃弹（每颗 900 伤害，体积 150%），弹幕持续瞄向鼠标方向（逐列实时瞄准），冷却 6.5 秒，开局即进入 6.5 秒冷却。近距离覆盖极强，适合贴脸瞬秒。',
      ult: '樱桃新星：冷却 15 秒（开局即进入 15 秒冷却，战斗开始后计时），立即向周围 360° 均匀散射 20 发樱桃弹（每发 900 伤害，体积 150%）。释放后立即刷新 E 冷却，并将下一次 E 强化为「强化E」：额外沿上下 ±10°/20°/30°/40°/50°/60° 各射出 2 发巨型樱桃弹（每发 1200 伤害，体积 200%）。',
      // 理论最高平均DPS（对单体·全命中·无限续航·按Q大循环稳态）：15s周期=nova 18000 + 强化E 25200 + 普通E×2 21600 + 普攻 12000 → 76800/15=5120
      dps: { total: 5120, parts: '普攻 800 + E 3120（含强化E）+ Q 1200' },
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
      type: 'auto', dmg: 1000, cooldown: 3, speed: 3920, bullet: 'snipe', life: 2.2, // 普攻3秒一发（弹速为普通子弹的400%=3920），朝鼠标方向，伤害1000
      ai: { prefDist: 460, prefRange: 120 }, // AI理想距离：实时在460±120内平滑漂移
      ability: { kind: 'lock', dmg: 1000, delay: 1, cooldown: 10, startCd: 10 }, // E狙击锁定：追踪准心1秒后结算1000伤害，冷却10秒；开局即进入10秒冷却
      ult: { dmgPerCharge: 2500, offset: -1000, minCharges: 3, delay: 1 }, // Q大招：消耗全部充能，accurate_heart准心锁定后结算 层数*2500-1000，无冷却
    },
    codex: {
      attack: '狙击：每 3 秒发射一发高速豌豆弹，直指鼠标方向（伤害 1000，弹速为普通子弹的 400%，弹道存活 2.2 秒），超远距离精确点名。命中积攒 1 点 Q 充能。',
      ability: '狙击锁定（E）：锁定敌人结算 1000 伤害（必中），冷却 10 秒，开局即进入 10 秒冷却。命中积攒 1 点 Q 充能。',
      ult: '毁灭狙击（Q）：充能大于 2 点时可释放，消耗全部充能锁定敌人并结算（充能层数 × 2500 − 1000）点伤害，无冷却。3 层 6500、4 层 9000、5 层 11500。',
      // 理论最高平均DPS（对单体·全命中·无限续航稳态）：普攻 1000/3s≈333；E=必中 1000/10s=100；Q=充能速率 1/3+1/10≈0.433/s，攒5层≈11.5s → 11500/11.5s≈997（取最优5层口径，无机制增益类Q）
      dps: { total: 1430, parts: '普攻 333 + E 100 + Q 997（按最优5层充能）' },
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
