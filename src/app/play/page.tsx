'use client';

/** 对局页：唯一持有 canvas 与引擎的页面。lobby/hud/result 是页内阶段（引擎驱动切换），
 * 「返回菜单」由引擎 show('menu') 转成路由跳转。
 * 查询参数即对局配置（数据经 URL 共享）：
 *   ?mode=practice&cpu=<index>&diff=<normal|hard|inferno>
 *   ?mode=dummy
 *   ?mode=cricket&c1=<index>&d1=<diff>&c2=<index>&d2=<diff>
 *   ?mode=host&code=<房间码>&token=<房主令牌>   （POST /api/room/create 已在菜单页完成）
 *   ?mode=guest&code=<房间码>&token=<房客令牌>   （POST /api/room/join 已在菜单页完成）
 */

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { initGame, GameApi, ScreenName, CricketCfg } from '@/game/engine';
import { toast } from '@/lib/toast';
import LobbyScreen from '@/components/game/LobbyScreen';
import HudScreen from '@/components/game/HudScreen';
import ResultScreen from '@/components/game/ResultScreen';
import CamCtrl from '@/components/game/CamCtrl';
import MeleeCamCtrl from '@/components/game/MeleeCamCtrl';
import TouchControls from '@/components/game/TouchControls';

function PlayInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const apiRef = useRef<GameApi | null>(null);
  const [phase, setPhase] = useState<ScreenName>('hud'); // 实际只会是 lobby/hud/result
  const [cam, setCam] = useState<number | 'free'>(0);
  const hasPlayerQ = (sp.get('mode') === 'melee' || sp.get('mode') === 'br') && sp.get('player') === '1'; // 大混战/大逃杀玩家参战（猎物）
  const [playerDead, setPlayerDead] = useState(false); // 玩家死亡后才显示跟随CPU/自由移动切换器

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || apiRef.current) return;
    const api = initGame(canvas, {
      show: (s) => {
        if (s === 'menu') { router.push('/'); return; } // 返回菜单 = 离开对局页
        setPhase(s);
      },
      toast,
    });
    apiRef.current = api;

    // 大混战玩家参战：轮询玩家死亡状态（死亡后显示观战切换器）并同步观战cam高亮
    let pollT: ReturnType<typeof setInterval> | null = null;
    if (hasPlayerQ) {
      pollT = setInterval(() => {
        const g = (window as unknown as { __game?: { match?: { players?: Array<{ dead?: boolean }> }, renderer?: { cricketCam?: number | 'free' } } }).__game;
        const p0 = g?.match?.players?.[0];
        if (p0?.dead) setPlayerDead(true);
        const cc = g?.renderer?.cricketCam;
        if (cc != null) setCam((prev) => (prev === cc ? prev : cc));
      }, 250);
    }

    // 查询参数 → 模式分派
    const mode = sp.get('mode');
    try {
      if (mode === 'host') {
        api.hostRoom(sp.get('code') || '', sp.get('token') || '');
      } else if (mode === 'guest') {
        api.guestJoin(sp.get('code') || '', sp.get('token') || '');
      } else if (mode === 'dummy') {
        api.startDummy();
      } else if (mode === 'practice') {
        api.startPractice(Number(sp.get('cpu')), sp.get('diff') || 'hard');
      } else if (mode === 'cricket') {
        const cfg: CricketCfg = {
          c1: Number(sp.get('c1')) || 0,
          d1: sp.get('d1') || 'hard',
          c2: Number(sp.get('c2')) || 0,
          d2: sp.get('d2') || 'hard',
        };
        api.startCricket(cfg);
      } else if (mode === 'melee') {
        const count = Math.max(3, Math.min(20, Number(sp.get('count')) || 5));
        const chars = (sp.get('chars') || '').split(',').map((x) => Number(x) || 0);
        const diffs = (sp.get('diffs') || '').split(',').map((x) => x || 'hard');
        const list = Array.from({ length: count }, (_, i) => ({ char: chars[i] ?? 0, diff: diffs[i] ?? 'hard' }));
        const withPlayer = sp.get('player') === '1';
        const pchar = Number(sp.get('pchar')) || 0;
        api.startMelee({ count, list, player: withPlayer ? { char: pchar } : null });
      } else if (mode === 'br') {
        const n = Math.max(2, Math.min(20, Number(sp.get('n')) || 5));
        const chars = (sp.get('chars') || '').split(',').map((x) => Number(x) || 0);
        const diffs = (sp.get('diffs') || '').split(',').map((x) => x || 'hard');
        const hunters = Array.from({ length: n }, (_, i) => ({ char: chars[i] ?? 0, diff: diffs[i] ?? 'hard' }));
        const withPlayer = sp.get('player') === '1';
        const pchar = Number(sp.get('pchar')) || 0;
        const pc = Number(sp.get('pc')) || 0;
        const pd = sp.get('pd') || 'hard';
        api.startBr({
          n,
          hunters,
          prey: withPlayer ? { char: pchar, player: true } : { char: pc, diff: pd },
        });
      } else {
        router.replace('/');
        return;
      }
    } catch (e: any) {
      toast('进入对局失败：' + (e?.message || e));
      router.replace('/');
      return;
    }

    return () => {
      if (pollT) clearInterval(pollT);
      apiRef.current?.dispose(); // 卸载：拆除会话（断网/停循环），引擎模块状态保留供下次挂载
      apiRef.current = null;
    };
    // 挂载时按查询参数分派一次；依赖数组刻意为空
  }, []);

  const handleCam = (v: number | 'free') => { setCam(v); apiRef.current?.setCricketCam(v); };

  return (
    <div id="app" className="fixed inset-0 bg-[#07090c] text-[#e8ecf1] select-none">
      <canvas ref={canvasRef} id="game-canvas" />

      <div className="game-stage">
        <LobbyScreen
          visible={phase === 'lobby'}
          toast={toast}
          onLeave={() => apiRef.current?.cleanupToMenu()}
        />

        <HudScreen
          visible={phase === 'hud'}
          onDummyBack={() => apiRef.current?.cleanupToMenu()}
        />

        <CamCtrl cam={cam} onCam={handleCam} />

        <ResultScreen
          visible={phase === 'result'}
          showRematch={sp.get('mode') !== 'melee' && sp.get('mode') !== 'br'}
          onRematch={() => apiRef.current?.rematch()}
          onMenu={() => apiRef.current?.cleanupToMenu()}
        />

        <MeleeCamCtrl
          visible={(sp.get('mode') === 'melee' || sp.get('mode') === 'br') && phase === 'hud' && (!hasPlayerQ || playerDead)}
          cam={cam}
          onCam={handleCam}
        />

        <TouchControls />
      </div>
    </div>
  );
}

export default function PlayPage() {
  return (
    <Suspense fallback={null}>
      <PlayInner />
    </Suspense>
  );
}
