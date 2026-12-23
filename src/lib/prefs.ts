/** 本地偏好（选角 / 皮肤 / 操作模式）：引擎与页面共用同一组 localStorage 键。
 * 读取用 React hooks（useSyncExternalStore，SSR 安全：服务端快照返回默认值），
 * 写入经 notify 通知订阅者重渲染。
 * 只能在浏览器阶段读写（页面渲染 / 引擎 initGame 内），SSR 不访问。
 */

import { useSyncExternalStore } from 'react';
import { CHARACTERS } from '@/game/chars';

const KEY_CHAR = 'ga.char';
const KEY_SKIN = 'ga.skin';
const KEY_SKINS = 'ga.skins';
const KEY_CONTROLS = 'ga.controls';

function readInt(key: string, max: number): number {
  const v = Number(localStorage.getItem(key));
  return Number.isFinite(v) && v >= 0 && v <= max ? v : 0;
}

function readSelection(): { char: number; skin: number } {
  return { char: readInt(KEY_CHAR, CHARACTERS.length - 1), skin: readInt(KEY_SKIN, 1) };
}

/** 同步读取（供引擎 initGame 使用；页面渲染请用 useSelection/useSkins/useControlsMode） */
export { readSelection, readSkins, readControlsMode };

function readSkins(): Record<string, number> {
  try {
    const m = JSON.parse(localStorage.getItem(KEY_SKINS) || '{}');
    return m && typeof m === 'object' ? m : {};
  } catch {
    return {}; // 存档损坏按无皮肤记录处理
  }
}

export type ControlsMode = 'pc' | 'mobile' | 'mobile2';

function readControlsMode(): ControlsMode {
  const saved = localStorage.getItem(KEY_CONTROLS);
  if (saved === 'pc' || saved === 'mobile' || saved === 'mobile2') return saved;
  // 未设置过：触屏设备默认移动端操作1
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0 ? 'mobile' : 'pc';
}

/* ---------------- 写入 + 订阅通知 ---------------- */

const listeners = new Set<() => void>();
let selCache: { char: number; skin: number } | null = null;
let skinsCache: Record<string, number> | null = null;
let controlsCache: ControlsMode | null = null;

function invalidate() {
  selCache = skinsCache = controlsCache = null;
  listeners.forEach((l) => l());
}

export function writeSelection(char: number, skin: number) {
  localStorage.setItem(KEY_CHAR, String(char));
  localStorage.setItem(KEY_SKIN, String(skin));
  invalidate();
}

export function writeSkins(map: Record<string, number>) {
  localStorage.setItem(KEY_SKINS, JSON.stringify(map));
  invalidate();
}

export function writeControlsMode(mode: ControlsMode) {
  localStorage.setItem(KEY_CONTROLS, mode);
  invalidate();
}

/* ---------------- React hooks（getSnapshot 必须返回稳定引用，故缓存） ---------------- */

const DEFAULT_SELECTION = { char: 0, skin: 0 };
const EMPTY_SKINS: Record<string, number> = {};
const noopSubscribe = () => () => {};

function subscribePrefs(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function useSelection(): { char: number; skin: number } {
  return useSyncExternalStore(
    subscribePrefs,
    () => (selCache ??= readSelection()),
    () => DEFAULT_SELECTION,
  );
}

export function useSkins(): Record<string, number> {
  return useSyncExternalStore(
    subscribePrefs,
    () => (skinsCache ??= readSkins()),
    () => EMPTY_SKINS,
  );
}

export function useControlsMode(): ControlsMode {
  return useSyncExternalStore(
    subscribePrefs,
    () => (controlsCache ??= readControlsMode()),
    () => 'pc' as const,
  );
}
