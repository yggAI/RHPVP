/** 全局常量中心：游戏数值、角色配置、联机参数、渲染与 UI。
 * 约定：除算法目的（几何推导、动画曲线、统计口径）外，业务代码不出现魔数——
 * 所有可配置数值一律在本文件维护，经 `constants` 单一对象引用。 */

export const constants = {
  /* ---------------- 仿真：物理与玩法 ---------------- */
  game: {
    tickRate: 60,               // 仿真帧率（DT = 1/tickRate）
    arena: { w: 3200, h: 1800, ground: 1720 }, // 地图尺寸（视野由相机负责）
    maxHp: 24000,               // 初始血量
    roundsToWin: 2,             // 先胜2回合赢下对局
    countdownSec: 3.2,          // 每回合倒计时（含缓冲）
    roundEndSec: 2.6,           // 回合结束展示时长
    gravity: 1800,              // 重力加速度
    moveSpeed: 262.5,           // 走路速度
    accel: 2250,                // 起步加速度
    friction: 2400,             // 静止摩擦
    jumpV: -1000,               // 起跳初速
    coyoteTime: 0.1,            // 土狼时间
    jumpBuffer: 0.12,           // 跳跃预输入缓冲
    maxFall: 1500,              // 下落速度上限
    stamina: { max: 100, regen: 10, dashCost: 25 }, // 体力：上限/恢复10点每秒/闪避消耗
    dash: { distScale: 0.5 },   // 闪避距离 = (|vx| + 移速) × 系数
    hitbox: { halfWidth: 24, height: 63 }, // 角色判定框（半宽/高）
    ringRadius: 34.75,          // 植物光环半径（与 sprite TARGET_MAX/2 + RING_PAD 一致）
    bulletSpeed: 980,           // 标准弹速
    bulletLife: 1.25,           // 标准弹道寿命（秒）
    bulletTypes: ['orb', 'doom', 'doomBig', 'cherry', 'snipe', 'cherryBig', 'spruce', 'star', 'meteor', 'cattail', 'cactus', 'olive', 'oliveBig', 'cabbage', 'sunmeteor', 'icegodmelon', 'smokebomb', 'squashhop'],
    iceMelon: {
      blastR: 75, blastDmg: 300, fzAdd: 20, // 冰瓜弹消失爆炸：75px内300伤害+20冻结值
      spreadAdd: 1.5,                       // 【扩散超时空值】：范围内有超时空值>0的敌人→范围内所有敌人+1.5
    },
    spaceTime: {
      decayPerSec: 0,   // 【超时空值】不衰减
      slowBase: 0.98,   // 移速=正常×0.98^值（与冻结值减速乘算）
      burstAt: 40,      // 【传送临界】初始40，每被【传送】一次+40
      thresholdStep: 20, // 每次被传送后临界+20
      burstDmgPer: 100, // 【传送】伤害系数（每点超时空值100伤害）
      lockPerStv: 20,   // 【传送】锁定时长=值/20 秒：不能AEQ移动和闪避；锁定期+结束后3秒不叠加超时空值
      burstAdd: 3,      // E弹爆炸直接+3
    },
    defaultWeapon: { dmg: 8, cooldown: 0.16 }, // 无武器/占位（orb 弹）
    spawn: { x: 250 },          // 出生点距左右边界
    knockback: { impulse: 60, lift: -140 }, // 受击冲量（水平/上抬）——非【击退子弹】的通用反馈
    hurt: { hit: 0.11, tick: 0.06 }, // 受击僵直：命中类/持续tick类
    burst: { count: 4, interval: 0.15 }, // 连发型武器默认发数/间隔
    pierce: { hitCdFrames: 1 },          // 穿透弹命中冷却帧数（防同帧连续重复结算）
    freeze: { duration: 1.5, critBase: 500, critStep: 100, slowMul: 0.75 }, // 【冻结】时长/临界/每次+100/减速75%
    trackRadius: 150,           // 【追踪子弹】索敌半径
    spruce: { contactRadius: 18, freezeAdd: 1, energyAdd: 1 }, // 究极云杉接触判定/每帧冻结值/每帧能量
    hitFxPerFrame: 3, // 掉血粒子特效：同一角色每帧最多3份（一份=一次粒子爆发）
    sunmeteor: { dropHeight: 900 },  // 太阳神流星起始高度（正上方坠下）
    star: {
      contactRadius: 12,
      fanAngles: [0, 72, -72, 144, -144], // 五向星扇（右/上下72°/144°）
      phaseSec: 0.3, aimMul: 2, slowMul: 0.5, // 0.5倍速飞0.3秒→转向鼠标并加速至2倍
      inFieldCd: 0.5, dmgMul: 3,            // 磁场内普攻冷却/伤害倍率
      scatterGap: 24,                        // 流星散射沿射线错开间距
      scatterSize: 36.75,                    // 流星散射弹绘制尺寸（150%普通子弹）
    },
    magnet: { defaultRadius: 600, tickSec: 0.1, defaultTickDmg: 20 }, // 杨桃磁场默认值
    meteor: { fallSpeed: 1100, dropHeight: 900 }, // 流星坠速/起始高度
    doom: { blastRadius: 400, blastDmg: 1800 },   // [毁灭菇爆炸]
    sweep: { maxAngle: 45, step: 5 },             // 水晶扫射角度序列 0..45..0..-45..0（顶点双发，共38发）
    lock: { animSec: 0.4, growSec: 0.18, shrinkSec: 0.22, dmg: 1000, delaySec: 1 }, // 狙击锁定结算与动画
    platforms: [ // 地图平台（首条为地面，solid 表示可从下方顶头）
      { x: 0, y: 1720, w: 3200, h: 120, solid: true },
      { x: 190, y: 1540, w: 280, h: 26, solid: false },
      { x: 610, y: 1540, w: 280, h: 26, solid: false },
      { x: 1090, y: 1540, w: 280, h: 26, solid: false },
      { x: 1830, y: 1540, w: 280, h: 26, solid: false },
      { x: 2310, y: 1540, w: 280, h: 26, solid: false },
      { x: 2730, y: 1540, w: 280, h: 26, solid: false },
      { x: 660, y: 1420, w: 280, h: 26, solid: false },
      { x: 1150, y: 1420, w: 280, h: 26, solid: false },
      { x: 1770, y: 1420, w: 280, h: 26, solid: false },
      { x: 2260, y: 1420, w: 280, h: 26, solid: false },
      { x: 440, y: 1250, w: 200, h: 24, solid: false },
      { x: 970, y: 1250, w: 200, h: 24, solid: false },
      { x: 1500, y: 1250, w: 200, h: 24, solid: false },
      { x: 2030, y: 1250, w: 200, h: 24, solid: false },
      { x: 2560, y: 1250, w: 200, h: 24, solid: false },
      { x: 760, y: 1080, w: 200, h: 24, solid: false },
      { x: 1150, y: 1080, w: 200, h: 24, solid: false },
      { x: 1850, y: 1080, w: 200, h: 24, solid: false },
      { x: 2240, y: 1080, w: 200, h: 24, solid: false },
      { x: 1450, y: 910, w: 300, h: 24, solid: false },
    ],
  },

  /* ---------------- CPU 行为 ---------------- */
  ai: {
    baseVision: 950,                       // 基础视野半径（狙击经 visionMul 放大）
    defaultPrefDist: 340,                  // 无 ai 配置时的理想距离
    defaultPrefRange: 110,
    prefDelta: 5,                          // 理想距离死区
    holdSec: { min: 1, max: 3 },           // 同向移动持续时长
    flipSec: { min: 0.3, max: 0.7 },       // 反向移动时长
    stuckDelta: 2,                         // 卡墙判定位移
    stuckSec: 1,
    edgeMargin: 90,                        // 贴墙判定
    edgeEscapeSec: 0.55,                   // 贴墙逃生承诺时长
    jumpFoeDy: -90,                        // 敌人在头顶上方该高度时概率起跳
    jumpChanceGround: 0.06, jumpChance: 0.035, // 行为随机跳跃概率
    dodgeView: 800,                        // 躲弹感知半径
    threatRadius: 60,                      // 来弹掠过判定距离
    threatWindowSec: 1.2,                  // 来弹预测窗口
    dodgeActSec: 0.35, dodgeCd: 0.6,       // 躲避执行/冷却
    chaseDelta: 100,                       // 追赶/远离的瞬移阈值
    retargetSec: 2,                        // CPU重新索敌周期（索敌最近的敌人，每2秒重索一次）
    dashCd: { normal: 3, hard: 2, inferno: 1.5, jitter: 0.2 }, // CPU闪避冷却 ±20%
    // CPU 行动前反应延迟表（秒）：普攻/E/Q/闪避
    delays: {
      normal: { shoot: [0.1, 0.4], ability: [0.2, 0.7], ult: [0.2, 0.7], dash: [0.1, 0.4] },
      hard: { shoot: [0.1, 0.2], ability: [0.1, 0.4], ult: [0.2, 0.5], dash: [0.1, 0.3] },
      inferno: { shoot: [0, 0], ability: [0, 0], ult: [0, 0], dash: [0, 0] },
    },
  },

  /* ---------------- 角色数值配置 ---------------- */
  characters: {
    doomgatling: {
      type: 'burst', count: 4, dmg: 300, cooldown: 1.5, interval: 0.15, bullet: 'doom',
      bigEvery: 4, bigDmg: 1800, bigBullet: 'doomBig', bigR: 24.5, bigCd: 4.5,
      ai: { prefDist: 340, prefRange: 110 },
      ability: { kind: 'blastshell', dmg: 1800, cooldown: 5, startCd: 5, bullet: 'doomBig', r: 36.8, sz: 73.5 },
      ult: { kind: 'selfblast', cooldown: 16, startCd: 16, blastR: 400, blastDmg: 1800, stateDur: 8, eCd: 2.5 },
    },
    ultimategatling: {
      type: 'burst', count: 4, dmg: 300, cooldown: 1.5, interval: 0.15, bullet: 'cherry',
      ai: { prefDist: 230, prefRange: 90 },
      ability: { dmg: 900, columns: 4, perColumn: 3, interval: 0.15, cooldown: 6, startCd: 6, bullet: 'cherry' },
      ult: { kind: 'nova', cooldown: 13, startCd: 13, novaCount: 10, novaDmg: 900, bullet: 'cherry', eDmg: 1200, eBullet: 'cherryBig', angles: [10, 20, 30, 40, 50, 60] },
    },
    sniperpea: {
      type: 'auto', dmg: 1000, cooldown: 3, speed: 3920, bullet: 'snipe', life: 2.2,
      ai: { prefDist: 460, prefRange: 120, visionMul: 1.3 },
      ability: { kind: 'lock', dmg: 1000, delay: 1, cooldown: 10, startCd: 10 },
      ult: { dmgPerCharge: 2500, offset: -1000, minCharges: 3, delay: 1 },
    },
    ultimatespruce: {
      type: 'auto', dmg: 4, cooldown: 1.5, bullet: 'spruce', life: 5, // 每帧4伤害（存在时间不变）
      tick: 1 / 60, track: true, // 每帧结算（60fps）
      ai: { prefDist: 320, prefRange: 110 },
      ability: { kind: 'heal', cooldown: 5, startCd: 5, energyEvery: 5, energyGain: 100, qCutDivisor: 200 },
      ult: { kind: 'spruceQ', cooldown: 20, startCd: 20, life: 15, tickDmg: 4, tick: 1 / 60, bullet: 'spruce' }, // Q每帧4伤害
    },
    ultimatestar: {
      type: 'starburst', dmg: 80, cooldown: 1, fieldCooldown: 0.5, bullet: 'star',
      phaseT: 0.3, aimSpdMul: 2,
      track: true,
      ai: { prefDist: 360, prefRange: 110 },
      ability: { kind: 'magnetfield', radius: 600, duration: 5, tick: 0.1, tickDmg: 20, cooldown: 10, startCd: 10 },
      ult: { kind: 'starmeteor', cooldown: 20, startCd: 20, size: 750, blastR: 375, blastDmg: 1800, rays: 36, perRay: 4, scatterDmg: 75, bullet: 'star' },
    },
    magiccattail: {
      type: 'burst', count: 2, dmg: 160, cooldown: 1.5, interval: 0.15, bullet: 'cattail', track: true,
      ai: { prefDist: 300, prefRange: 100 },
      ability: { kind: 'drone', cooldown: 10, startCd: 10 },
      ult: { kind: 'dronstate', cooldown: 15, startCd: 15, stateDur: 8, hitsPer: 3 },
    },
    ultimatecactus: {
      type: 'auto', dmg: 500, cooldown: 1.5, bullet: 'cactus', freezeAdd: 50,
      ai: { prefDist: 340, prefRange: 110 },
      ability: { kind: 'sweep', cooldown: 10, startCd: 10, duration: 1.5, dmg: 500, freezeAdd: 35, bullet: 'cactus' },
      ult: { kind: 'sweepq', cooldown: 20, startCd: 20, duration: 1, dmg: 500, freezeAdd: 35, bullet: 'cactus' },
    },
    ultimatehelmetgatling: {
      type: 'burst', count: 6, dmg: 80, cooldown: 1.5, interval: 0.15, bullet: 'olive', knock: 50,
      ai: { prefDist: 320, prefRange: 110 },
      // E铁幕弹雨：8秒冷却，1.5秒内每帧以当前鼠标方向±10°随机射2发铁橄榄弹（共180发，弹速200%），期间受伤减少50%
      ability: { kind: 'sweepburst', cooldown: 8, startCd: 8, duration: 1.5, perFrame: 2, spread: 10, dmg: 80, bullet: 'olive', knock: 50, dmgRed: 0.5, speedMul: 2 },
      // Q重型橄榄弹：16秒冷却，12连发大子弹（间隔0.15秒，每发实时指向鼠标）；
      // 每发命中冷却1帧、命中敌人5次后消失（可为同一敌人），
      // 消失时向前方180°（与子弹方向夹角±90°）内每18°一个方向、每方向散射6颗小子弹（沿射线依次错开24px，彼此有间隔）
      ult: { kind: 'bigshot', cooldown: 16, startCd: 16, shots: 12, interval: 0.15, dmg: 300, bullet: 'oliveBig', size: 122.5, pierce: 5, knock: 200, life: 1.5, scCount: 6, scStepDeg: 18, scSpanDeg: 180, scDmg: 80, scBullet: 'olive', scKnock: 50 },
    },
    solarcabbage: {
      // 【投手类子弹】：受重力，出膛时按初速度解算击中鼠标位置的抛物线（两解取与水平夹角小的），遇地面消失
      type: 'lob', count: 5, dmg: 300, cooldown: 2, interval: 0.15, bullet: 'cabbage', speedMul: 1.75, lob: true,
      // 阳光系统：每3秒自动获得25阳光；子弹击中敌人获得20阳光；E消耗150；特殊状态期间获取翻倍
      sun: { autoGain: 25, autoInterval: 3, hitGain: 20, costE: 150, stateMul: 2, max: 1500 }, // 阳光上限1500
      ai: { prefDist: 380, prefRange: 120 },
      // E天降神光：无冷却，消耗150阳光，向鼠标位置砸下600px流星（正上方坠下，速度200%弹速），落地对200px内敌人1500伤害；
      // E徽标显示当前阳光数/badgeDenom(150)，阳光>badgeReadyAt(150)时亮
      ability: { kind: 'sunmeteorE', cost: 150, badgeDenom: 150, badgeReadyAt: 150, bullet: 'sunmeteor', size: 600, fallSpeedMul: 2, blastR: 200, blastDmg: 1500 },
      // Q圣光降临：20秒冷却，自身半径300px内随机砸下5发同E的流星，进入8秒特殊状态：
      // 阳光获取翻倍；每0.75秒在自身处扩散淡金色光圈（扩散速度50%弹速，最大半径1000），
      // 敌人碰到光圈每帧受50伤害、自己获得5阳光（特殊状态翻倍为10）；光圈碰到敌人不消失，扩至最大后消散
      ult: { kind: 'sunstate', cooldown: 20, startCd: 20, meteors: 5, meteorSpread: 300, stateDur: 8, auraEvery: 0.75, auraSpeedMul: 0.5, auraMax: 1000, auraDmg: 20, auraSunGain: 5, auraWidth: 12, bullet: 'sunmeteor' },
    },
    icegodmelon: {
      // 【投手子弹】：受重力，出膛时解算击中鼠标位置的抛物线（低弹道），速度为正常子弹的150%
      // 命中不造成伤害并消失（弹伤0），命中为敌人施加20【冻结值】；
      // 消失时（命中/落地/寿命到期）冰爆：半径75内敌人300伤害+20冻结值+【扩散超时空值】
      type: 'lob', count: 1, dmg: 0, cooldown: 0.35, bullet: 'icegodmelon', speedMul: 1.5, life: 1.5, lob: true,
      iceMelon: true, fzAdd: 20, blastR: 75, blastDmg: 300,
      ai: { prefDist: 400, prefRange: 150 },
      // E极寒弹幕：冷却8秒，向鼠标±10°内均匀发射10发同普攻的投手弹（大小200%基准=73.5）；爆炸时改为直接+3【超时空值】
      ability: { kind: 'melonspray', cooldown: 8, startCd: 8, shots: 10, spreadDeg: 10, stAdd: 3, szMul: 2 },
      // Q极寒星云：冷却16秒，自身上方300px召唤青蓝星云（横向长300px），持续追踪当前鼠标上方200px处（75%玩家移速，接近时悬停），存在8秒；
      // 期间持续在星云横向±150px处每帧生成1发50%~150%大小的投手弹（无初速度，重力下落），爆炸同普攻（扩散超时空）
      ult: { kind: 'nebula', cooldown: 16, startCd: 16, dur: 8, spawnUp: 300, width: 300, speedMul: 1, hoverUp: 300, spawnEvery: 4 / 60, /* 每4帧生成1发 */ spawnHalf: 150, sizeMin: 0.5, sizeMax: 1.5 },
    },
    squashblast: {
      // 究极聚爆窝瓜：普攻=聚爆猛砸（瞬移至下方最近地面+以自身为中心的等腰梯形范围伤害）
      // 二段跳；E=聚爆冲刺（向鼠标快速位移≤500px+进入【高压聚爆】）；
      // 高压聚爆期间普攻替换为【荒芜俯冲】（更大梯形范围4500伤害+进入【烟雾弥漫】）；
      // Q=聚爆狂澜（瞬移+超大梯形范围伤害+左右各释放小窝瓜）；
      // 烟雾弥漫期间Q替换为【黑暗降临】（瞬移+梯形伤害+抛出6枚烟雾弹）
      type: 'slam', dmg: 1500, cooldown: 2, speedMul: 1, life: 0,
      slam: true, doubleJump: true,
      ai: { prefDist: 250, prefRange: 120 },
      // E聚爆冲刺：冷却5秒，向鼠标快速位移≤500px，进入【高压聚爆】（≤5秒）
      ability: { kind: 'burstdash', cooldown: 5, startCd: 0, dashLen: 500, pressureDur: 5 },
      // Q聚爆狂澜：冷却15秒，瞬移+超大梯形（1500/300/300）1000伤害+左右各一个小窝瓜（6跳，每跳150px，半径100爆炸150伤害）
      ult: { kind: 'squashquake', cooldown: 15, startCd: 15, trapBottom: 1500, trapTop: 300, trapH: 300, trapDmg: 1000, squashJumps: 6, squashStep: 150, squashBlastR: 100, squashBlastDmg: 150 },
      // 【荒芜俯冲】（高压聚爆期间普攻替换）：梯形（750/150/150）4500伤害，随后进入【烟雾弥漫】5秒
      pressureSlam: { trapBottom: 750, trapTop: 150, trapH: 150, trapDmg: 4500, smokeDur: 5 },
      // 【黑暗降临】（烟雾弥漫期间Q替换）：瞬移+梯形（750/150/150）1500伤害+6枚烟雾弹（15/45/75°左右上抛，碰敌人或地面爆炸，半径300、450伤害）
      darkDescent: { trapBottom: 750, trapTop: 150, trapH: 150, trapDmg: 1500, smokeCount: 6, smokeBlastR: 300, smokeBlastDmg: 450 },
      // 普攻【聚爆猛砸】：梯形（500/75/150）1500伤害
      slamTrap: { trapBottom: 500, trapTop: 75, trapH: 150, trapDmg: 1500 },
    },
  },

  /* ---------------- 联机 ---------------- */
  net: {
    roomTtlSec: 600,       // 房间存活时间（创建/加入/信令均刷新）
    signalKeep: 200,       // 信令列表上限（只保留最近N条）
    nameMaxLen: 16,        // 玩家名截断
    codeLength: 4,         // 房间码长度
    roomCodeAlphabet: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', // 去掉易混淆的 0/O/1/I
    pollIntervalMs: 350,   // 信令轮询间隔
    guestPollMs: 900,      // 房主等待 guest 的房间状态轮询
    relayArmMs: 20000,     // 直连未建立时启用 HTTP 中继兜底的延迟（20秒）
    relayFlushMs: 200,     // 中继合并发送节拍
    inputResend: 5,        // 输入未变化时的兜底重发拍数
    relayErrAlert: 12,     // 中继连续失败N次提示
    pingIntervalMs: 2000,  // RTT 探测间隔
    icePoolSize: 4,
    rtcServers: [ // STUN/TURN：直连优先，跨网络（对称NAT/蜂窝）走公共TURN兜底
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
    ],
  },

  /* ---------------- 大混战 ---------------- */
  melee: {
    arenaMul: 3,          // 地图为当前地图的3倍（宽高与地面同比例）
    minCpus: 3, maxCpus: 21, // 可选CPU数量范围
    spawnGap: 320,        // 随机出生点的最小间距（避免出生重叠）
    layerStep: 225,       // 平台层高（≤跳高277.8px×0.81，保证可跳上）
    layers: 10,           // 金字塔层数
    platW: 420,           // 平台宽度
    gap: 280,             // 同层相邻平台留白（加大：同层中心间距=platW+gap=700）
    margin: 500,          // 边缘组中心离墙距离
    spacing: 800,         // 半场组间距（左半6组，右半镜像）
    groupsPerHalf: 6,     // 每半场每组数（共12组/层）
  },

  /* ---------------- 渲染 / 相机 / 引擎 UI ---------------- */
  ui: {
    viewW: 1600, viewH: 900,   // 玩家取景窗口（世界单位），狙击经 visionMul 放大
    visionZoomLerp: 6,         // 视野倍率平滑过渡速率
    camFollowX: 10, camFollowY: 5, // 相机水平/垂直跟随系数
    pressArbiterMs: 40,        // AD 同按仲裁窗口
    bgFrameMs: 16,             // 后台标签页兜底帧间隔
    enemyIndicator: { margin: 50, edge: 46 }, // 屏幕外敌人指示箭头
    bulletDraw: {  // 子弹默认绘制尺寸（世界单位；普通弹24.5 的百分比见各角色注释）
      small: 24.5, doomBig: 49, cherry: 36.75, cherryBig: 49, spruce: 36.75, star: 36.75,
      cattail: 34, olive: 36.75, oliveBig: 122.5, cabbage: 36.75, icegodmelon: 36.75, squashhop: 30, smokebomb: 30,
    },
    drone: { hoverOffset: 52, landSpeed: 360, followLerp: 8, fallLerp: 6, spawnOffsetY: 200, summonFxY: 160, lifetime: 5, fireInterval: 0.15, speedMul: 1.5, columnGap: 26, bulletDmg: 160, bulletRadius: 12 },
    playerHudRing: 34.75, // HUD/特效常用锚点（角色中心距脚底）
  },
} as const;

export type Constants = typeof constants;
