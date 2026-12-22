/** Character roster: 7 characters x skins. */

export interface Skin { id: string; name: string; file: string; img?: HTMLImageElement }
export interface WeaponDef { [key: string]: any; type: string }
export interface Codex { attack?: string; ability?: string; ult?: string }
export interface Character {
  id: string; name: string; subtitle: string;
  weapon: WeaponDef; codex: Codex; skins: Skin[];
}

export const CHARACTERS: Character[] = [
  {
    id: 'doomgatling',
    name: '毁灭菇机枪射手',
    subtitle: 'DOOM GATLING',
    weapon: {
      type: 'burst', count: 4, dmg: 300, cooldown: 1.5, interval: 0.15, bullet: 'doom', // 每1.5秒向鼠标方向连射4发小毁灭子弹（每发300伤害）
      bigEvery: 4, bigDmg: 1800, bigBullet: 'doomBig', bigR: 24.5, bigCd: 4.5, // 每4次普攻的第4次：第4发为大毁灭子弹（1800/200%），该发出膛后4.5秒不能普攻
      ai: { prefDist: 340, prefRange: 110 }, // AI理想距离实时在340±110内漂移
      ability: { kind: 'blastshell', dmg: 1800, cooldown: 5, startCd: 5, bullet: 'doomBig', r: 36.8 }, // E：向鼠标方向发射大毁灭子弹（直伤1800，体积为普通子弹300%），命中或消失时触发毁灭菇爆炸
      ult: { kind: 'selfblast', cooldown: 16, startCd: 16, blastR: 400, blastDmg: 1800, stateDur: 8, eCd: 2.5 }, // Q：自身处毁灭菇爆炸+8秒特殊状态（禁普攻、E冷却2.5秒、下一次E无CD）
    },
    codex: {
      attack: '毁灭菇连射：每 1.5 秒向鼠标方向连射 4 发小毁灭子弹（每发 300 伤害）。长按普攻键可自动连续连射（每轮间隔 1.5 秒）。每 4 次普攻的第 4 次普攻中，第 4 发子弹变为大毁灭子弹——伤害 1800、体积为普通子弹的 200%，该发射出后 4.5 秒内不能普攻。',
      ability: '毁灭菇弹（E）：向鼠标方向发射一发大毁灭子弹（体积为普通子弹的 300%），命中造成 1800 伤害，并在命中处或弹道消失处释放[毁灭菇爆炸]，冷却 5 秒，开局即进入 5 秒冷却。',
      ult: '毁灭菇自爆（Q）：冷却 16 秒（开局即进入 16 秒冷却），立即在自身处释放[毁灭菇爆炸]，并进入 8 秒特殊状态：下一次 E 无冷却（可立即施放），期间无法普攻，E 的冷却降为 2.5 秒。',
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
      ability: { dmg: 900, columns: 4, perColumn: 3, interval: 0.15, cooldown: 7, startCd: 7, bullet: 'cherry' }, // 开局即进入7秒冷却
      // Q大招「樱桃新星」：冷却15秒（开局即进入15秒冷却，战斗开始后计时），向周围360°均匀散射10发樱桃子弹（900伤害/150%）；
      // 释放后立即刷新E冷却，并将下一次E改为强化E：上下10~60°各射出1发子弹（共12发，每发1200伤害/200%普通子弹大小）
      ult: { kind: 'nova', cooldown: 15, startCd: 15, novaCount: 10, novaDmg: 900, bullet: 'cherry', eDmg: 1200, eBullet: 'cherryBig', angles: [10, 20, 30, 40, 50, 60] }, // Q：冷却15秒，360°散射10发（900/150%）；刷新E并强化下一次E（上下各角度1发×12发，1200/200%普通子弹大小）
    },
    codex: {
      attack: '樱桃爆发：每 1.5 秒连射 4 发樱桃弹（每发 300 伤害），射速全场最快；长按普攻键可自动连续连射。',
      ability: '樱桃弹幕（E）：沿瞄准方向的垂直轴打出 4 列 × 每列 3 发共 12 颗樱桃弹（每颗 900 伤害，体积 150%），弹幕持续瞄向鼠标方向（逐列实时瞄准），冷却 7 秒，开局即进入 7 秒冷却。近距离覆盖极强，适合贴脸瞬秒。',
      ult: '樱桃新星：冷却 15 秒（开局即进入 15 秒冷却，战斗开始后计时），立即向周围 360° 均匀散射 10 发伤害 900、大小 150% 的樱桃子弹。随后立即刷新 E 的冷却，将下一次 E 改为强化E：额外在上下 10°/20°/30°/40°/50°/60° 各射出 1 发子弹（共 12 发），每发伤害 1200、大小 200% 普通子弹大小。',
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
      ai: { prefDist: 460, prefRange: 120, visionMul: 1.3 }, // AI理想距离：实时在460±120内平滑漂移；视野130%（950→1235，普攻判定范围同步扩大）
      ability: { kind: 'lock', dmg: 1000, delay: 1, cooldown: 10, startCd: 10 }, // E狙击锁定：追踪准心1秒后结算1000伤害，冷却10秒；开局即进入10秒冷却
      ult: { dmgPerCharge: 2500, offset: -1000, minCharges: 3, delay: 1 }, // Q大招：消耗全部充能，accurate_heart准心锁定后结算 层数*2500-1000，无冷却
    },
    codex: {
      attack: '狙击：每 3 秒发射一发高速豌豆弹，直指鼠标方向（伤害 1000，弹速为普通子弹的 400%，弹道存活 2.2 秒），超远距离精确点名。玩家操控时相机视野扩大 30%（取景窗口 1600×900 → 2080×1170），能观察并瞄准更远的距离；CPU 的开火判定范围同步扩大 130%。命中积攒 1 点 Q 充能。',
      ability: '狙击锁定（E）：锁定敌人结算 1000 伤害（必中），冷却 10 秒，开局即进入 10 秒冷却。命中积攒 1 点 Q 充能。',
      ult: '毁灭狙击（Q）：充能大于 2 点时可释放，消耗全部充能锁定敌人并结算（充能层数 × 2500 − 1000）点伤害，无冷却。3 层 6500、4 层 9000、5 层 11500。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/sniperpea.png' },
    ],
  },
  {
    id: 'ultimatespruce',
    name: '究极云杉',
    subtitle: 'ULTIMATE SPRUCE',
    weapon: {
      type: 'auto', dmg: 30, cooldown: 1.5, bullet: 'spruce', life: 5, // 普攻1.5秒一发，瞄准鼠标，弹道存在5秒
      tick: 0.1, track: true, // 追踪子弹：接触不消失，每0.1秒30伤害+5冻结值+5能量；75像素内索敌
      ai: { prefDist: 320, prefRange: 110 },
      ability: { kind: 'heal', cooldown: 5, startCd: 5, energyEvery: 5, energyGain: 100 }, // E：5秒冷却，消耗全部能量恢复等量血量的2倍，并为Q减少ceil(能量/200)秒冷却；每5秒被动获得100能量
      ult: { kind: 'spruceQ', cooldown: 20, startCd: 20, life: 15, tickDmg: 40, tick: 0.1, bullet: 'spruce' }, // Q：20秒冷却，发射存在15秒全程追踪的杉叶子弹
    },
    codex: {
      attack: '霜叶投掷：每 1.5 秒向鼠标方向掷出一枚究极云杉子弹（伤害判定见下），存在 5 秒，碰到敌人不会消失，接触时每 0.1 秒造成 30 伤害并为其增加 5 点【冻结值】，同时为自身增加 5 点能量。子弹类型为【追踪子弹】：若自身半径 150 像素范围内有敌人则追踪敌人攻击。【冻结值】：大于 0 时移速变为正常移速的 75%；大于【冻结临界】时【冻结】。【冻结】：移速变为 0 且不能跳跃、不能攻击（可以闪避；正在发动中的弹幕、弹道与已施放技能不会暂停），持续 1.5 秒随后清空冻结值。【冻结临界】：初始 500，每【冻结】一次加 100（每回合重置）。',
      ability: '寒霜回涌（E）：冷却 5 秒（开局即进入 5 秒冷却），消耗全部能量，恢复等量血量的 2 倍（每 1 点能量恢复 2 点血量），并为 Q 减少（消耗能量 ÷ 200，向上取整）秒的冷却——若剩余冷却降为负数则立刻冷却完成。能量来源：云杉子弹接触敌人时积攒（每 0.1 秒 +5），并且每 5 秒被动获得 100 点能量。',
      ult: '永冻霜叶（Q）：冷却 20 秒（开局即进入 20 秒冷却），发射一发究极云杉子弹，存在 15 秒并持续追踪敌人；碰到敌人不会消失，接触时每 0.1 秒造成 40 伤害并为其增加 5 点【冻结值】，同时为自身增加 5 点能量。A 与 Q 的云杉子弹都会持续旋转（转速为狙击准心的 5 倍）。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/ultimatespruce.png' },
    ],
  },
  {
    id: 'ultimatestar',
    name: '究极杨桃大帝',
    subtitle: 'ULTIMATE STARFRUIT',
    weapon: {
      type: 'starburst', dmg: 80, cooldown: 1, fieldCooldown: 0.5, bullet: 'star', // 普攻1秒一轮；敌人在磁场内时0.5秒一轮：固定向右及上下72°/144°各1发（共5发，每发80伤害）
      phaseT: 0.3, aimSpdMul: 2, // 0.5倍弹速飞0.3秒后指向当前鼠标方向并加速至2倍弹速
      track: true, // 追踪子弹：150像素索敌；敌人在【杨桃磁场】内时普攻子弹先散射0.3秒再全图追踪
      ai: { prefDist: 360, prefRange: 110 },
      ability: { kind: 'magnetfield', radius: 600, duration: 5, tick: 0.1, tickDmg: 20, cooldown: 10, startCd: 10 }, // E：10秒冷却，周围600px磁场持续5秒，敌人在场内每0.1秒受20伤害；磁场内普攻伤害×3、子弹先散射0.3秒再全图追踪
      ult: { kind: 'starmeteor', cooldown: 20, startCd: 20, size: 750, blastR: 375, blastDmg: 1800, rays: 36, perRay: 4, scatterDmg: 75, bullet: 'star' }, // Q：20秒冷却，流星750px砸向鼠标位置，落地1800/375px并向360°每10°散射4颗星弹（直线150）
    },
    codex: {
      attack: '星辰扇射：每 1 秒向右侧及上下 72°、144° 各发射一颗究极杨桃子弹（共 5 发，每发 80 伤害，扇形散开而非重叠）。子弹以 0.5 倍正常弹速飞行 0.3 秒后，指向当前鼠标方向并加速至 2 倍正常弹速。子弹类型为【追踪子弹】：150 像素内索敌追踪。敌人在【杨桃磁场】内时：普攻冷却降为 0.5 秒、子弹先保持扇形散射 0.3 秒再变为全图追踪（无视距离）且伤害变为 3 倍。',
      ability: '杨桃磁场（E）：冷却 10 秒（开局即进入 10 秒冷却），在自身周围半径 600 像素创造磁场，持续 5 秒（磁场随自身移动，显示为半透明蓝白色圆）；磁场中的敌人每 0.1 秒受到 20 伤害。敌人在磁场内时：自身普攻冷却降为 0.5 秒、普攻子弹先保持扇形散射 0.3 秒再变为全图追踪且伤害×3。',
      ult: '杨桃流星（Q）：冷却 20 秒（开局即进入 20 秒冷却），向鼠标位置砸下 750 像素大小的杨桃流星，从正上方坠下且落地前持续旋转。落地时对半径 375 像素内的敌人造成 1800 伤害，并在砸击点向 360° 内每 10° 散射 4 颗究极杨桃子弹（共 144 颗，该子弹为【追踪子弹】：若自身半径 150 像素范围内有敌人则追踪敌人攻击，每颗 75 伤害）。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/ultimatestar.png' },
      { id: 'royal', name: '皮肤', file: '/assets/ref/ultimatestar1.png' },
    ],
  },
  {
    id: 'magiccattail',
    name: '魔法猫尾草',
    subtitle: 'MAGIC CATTAIL',
    weapon: {
      type: 'burst', count: 2, dmg: 160, cooldown: 1.5, interval: 0.15, bullet: 'cattail', track: true, // 普攻：两连发追踪子弹（间隔0.15秒，每发160）
      ai: { prefDist: 300, prefRange: 100 },
      ability: { kind: 'drone', cooldown: 10, startCd: 10 }, // E：召唤僚机（头顶200像素降落，随后每0.15秒水平齐射一列3发，持续5秒）
      ult: { kind: 'dronstate', cooldown: 15, startCd: 15, stateDur: 8, hitsPer: 3 }, // Q：特殊状态8秒，每命中3次召唤一架僚机
    },
    codex: {
      attack: '猫尾连射：每 1.5 秒发射两发猫尾尖刺子弹（间隔 0.15 秒，每发 160 伤害），子弹类型为【追踪子弹】：若自身半径 150 像素范围内有敌人则追踪敌人攻击。长按普攻键可自动连续连射。',
      ability: '魔法僚机（E）：冷却 10 秒（开局即进入 10 秒冷却），从自身头顶上方 200 像素处召唤一架僚机降落到自身高度并跟随，持续 5 秒。僚机每 0.15 秒向鼠标指针方向发射一列三个猫尾尖刺子弹（可斜向，垂直于弹道方向排列，每发 160 伤害，弹速为普通子弹的 150%）。主人被冻结时僚机仍会攻击。',
      ult: '魔力共鸣（Q）：冷却 15 秒（开局即进入 15 秒冷却），进入 8 秒特殊状态（淡青光环）：期间任何攻击每命中敌人 3 次，召唤一架 E 技能同款僚机（同样持续 5 秒）。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/cattail.png' },
      { id: 'golden', name: '皮肤', file: '/assets/ref/cattail1.png' },
    ],
  },
  {
    id: 'ultimatecactus',
    name: '究极仙人掌',
    subtitle: 'ULTIMATE CACTUS',
    weapon: {
      type: 'auto', dmg: 500, cooldown: 1.5, bullet: 'cactus', freezeAdd: 50, // 普攻：1.5秒一发水晶尖刺（500伤害+50冻结值）
      ai: { prefDist: 340, prefRange: 110 },
      // E水晶扫射：1.5秒内向一个方向0..45..0..-45..0共38发（每发500伤害+35冻结值，大小为普通子弹150%）
      ability: { kind: 'sweep', cooldown: 10, startCd: 10, duration: 1.5, dmg: 500, freezeAdd: 35, bullet: 'cactus' },
      // Q水晶风暴：冷却20秒，2秒内发动2波与E同规格的扫射（每波1秒，子弹规格随ability：500伤害+35冻结值）
      ult: { kind: 'sweepq', cooldown: 20, startCd: 20, duration: 1, dmg: 500, freezeAdd: 35, bullet: 'cactus' },
    },
    codex: {
      attack: '水晶尖刺：每 1.5 秒发射一发水晶尖刺子弹，直指鼠标方向（伤害 500，命中附加 50 点【冻结值】）。长按普攻键可自动连续发射。',
      ability: '水晶扫射（E）：冷却 10 秒（开局即进入 10 秒冷却），向施放时瞄准的方向进行扇形扫射：角度沿 0°→45°→0°→-45°→0° 变化（顶点处停顿双发），1.5 秒内共发射 38 发水晶尖刺，每发伤害 500、大小为普通子弹的 150%，命中附加 35 点【冻结值】。扫射进行中不受冻结影响。',
      ult: '水晶风暴（Q）：冷却 20 秒（开局即进入 20 秒冷却，非充能制），相当于 2 秒内发动 2 波与 E 同规格的扫射（子弹规格随 E：伤害 500、冻结值 35）：第一波 1 秒打完后立即开始第二波（每波发动时重新捕捉鼠标方向）。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/ultimatecactus.png' },
    ],
  },
  {
    id: 'ultimatehelmetgatling',
    name: '究极黑橄榄机枪射手',
    subtitle: 'ULTIMATE BLACK OLIVE',
    weapon: {
      type: 'burst', count: 6, dmg: 80, cooldown: 1.5, interval: 0.15, bullet: 'olive', knock: 50, // 每1.5秒向鼠标方向连射6发铁橄榄弹（每发80伤害，两发间隔0.15秒）；【击退子弹】击退点50
      ai: { prefDist: 320, prefRange: 110 }, // AI理想距离：实时在320±110内平滑漂移
      // E铁幕弹雨：8秒冷却，2秒内每0.1秒向基准方向±15°扇区齐射8发铁橄榄弹（共160发），期间受伤减少50%
      ability: { kind: 'sweepburst', cooldown: 8, startCd: 8, duration: 2, interval: 0.1, count: 8, spread: 15, dmg: 80, bullet: 'olive', knock: 50, dmgRed: 0.5 },
      // Q重型橄榄弹：16秒冷却，发射5倍大子弹（300伤害/【击退子弹】击退点200），可命中同一敌人5次（穿透），
      // 消失时（寿命3秒/出界/命中耗尽）向360°内每10°散射4颗小橄榄弹（各80伤害/击退50）
      ult: { kind: 'bigshot', cooldown: 16, startCd: 16, dmg: 300, bullet: 'oliveBig', size: 122.5, pierce: 5, knock: 200, life: 3, scRays: 36, scPer: 4, scDmg: 80, scBullet: 'olive', scKnock: 50 },
    },
    codex: {
      attack: '橄榄连射：每 1.5 秒向鼠标方向连射 6 发铁橄榄子弹（每发 80 伤害，两发间隔 0.15 秒）。长按普攻键可自动连续连射。子弹类型为【击退子弹】：碰到敌人时把敌人向子弹移动方向推动 50 像素。',
      ability: '铁幕弹雨（E）：冷却 8 秒（开局即进入 8 秒冷却），以施放瞬间的鼠标方向为基准，在 ±15° 扇区内每 0.1 秒齐射 8 发铁橄榄子弹（【击退子弹】，每发推敌 50 像素），持续 2 秒共 160 发，期间自身受伤减少 50%。扫射进行中不受冻结影响。',
      ult: '重型橄榄弹（Q）：冷却 16 秒（开局即进入 16 秒冷却），向鼠标方向发射一发巨型橄榄弹——大小为普通子弹的 5 倍、伤害 300、【击退子弹】（每发推敌 200 像素）。可以攻击敌人 5 次（命中后不消失，穿透继续飞行）。消失时（寿命到期、出界或命中耗尽）向 360° 内每 10° 散射 4 颗小橄榄子弹（共 144 颗，每发 80 伤害、【击退子弹】推敌 50 像素）。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/ultimatehelmetgatling.png' },
    ],
  },
];

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('failed to load ' + src));
    img.src = src;
  });
}

export async function loadAllCharacters(): Promise<Character[]> {
  await Promise.all(
    CHARACTERS.flatMap((c) => c.skins.map((s) => loadImage(s.file).then((img) => { s.img = img; }))),
  );
  return CHARACTERS;
}

export function characterAt(charIndex: number, skinIndex: number): { char: Character; skin: Skin } {
  const c = CHARACTERS[charIndex] || CHARACTERS[0];
  const s = c.skins[skinIndex] || c.skins[0];
  return { char: c, skin: s };
}
