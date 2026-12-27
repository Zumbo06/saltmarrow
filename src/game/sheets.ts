// The two papers Ines carries: the printed house plan she pencils in as she goes, and the back of the closure order.
import * as THREE from 'three/webgpu';
import { DOORS, ROOM, ROOMS, type Room, type RoomId } from '../data/house.ts';
import { notes } from '../data/notes.ts';
import type { GameState } from './state.ts';

const HAND = "'Segoe Script','Bradley Hand ITC','Brush Script MT',cursive", PRINT = "Georgia,'Times New Roman',serif", PENCIL = '#1c1b1d', INK = '#10142a', RED = '#8a1410', TYPE = '#3a2f22';
type C = CanvasRenderingContext2D;
let seed = 1; const rnd = (a: number, b: number) => { seed = seed * 16807 % 2147483647; return a + seed / 2147483647 * (b - a); };
function sheet(c: C, w: number, h: number, tone: string) {
  seed = w * 31 + h; c.fillStyle = tone; c.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(110,80,40,${rnd(.01, .05)})`; c.beginPath(); c.arc(rnd(0, w), rnd(0, h), rnd(6, 150), 0, 7); c.fill(); }
  for (const [x0, y0, x1, y1] of [[w / 2, 0, w / 2, h], [0, h / 3, w, h / 3], [0, h * 2 / 3, w, h * 2 / 3]]) { const g = c.createLinearGradient(x0 ? x0 - 7 : 0, y0 ? y0 - 7 : 0, x0 ? x0 + 7 : 0, y0 ? y0 + 7 : 0); g.addColorStop(0, 'rgba(80,58,30,0)'); g.addColorStop(.5, 'rgba(80,58,30,.3)'); g.addColorStop(.56, 'rgba(255,250,235,.35)'); g.addColorStop(1, 'rgba(80,58,30,0)'); c.fillStyle = g; if (x0) c.fillRect(x0 - 7, 0, 14, h); else c.fillRect(0, y0 - 7, w, 14); void x1; void y1; }
}
/** A hand-drawn line: two passes that do not quite agree. */
function stroke(c: C, x0: number, y0: number, x1: number, y1: number, width = 5, colour = PENCIL) { const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 60)); c.strokeStyle = colour; c.lineCap = 'round'; for (const a of [.85, .35]) { c.globalAlpha = a; c.lineWidth = width * (a > .5 ? 1 : .6); c.beginPath(); for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t + rnd(-1.6, 1.6), y = y0 + (y1 - y0) * t + rnd(-1.6, 1.6); if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); } c.globalAlpha = 1; }
function write(c: C, text: string, x: number, y: number, size: number, colour = PENCIL, align: CanvasTextAlign = 'left') { c.font = `bold ${size}px ${HAND}`; c.fillStyle = colour; c.textAlign = align; c.fillText(text, x, y); }
/** Letters from the printer, widely set. */
function print(c: C, text: string, x: number, y: number, size: number, align: CanvasTextAlign = 'center', style = '') { c.font = `${style} ${size}px ${PRINT}`; c.letterSpacing = style ? '0px' : `${size * .09}px`; c.fillStyle = TYPE; c.textAlign = align; c.fillText(text, x, y); c.letterSpacing = '0px'; }
function rule(c: C, x0: number, y0: number, x1: number, y1: number, width = 4) { c.strokeStyle = TYPE; c.lineCap = 'butt'; c.lineWidth = width; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
function wrap(c: C, text: string, width: number): string[] { const out: string[] = []; let line = ''; for (const w of text.split(' ')) { const next = line ? line + ' ' + w : w; if (c.measureText(next).width > width && line) { out.push(line); line = w; } else line = next; } out.push(line); return out; }

/** Where each floor lies on the sheet: pixels a metre, and the house position of its top left corner. */
const FLOORS: Record<NonNullable<Room['plan']>, { k: number; x: number; y: number; ox: number; oz: number; title: string; at: [number, number] }> = {
  ground: { k: 32, x: 72, y: 152, ox: -21, oz: -2, title: 'Ground floor', at: [82, 134] }, upper: { k: 26, x: 800, y: 780, ox: -4, oz: -9.6, title: 'Upper floor', at: [800, 762] }, basement: { k: 26, x: 80, y: 760, ox: -21, oz: -14.2, title: 'Below', at: [80, 744] },
};
export const PLAN = [1536, 1152] as const, PAGE = [1024, 1280] as const;
const STAIRS: { from: RoomId; floor: NonNullable<Room['plan']>; at: [number, number]; text: string }[] = [{ from: 'cellarstair', floor: 'ground', at: [-15.8, -.75], text: 'down' }, { from: 'barstair', floor: 'ground', at: [8.6, -.75], text: 'down' }, { from: 'hiddenstair', floor: 'ground', at: [18.2, -.75], text: 'up' }];
const MARKS: { room: RoomId; at: [number, number]; text: string; done: (s: GameState) => boolean }[] = [
  { room: 'lodge', at: [16.3, 7.6], text: 'recorder', done: () => false }, { room: 'hall', at: [2.4, 2.9], text: 'lift', done: (s) => s.is('lift_down') }, { room: 'kitchen', at: [-17, 5.2], text: 'bells', done: (s) => s.is('bells_done') }, { room: 'library', at: [18.6, -5.4], text: 'globe', done: (s) => s.is('globe_done') }, { room: 'trophy', at: [17.6, 5.2], text: 'gun, held', done: (s) => s.is('grip_done') },
  { room: 'conservatory', at: [-11.4, 12.9], text: 'flower', done: (s) => s.is('flower_open') }, { room: 'boiler', at: [-14, -10], text: 'cold', done: (s) => s.is('boiler_lit') }, { room: 'theatre', at: [-3, -9.2], text: 'table', done: (s) => s.is('clamp_done') }, { room: 'landing', at: [3.6, -1.1], text: 'Hale', done: () => false },
];
export function drawPlan(c: C, s: GameState, here: { x: number; z: number; floor: Room['plan'] }) {
  const [W, H] = PLAN, wrap2 = (t: string, w: number) => { c.font = `18px ${PRINT}`; return wrap(c, t, w / 1.12); }; sheet(c, W, H, '#cfc3a2'); const at = (f: NonNullable<Room['plan']>, x: number, z: number): [number, number] => { const m = FLOORS[f]; return [m.x + (x - m.ox) * m.k, m.y + (z - m.oz) * m.k]; };
  // the printer's part: two floors as the Board had them surveyed. Everything else on the sheet is hers
  for (const [d, w] of [[26, 3], [34, 1.5]]) { c.strokeStyle = TYPE; c.lineWidth = w; c.strokeRect(d, d, W - 2 * d, H - 2 * d); } print(c, 'SALTMARROW HOUSE', W / 2, 82, 38); print(c, 'Plan of the principal floors, surveyed for the Board of Grafts', W / 2, 110, 19, 'center', 'italic');
  { const x = W - 96, y = H - 116; c.beginPath(); c.arc(x, y, 34, 0, 7); c.strokeStyle = TYPE; c.lineWidth = 2; c.stroke(); c.fillStyle = TYPE; c.beginPath(); c.moveTo(x, y - 30); c.lineTo(x + 8, y + 24); c.lineTo(x, y + 15); c.lineTo(x - 8, y + 24); c.fill(); print(c, 'N', x, y - 42, 20); }
  for (const f of Object.keys(FLOORS) as NonNullable<Room['plan']>[]) { const m = FLOORS[f]; if (f !== 'basement') print(c, m.title.toUpperCase(), m.at[0], m.at[1], 20, 'left'); else if (ROOMS.some((r) => r.plan === f && s.seen.has(r.id))) { seed = m.k * 77; write(c, m.title, m.at[0], m.at[1], 38, INK); stroke(c, m.at[0], m.at[1] + 10, m.at[0] + m.title.length * 21, m.at[1] + 8, 3, INK); } }
  for (const r of ROOMS) { const printed = r.plan !== 'basement', been = s.seen.has(r.id); if (!r.plan || !printed && !been) continue; seed = 1000 + r.id.length * 97 + r.id.charCodeAt(0); const [x0, y0] = at(r.plan, r.box[0], r.box[2]), [x1, y1] = at(r.plan, r.box[3], r.box[5]);
    if (been) { c.save(); c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); c.clip(); c.strokeStyle = 'rgba(50,48,50,.2)'; c.lineWidth = 2; for (let d = -(y1 - y0); d < x1 - x0; d += 15) { c.beginPath(); c.moveTo(x0 + d + rnd(-2, 2), y1); c.lineTo(x0 + d + (y1 - y0), y0 + rnd(-2, 2)); c.stroke(); } c.restore(); }
    for (const [ax, z, u0, u1, i] of [['x', y0, x0, x1, r.box[2]], ['x', y1, x0, x1, r.box[5]], ['z', x0, y0, y1, r.box[0]], ['z', x1, y0, y1, r.box[3]]] as const) {
      const gaps = DOORS.filter((d) => d.rooms.includes(r.id) && (d.kind !== 'bookcase' && !d.rooms.includes('hiddenstair') || d.rooms.every((q) => s.seen.has(q))) && d.along === ax && Math.abs((ax === 'x' ? d.at[2] : d.at[0]) - i) < .5 && !(d.id === 'main_stairs' && r.id === 'hall')).map((d) => { const p = at(r.plan!, d.at[0], d.at[2]), c0 = ax === 'x' ? p[0] : p[1], h = d.w / 2 * FLOORS[r.plan!].k; return [c0 - h, c0 + h] as const; }).sort((a, b) => a[0] - b[0]);
      let u: number = u0; const line = (a: number, b: number) => { const p: [number, number, number, number] = ax === 'x' ? [a, z, b, z] : [z, a, z, b]; if (printed) rule(c, ...p); else stroke(c, ...p, 6); }; for (const [a, b] of [...gaps, [u1, u1] as const]) { if (a > u + 2) line(u, a); u = Math.max(u, b); }
    }
    const small = r.id === 'lodge' || r.id === 'cellar', y = r.id === 'cellar' ? (y0 + y1) / 2 + 12 : y0 + (small ? 30 : 42); if (printed) wrap2(r.name.toUpperCase(), Math.max(90, x1 - x0 - 14)).forEach((l, i) => print(c, l, (x0 + x1) / 2, y + i * 20, small ? 15 : 18)); else write(c, r.name, (x0 + x1) / 2, y, small ? 25 : 34, INK, 'center');
  }
  for (const m of STAIRS) if (s.seen.has(m.from)) { const [x, y] = at(m.floor, ...m.at); seed = x | 0; for (let i = 0; i < 6; i++) stroke(c, x - 45 + i * 16, y - 14, x - 45 + i * 16, y + 14, 3); write(c, m.text, x + 52, y + 10, 24); }
  for (const m of MARKS) { const p = ROOM[m.room].plan; if (!p || !s.seen.has(m.room)) continue; const [x, y] = at(p, ...m.at); seed = x | 0; const text = m.room === 'boiler' && s.is('boiler_lit') ? 'lit' : m.text, done = m.done(s) && m.room !== 'boiler'; write(c, text, x, y, 30, RED, 'center'); if (done) stroke(c, x - 42, y - 8, x + 42, y - 11, 4, RED); }
  // doors she has tried, and why they would not open
  for (const d of DOORS) { if (d.kind === 'open' || d.id === 'lift_well' || !s.marks['tried:' + d.id] && !s.opened.has(d.id)) continue; const room = d.rooms.find((r) => ROOM[r].plan && s.seen.has(r)); if (!room) continue; const f = ROOM[room].plan!, [x, y] = at(f, d.at[0], d.at[2]); seed = x | 0; const why = s.opened.has(d.id) || !s.marks['tried:' + d.id] ? '' : d.lock?.type === 'item' ? s.has(d.lock.item) ? '' : { heron_key: 'heron', eel_key: 'eel', crank_handle: 'no crank' }[d.lock.item as string] ?? '' : d.id === 'front' ? 'shut' : d.opensFrom ? 'barred' : ''; if (!why) continue; stroke(c, x - 13, y - 13, x + 13, y + 13, 6, RED); stroke(c, x - 13, y + 13, x + 13, y - 13, 6, RED); write(c, why, x + 20, y + (d.along === 'x' ? -14 : 9), 30, RED); }
  if (here.floor) { const [x, y] = at(here.floor, here.x, here.z); c.strokeStyle = INK; c.lineWidth = 6; c.beginPath(); c.arc(x, y, 15, .3, 6.9); c.stroke(); c.fillStyle = INK; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); }
}
export function drawNotes(c: C, s: GameState) {
  const [W, H] = PAGE; sheet(c, W, H, '#cdc1a0'); c.save(); c.globalAlpha = .07; c.translate(W, 0); c.scale(-1, 1); write(c, 'BOARD OF GRAFTS', W / 2, 150, 74, '#000', 'center'); write(c, 'ORDER OF CLOSURE', W / 2, 240, 56, '#000', 'center'); c.fillStyle = RED; c.beginPath(); c.arc(W * .77, H * .87, 105, 0, 7); c.fill(); c.restore();
  let size = 40, lines: { text: string[]; done: boolean }[] = []; for (;; size -= 2) { c.font = `bold ${size}px ${HAND}`; lines = notes(s).map((n) => ({ text: wrap(c, n.text, W - 150), done: n.done })); const tall = lines.reduce((a, l) => a + l.text.length * size * 1.22 + size * .5, 110); if (tall < H - 40 || size <= 24) break; }
  let y = 96; for (const l of lines) { seed = 99 + y; l.text.forEach((t, i) => { const tilt = rnd(-.006, .006); c.save(); c.translate(i ? 96 : 66, y); c.rotate(tilt); c.globalAlpha = l.done ? .55 : 1; write(c, t, 0, 0, size, INK); if (l.done) { const w = c.measureText(t).width; stroke(c, -6, -size * .28, w + 6, -size * .34, 4, INK); } c.restore(); y += size * 1.22; }); y += size * .5; }
}
/** A sheet that is only drawn again when she takes it out. */
export class Sheet { canvas = document.createElement('canvas'); texture: THREE.CanvasTexture; private c: C; constructor(size: readonly [number, number]) { [this.canvas.width, this.canvas.height] = size; this.c = this.canvas.getContext('2d')!; this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 8; } draw(fn: (c: C) => void) { fn(this.c); this.texture.needsUpdate = true; } }
