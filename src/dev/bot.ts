// Plays the game through the same keys a person uses, without drawing. Only loaded by the test tools.
import * as THREE from 'three/webgpu';
import type { Action } from '../game/input.ts';
import type { Game } from '../game/game.ts';
import type { DoorView } from '../game/doors.ts';
import { ROOM, type RoomId } from '../data/house.ts';
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export class Bot {
  g: Game; log: string[] = []; dt = 1 / 60;
  constructor(g: Game) { this.g = g; g.p.input.enabled = true; g.onSay = (t) => this.log.push('say: ' + t); }
  key(code: string, on: boolean) { dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code })); }
  ticks = 0; tick(n = 1) { for (let i = 0; i < n; i++) { this.g.tick(this.dt); this.ticks++; } }
  wait(s: number) { this.tick(Math.round(s / this.dt)); }
  press(a: Action, s = .1) { this.g.p.input.set(a, true); this.wait(s); this.g.p.input.set(a, false); this.tick(); }
  /** Turns gun and body towards a point the way a hand on a mouse would. */
  look(x: number, y: number, z: number) { const p = this.g.player; for (let i = 0; i < 240; i++) { const e = p.eye, dx = x - e.x, dz = z - e.z, yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(y - e.y, Math.hypot(dx, dz)), a = wrap(yaw - p.yaw), b = pitch - p.pitch; if (Math.abs(a) < .02 && Math.abs(b) < .02) return true; p.aimYaw += Math.max(-.12, Math.min(.12, wrap(yaw - p.aimYaw) + a * .3)); p.aimPitch = Math.max(-1.3, Math.min(1.3, p.aimPitch + Math.max(-.08, Math.min(.08, pitch - p.aimPitch + b * .3)))); this.tick(); } return false; }
  /** Walks through points on the floor. Returns where it got stuck, or null. */
  go(points: [number, number][], fast = false): string | null {
    const p = this.g.player; for (const [x, z] of points) { let best = 1e9, stale = 0; for (;;) { const dx = x - p.feet.x, dz = z - p.feet.z, d = Math.hypot(dx, dz); if (d < .22) break; const yaw = Math.atan2(-dx, -dz); p.yaw = p.aimYaw = p.yaw + Math.max(-.14, Math.min(.14, wrap(yaw - p.yaw))); p.aimPitch *= .9; p.pitch *= .9; const ahead = Math.abs(wrap(yaw - p.yaw)) < .5; this.key('KeyW', ahead); if (fast) this.key('ShiftLeft', ahead); this.tick(); if (d < best - .02) { best = d; stale = 0; } else if (++stale > 150) { this.key('KeyW', false); this.key('ShiftLeft', false); return `stuck at ${p.feet.toArray().map((v) => v.toFixed(2))} in ${this.g.room} on the way to ${x},${z}`; } } }
    this.key('KeyW', false); this.key('ShiftLeft', false); this.wait(.25); return null;
  }
  /** Finds its own way through the rooms, opening the doors the lock rules allow. */
  to(target: THREE.Vector3, room = this.g.p.house.roomAt(this.vec(target.x, target.y + .5, target.z)), fast = true): string | null {
    const g = this.g, way = g.doors.route(g.room, room, (v, r) => v.amount > .9 || g.state.pass(v.def.id, r) === 'open' && (v.def.kind !== 'shutter' || r === 'hall')); if (!way) return `no open way from ${g.room} to ${room}`;
    for (const d of way) { const v = g.doors.get(d.id), ax = d.along === 'x', mid = ROOM[g.room].box, s = Math.sign(ax ? (mid[2] + mid[5]) / 2 - d.at[2] : (mid[0] + mid[3]) / 2 - d.at[0]) || 1, side = (k: number) => this.vec(d.at[0] + (ax ? 0 : k), d.at[1], d.at[2] + (ax ? k : 0)); let e: string | null; if (v.amount < .9) { e = this.use('door:' + d.id, d.kind === 'shutter' ? 5 : .1); if (e) return e; for (let i = 0; i < 400 && v.amount < .98; i++) this.tick(); if (v.amount < .9) return `${d.id} did not open (${v.amount.toFixed(2)})`; } e = this.walk(side(s * .8), fast) ?? this.walk(side(-s * .7), fast); if (e) return e; }
    return this.walk(target, fast);
  }
  /** Straight along the floor, without touching doors. */
  private walk(target: THREE.Vector3, fast: boolean): string | null { const way = this.g.p.nav.path(this.g.player.feet, target); return way ? this.go(way.map((w): [number, number] => [w.x, w.z]), fast) : `no floor to ${target.toArray().map((v) => v.toFixed(1))} from ${this.at()}`; }
  /** Walks to a usable thing and uses it. Doors are used from the room the bot can already stand in. */
  use(id: string, hold = .1): string | null {
    const g = this.g, u = g.interact.list.get(id); if (!u) return `${id} is not there`; if (!id.startsWith('door:') || g.doors.get(id.slice(5)).def.kind === 'shutter') return this.to(u.stand ?? u.at.clone().setY(this.floorUnder(u.at)), Array.isArray(u.room) ? u.room[0] : u.room) ?? this.act(id, hold);
    const v = g.doors.get(id.slice(5)), d = v.def, ax = d.along === 'x', open = (w: DoorView, r: RoomId) => w !== v && (w.amount > .9 || g.state.pass(w.def.id, r) === 'open' && (w.def.kind !== 'shutter' || r === 'hall')); const from = d.rooms.filter((r) => g.doors.route(g.room, r, open)).sort((a, b) => g.doors.route(g.room, a, open)!.length - g.doors.route(g.room, b, open)!.length)[0]; if (!from) return `no open way to ${id}`;
    const b = ROOM[from].box, s = Math.sign(ax ? (b[2] + b[5]) / 2 - d.at[2] : (b[0] + b[3]) / 2 - d.at[0]) || 1; return this.to(this.vec(d.at[0] + (ax ? 0 : s * .8), d.at[1], d.at[2] + (ax ? s * .8 : 0)), from) ?? this.act(id, hold);
  }
  private floorUnder(p: THREE.Vector3) { return this.g.p.nav.floor(p, 'small', 2.6)?.y ?? p.y; }
  /** Looks at a usable thing within reach, checks that the hand finds it, and uses it. */
  act(id: string, hold = .1): string | null { const u = this.g.interact.list.get(id); if (!u) return `${id} is not there`; { const p = u.centre ?? u.at; this.look(p.x, p.y, p.z); } this.tick(4); const n = this.g.interact.near, f = (v: THREE.Vector3) => v.toArray().map((c) => c.toFixed(2)); if (n?.id !== id) return `${id}: hand goes to ${n?.id ?? 'nothing'} from ${f(this.g.player.eye)} (target ${f(u.at)})`; this.press('use', hold); return null; }
  at() { return `${this.g.room} ${this.g.player.feet.toArray().map((v) => v.toFixed(2))}`; }
  /** Draws for real. The render passes run once per animation frame, so every drawn frame has to wait for one. */
  async draw(n = 40, dt = this.dt) { for (let i = 0; i < n; i++) { await new Promise(requestAnimationFrame); this.g.frame(dt); } }
  async loaded() { const h = this.g.p.house; await Promise.all([h.sharp, ...[...h.rooms.values()].map((r) => r.loading)]); } vec(x: number, y: number, z: number) { return new THREE.Vector3(x, y, z); }
}
