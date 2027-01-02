/** Character roster: 8 characters x skins.
 * 角色数值配置统一维护在 src/lib/constants.ts 的 characters 分区（平衡调整只改常量），
 * 本文件只负责角色元数据：名称、图鉴文案、贴图。 */

import { constants } from '../lib/constants.ts';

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
    weapon: constants.characters.doomgatling as WeaponDef,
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
    weapon: constants.characters.ultimategatling as WeaponDef,
    codex: {
      attack: '樱桃爆发：每 1.5 秒连射 4 发樱桃弹（每发 300 伤害），射速全场最快；长按普攻键可自动连续连射。',
      ability: '樱桃弹幕（E）：沿瞄准方向的垂直轴打出 4 列 × 每列 3 发共 12 颗樱桃弹（每颗 900 伤害，体积 150%），弹幕持续瞄向鼠标方向（逐列实时瞄准），冷却 6 秒，开局即进入 6 秒冷却。近距离覆盖极强，适合贴脸瞬秒。',
      ult: '樱桃新星：冷却 13 秒（开局即进入 13 秒冷却，战斗开始后计时），立即向周围 360° 均匀散射 10 发伤害 900、大小 150% 的樱桃子弹。随后立即刷新 E 的冷却，将下一次 E 改为强化E：额外在上下 10°/20°/30°/40°/50°/60° 各射出 1 发子弹（共 12 发），每发伤害 1200、大小 200% 普通子弹大小。',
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
    weapon: constants.characters.sniperpea as WeaponDef,
    codex: {
      attack: '狙击：每 3 秒发射一发高速豌豆弹，直指鼠标方向（伤害 1000，弹速为普通子弹的 400%，弹道存活 2.2 秒），超远距离精确点名。玩家操控时相机视野扩大 30%（取景窗口 1600×900 → 2080×1170），能观察并瞄准更远的距离；CPU 的开火判定范围同步扩大 30%（×1.3）。命中积攒 1 点 Q 充能。',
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
    weapon: constants.characters.ultimatespruce as WeaponDef,
    codex: {
      attack: '霜叶投掷：每 1.5 秒向鼠标方向掷出一枚究极云杉子弹（伤害判定见下），存在 5 秒，碰到敌人不会消失，接触时每 0.1 秒造成 24 伤害并为其增加 6 点【冻结值】，同时为自身增加 6 点能量。子弹类型为【追踪子弹】：自身半径 150 像素内有敌人则锁定距离最近的敌人变为【全图追踪子弹】（持续追踪该敌人，不会切换目标直至其死亡）。【冻结值】：大于 0 时移速变为正常移速的 75%；大于【冻结临界】时【冻结】。【冻结】：移速变为 0 且不能跳跃、不能攻击（可以闪避；正在发动中的弹幕、弹道与已施放技能不会暂停），持续 1.5 秒随后清空冻结值。【冻结临界】：初始 500，每【冻结】一次加 100（每回合重置）。',
      ability: '寒霜回涌（E）：冷却 5 秒（开局即进入 5 秒冷却），消耗全部能量，恢复等量血量的 1.5 倍（每 1 点能量恢复 1.5 点血量），并为 Q 减少（消耗能量 ÷ 200，向上取整）秒的冷却——若剩余冷却降为负数则立刻冷却完成。能量来源：云杉子弹接触敌人时积攒（每 0.1 秒 +5），并且每 5 秒被动获得 100 点能量。',
      ult: '永冻霜叶（Q）：冷却 20 秒（开局即进入 20 秒冷却），发射一发究极云杉子弹，存在 15 秒，出生即锁定距离最近的敌人并全程追踪（不切换目标直至其死亡）；碰到敌人不会消失，接触时每 0.1 秒造成 24 伤害并为其增加 6 点【冻结值】，同时为自身增加 6 点能量。A 与 Q 的云杉子弹都会持续旋转（转速为狙击准心的 5 倍）。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/ultimatespruce.png' },
    ],
  },
  {
    id: 'ultimatestar',
    name: '究极杨桃大帝',
    subtitle: 'ULTIMATE STARFRUIT',
    weapon: constants.characters.ultimatestar as WeaponDef,
    codex: {
      attack: '星辰扇射：每 1 秒向右侧及上下 72°、144° 各发射一颗究极杨桃子弹（共 5 发，每发 80 伤害，扇形散开而非重叠）。子弹以 0.5 倍正常弹速飞行 0.3 秒后，指向当前鼠标方向并加速至 2 倍正常弹速。子弹类型为【追踪子弹】：自身半径 150 像素内有敌人则锁定距离最近的敌人变为【全图追踪子弹】（持续追踪该敌人，不会切换目标直至其死亡）。敌人在【杨桃磁场】内时：普攻冷却降为 0.5 秒、子弹先保持扇形散射 0.3 秒再变为全图追踪（无视距离）且伤害变为 3 倍。',
      ability: '杨桃磁场（E）：冷却 10 秒（开局即进入 10 秒冷却），在自身周围半径 600 像素创造磁场，持续 5 秒（磁场随自身移动，显示为半透明蓝白色圆）；磁场中的敌人每 0.1 秒受到 20 伤害。敌人在磁场内时：自身普攻冷却降为 0.5 秒、普攻子弹先保持扇形散射 0.3 秒再变为全图追踪且伤害×3。',
      ult: '杨桃流星（Q）：冷却 20 秒（开局即进入 20 秒冷却），向鼠标位置砸下 750 像素大小的杨桃流星，从正上方坠下且落地前持续旋转。落地时对半径 375 像素内的敌人造成 1800 伤害，并在砸击点向 360° 内每 10° 散射 4 颗究极杨桃子弹（共 144 颗，该子弹为【追踪子弹】：自身半径 150 像素内有敌人则锁定距离最近的敌人变为【全图追踪子弹】（持续追踪该敌人，不会切换目标直至其死亡），每颗 75 伤害）。',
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
    weapon: constants.characters.magiccattail as WeaponDef,
    codex: {
      attack: '猫尾连射：每 1.5 秒发射两发猫尾尖刺子弹（间隔 0.15 秒，每发 160 伤害），子弹类型为【追踪子弹】：自身半径 150 像素内有敌人则锁定距离最近的敌人变为【全图追踪子弹】（持续追踪该敌人，不会切换目标直至其死亡）。长按普攻键可自动连续连射。',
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
    weapon: constants.characters.ultimatecactus as WeaponDef,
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
    weapon: constants.characters.ultimatehelmetgatling as WeaponDef,
    codex: {
      attack: '橄榄连射：每 1.5 秒向鼠标方向连射 6 发铁橄榄子弹（每发 80 伤害，两发间隔 0.15 秒）。长按普攻键可自动连续连射。子弹类型为【击退子弹】：碰到敌人时把敌人向子弹移动方向推动 50 像素。',
      ability: '铁幕弹雨（E）：冷却 8 秒（开局即进入 8 秒冷却），持续 1.5 秒：每帧以当前鼠标方向 ±10° 范围内随机射出 2 发铁橄榄子弹（【击退子弹】，每发推敌 50 像素，弹速为普通子弹的 200%），共约 180 发，期间自身受伤减少 50%。扫射进行中不受冻结影响。',
      ult: '重型橄榄弹（Q）：冷却 16 秒（开局即进入 16 秒冷却），连射 12 发巨型橄榄弹（间隔 0.15 秒，每发实时指向鼠标）——大小为普通子弹的 5 倍、伤害 300、【击退子弹】（每发推敌 200 像素）。每发命中冷却 1 帧，命中敌人 5 次后消失（可为同一敌人）。消失时向前方 180°（与弹道方向夹角 ±90°）内每 18° 散射 6 颗小橄榄子弹（共 66 颗，每发 80 伤害、【击退子弹】推敌 50 像素）。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/ultimatehelmetgatling.png' },
    ],
  },
  {
    id: 'solarcabbage',
    name: '究极太阳神卷心菜',
    subtitle: 'ULTIMATE SOLAR CABBAGE',
    weapon: constants.characters.solarcabbage as WeaponDef,
    codex: {
      attack: '日光弹投掷：每 2 秒向鼠标位置投出 5 发阳光卷心菜子弹（每发 300 伤害，两发间隔 0.15 秒，弹速为普通子弹的 175%）。子弹类型为【投手类子弹】：受重力影响，出膛时按初速度解算击中鼠标位置的抛物线弹道（有两个解时取与水平方向夹角小的），每一发都实时瞄准，碰到地面后消失。子弹击中敌人时获得 20 阳光。此外每 3 秒自动获得 25 阳光（阳光显示在体力条下方，斗蛐蛐观战跟随模式只显示跟随角色）。',
      ability: '天降神光（E）：无冷却，消耗 150 阳光，向鼠标位置砸下一颗 600px 的流星（从落点正上方 900px 处以 200% 弹速直坠）。流星落地后对半径 200 像素内的敌人造成 1500 伤害。阳光不足 150 时无法释放。E 徽标显示当前阳光数（阳光/150），阳光大于等于 150 时徽标亮起。',
      ult: '圣光降临（Q）：冷却 20 秒（开局即进入 20 秒冷却），立即在自身半径 300 像素内随机砸下 5 发同 E 的流星，并进入 8 秒特殊状态：期间阳光获取翻倍（自动 50/3 秒、命中 40/发）；每 0.75 秒在自身当前位置向外扩散一圈半透明淡金色光圈（扩散速度为普通弹速的 50%，最大半径 1000 像素）——敌人碰到光圈时每帧受到 20 伤害，自己获得 5 阳光（特殊状态翻倍为 10）。光圈碰到敌人不会消失，扩散至最大半径后消散。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/solarcabbage.png' },
    ],
  },
  {
    id: 'icegodmelon',
    name: '究极冰神西瓜',
    subtitle: 'ULTIMATE WINTER MELON',
    weapon: constants.characters.icegodmelon as WeaponDef,
    codex: {
      attack: '冰瓜投掷：每 0.35 秒向鼠标位置投出一发大小为 150% 的冰神西瓜子弹（【投手子弹】：受重力，解算抛物线弹道，速度为普通子弹的 150%，存在 1.5 秒）。命中不造成伤害并消失，命中时为敌人施加 20 点【冻结值】，并减少 Q 0.3 秒冷却。消失时（命中/落地/寿命到期）冰爆：对半径 75 像素内的敌人造成 300 伤害、施加 20 点【冻结值】并【扩散超时空值】。',
      ability: '极寒弹幕（E）：冷却 8 秒（开局即进入 8 秒冷却），向鼠标方向的 ±10° 内均匀发射 10 发大小为正常 200% 的冰神西瓜子弹。命中不造成伤害并消失；消失时冰爆：对半径 75 像素内的敌人造成 300 伤害、施加 20 点【冻结值】，并直接为其中的敌人施加 3 点【超时空值】。',
      ult: '极寒星云（Q）：冷却 16 秒（开局即进入 16 秒冷却），从自身上方 300 像素处召唤一片青蓝色星云（横向长 300 像素），以 1 倍正常玩家移速持续追踪施放者的当前鼠标上方 300 像素处（实时跟随，接近目标后悬停），存在 8 秒。期间持续在星云的横向 ±150 像素处每 4 帧（1/15 秒）生成 1 发大小为 50%~150% 的冰神西瓜子弹（无初速度，重力下落，存在 1.5 秒）：命中不造成伤害并消失，消失时冰爆：对半径 75 像素内的敌人造成 300 伤害、施加 20 点【冻结值】并【扩散超时空值】。【冻结值】：大于 0 时移速变为正常移速的 75%；大于【冻结临界】时【冻结】（移速为 0 且不能跳跃、不能攻击，持续 1.5 秒后清空冻结值，每【冻结】一次临界 +100）。【超时空值】：不会随时间减少；移速变为正常移速的 0.98^值（与冻结值减速乘算）。达到【传送临界】时立即【传送】。【传送】：造成超时空值×100 点伤害并把超时空值归零，并让超时空值/20 秒内不能 AEQ 移动和闪避，期间不会叠加超时空值，结束控制后的 3 秒内也不会。大于 0 时角色身上持续向外放出淡白色半透明粒子特效。【传送临界】：初始 40，角色每被【传送】一次加 20。【扩散超时空值】：若范围内有【超时空值】> 0 的敌人，则为范围内所有敌人增加 1.5 点【超时空值】。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/icegodmelon.png' },
    ],
  },
  {
    id: 'squashblast',
    name: '究极聚爆窝瓜',
    subtitle: 'ULTIMATE BLAST SQUASH',
    weapon: constants.characters.squashblast as WeaponDef,
    codex: {
      attack: '聚爆猛砸：冷却 1.5 秒。仅当自身位于最靠近自身的敌人的上方时才能施放（无横向限制），瞬移至该敌人的高度，随后对以自身为中心的等腰梯形范围（下底 500、上底 75、高 150 像素）造成 300 点伤害。角色具有二段跳能力（空中可再跳一次）。',
      ability: '聚爆冲刺（E）：冷却 5 秒（开局即进入 5 秒冷却），向鼠标处快速移动至多 500 像素长度，随后获得 1 层【高压聚爆】充能。【高压聚爆】：大于 0 时将普攻替换为【荒芜俯冲】。获得层数无上限，每层可施放一次【荒芜俯冲】。',
      ult: '聚爆狂澜（Q）：冷却 15 秒（开局即进入 15 秒冷却）。仅当自身位于最靠近自身的敌人的上方时才能施放（无横向限制），瞬移至该敌人的高度，随后对以自身为中心的等腰梯形范围（下底 1500、上底 300、高 300 像素）造成 1800 点伤害，并在自身处释放【核爆樱桃爆炸】。【核爆樱桃爆炸】：释放红黑蘑菇云特效（红黑部分等比缩放到高 500 像素），对半径 600 像素范围内的敌人造成 3600 点伤害，同时把半径 500 像素覆盖上一层红黑色【辐射】，并向自身周围一圈射出 36 个核能爆破子弹：子弹速度为正常子弹的 150%、大小为正常子弹的 200%（正常飞行，非【投手子弹】），碰到敌人或地面会爆炸，对半径 150 像素范围造成 300 点伤害。【辐射】：颜色越来越透明，持续 5 秒后消失，期间对碰到的敌人每帧造成（5-存在秒数）点伤害。【荒芜俯冲】：消耗 1 层【高压聚爆】充能，瞬移至最靠近自身的敌人的高度，随后对以自身为中心的等腰梯形范围（下底 500、上底 75、高 150 像素）造成 1800 点伤害。',
    },
    skins: [
      { id: 'classic', name: '经典', file: '/assets/ref/squashblast.png' },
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
