'use client';

/** 主菜单：模式入口 + 房间创建/加入。联机的 POST 在此发起，
 * 返回的 code/token 经 URL 查询参数传给 /play 页面（数据共享约定）。
 */

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CHARACTERS } from '@/game/chars';
import { useSelection } from '@/lib/prefs';
import { toast } from '@/lib/toast';
import StageScaler from '@/components/game/StageScaler';

function MenuInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const sel = useSelection();
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState<'' | 'create' | 'join'>('');

  // 显示当前角色：优先 URL 查询参数（/select 选完后带回），否则读本地偏好
  const qChar = sp.get('char');
  const char = qChar != null && Number.isInteger(Number(qChar)) ? Number(qChar) : sel.char;
  const c = CHARACTERS[char] || CHARACTERS[0];

  const postRoom = async (path: string, body: Record<string, unknown>) => {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || '请求失败');
    return data;
  };

  const createRoom = async () => {
    setBusy('create');
    try {
      const r = await postRoom('/api/room/create', { name: 'HOST', char: sel.char, skin: sel.skin });
      router.push(`/play?mode=host&code=${r.code}&token=${r.token}`);
    } catch (e: any) {
      toast('创建房间失败：' + (e?.message || e));
      setBusy('');
    }
  };

  const joinRoom = async () => {
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 4) { toast('请输入 4 位房间码'); return; }
    setBusy('join');
    try {
      const r = await postRoom('/api/room/join', { code, name: 'GUEST', char: sel.char, skin: sel.skin });
      router.push(`/play?mode=guest&code=${r.code}&token=${r.token}`);
    } catch (e: any) {
      toast('加入失败：' + (e?.message || e));
      setBusy('');
    }
  };

  return (
    <>
      <StageScaler />
      <div className="game-stage">
        <section id="menu" className="game-screen active">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
            <div className="g-panel" style={{ position: 'relative' }}>
              <h1 className="g-logo">究极植物<span>PVP</span></h1>
              <p className="g-tagline">选角色与皮肤 · 1v1 实时平台对战</p>
              <div className="g-menu-actions">
                <Link id="btn-charselect" href="/select" className="g-btn primary">选择角色</Link>
                <button id="btn-create" className="g-btn" disabled={busy === 'create'} onClick={createRoom}>创建房间</button>
                <Link id="btn-practice" href="/practice" className="g-btn">单人练习</Link>
                <button id="btn-dummy" className="g-btn" onClick={() => router.push('/play?mode=dummy')}>木桩模式</button>
                <Link id="btn-cricket" href="/cricket" className="g-btn">斗蛐蛐</Link>
                <Link id="btn-melee" href="/melee" className="g-btn">大混战</Link>
                <Link id="btn-br" href="/br" className="g-btn">大逃杀</Link>
                <Link id="btn-settings" href="/settings" className="g-btn">设置</Link>
                <div className="g-join-row">
                  <input
                    id="join-code"
                    maxLength={4}
                    placeholder="房间码"
                    autoComplete="off"
                    spellCheck={false}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 4))}
                    onKeyDown={(e) => { if (e.key === 'Enter') joinRoom(); }}
                  />
                  <button id="btn-join" className="g-btn" disabled={busy === 'join'} onClick={joinRoom}>加入</button>
                </div>
              </div>
              <p className="g-hint">创建房间后把 4 位房间码发给朋友，双方在线即可开战。</p>
            </div>
            <p className="g-menu-char-hint">
              当前角色：<b id="menu-char-name">{c.name} · {c.subtitle}</b>
            </p>
            <Link id="btn-codex" href="/codex" className="g-btn ghost g-codex-btn">植物图鉴</Link>
          </div>
        </section>
      </div>
    </>
  );
}

export default function Home() {
  return (
    <Suspense fallback={null}>
      <MenuInner />
    </Suspense>
  );
}
