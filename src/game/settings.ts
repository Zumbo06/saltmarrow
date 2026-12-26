// Comfort and accessibility choices. They live in the browser, apart from the saved game.
import { LENS } from '../data/balance.ts';
import type { Action } from './input.ts';
export interface Settings { stabiliser: number; fov: number; curve: number; reducedMotion: boolean; reducedFlashes: boolean; subtitles: boolean; countRounds: boolean; dot: boolean; volume: number; mouse: number; scale: number; toggles: Partial<Record<Action, boolean>>; asked: boolean }
export const DEFAULTS: Settings = { stabiliser: 1, fov: LENS.fov, curve: LENS.fisheye, reducedMotion: false, reducedFlashes: false, subtitles: true, countRounds: false, dot: false, volume: .8, mouse: 1, scale: .67, toggles: {}, asked: false };
const KEY = 'saltmarrow.settings', LIMITS: Partial<Record<keyof Settings, [number, number]>> = { stabiliser: [0, 1], fov: [LENS.min, LENS.max], curve: [0, 1], volume: [0, 1], mouse: [.2, 3], scale: [.5, .85] };
export function clean(raw: unknown): Settings { const out = structuredClone(DEFAULTS) as unknown as Record<string, unknown>, r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>; for (const k of Object.keys(DEFAULTS)) { const v = r[k], lim = LIMITS[k as keyof Settings]; if (typeof v !== typeof out[k] || v === null) continue; out[k] = lim ? Math.min(lim[1], Math.max(lim[0], Number.isFinite(v) ? v as number : out[k] as number)) : v; } return out as unknown as Settings; }
export function readSettings(): Settings { try { return clean(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return clean(null); } }
export function writeSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private window: the choice lasts until the tab closes */ } }
