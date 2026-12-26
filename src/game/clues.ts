// Papers and marks that lie in the house. Ines writes down what she has looked at properly, or held up to the lens.
import * as THREE from 'three/webgpu';
import { GUESTS, SPOTS, type Clue, type RoomId, type Vec3 } from '../data/house.ts';
import { prop, type Lit } from '../engine/prop.ts';
import type { Game } from './game.ts';

interface Mark { id: Clue; room: RoomId; at: THREE.Vector3[]; far: number }
const V = (p: Vec3) => new THREE.Vector3(...p);
const LYING: { id: Clue; prop: string; spot: { room: RoomId; at: Vec3 }; turn: number; lift: number }[] = [
  { id: 'service', prop: 'service', spot: SPOTS.serviceCard, turn: 1.4, lift: .004 }, { id: 'almanac', prop: 'almanac', spot: SPOTS.almanac, turn: 0, lift: .016 }, { id: 'gardener', prop: 'notes', spot: SPOTS.notes, turn: .12, lift: .004 }, { id: 'watch', prop: 'watch', spot: SPOTS.watch, turn: .5, lift: 0 },
];
export class Clues {
  g: Game; private marks: Mark[]; private gaze = 0; private on: Clue | null = null; lying = new Map<Clue, Lit>();
  constructor(g: Game) {
    this.g = g; this.marks = [{ id: 'chairs', room: 'dining', at: GUESTS.map((s) => new THREE.Vector3(s.seat[0], 1.05, s.seat[2] + (s.face ? .22 : -.22))), far: 2.6 }, { id: 'salt_line', room: 'hall', at: [V(SPOTS.saltLine.at)], far: 3.2 }];
    for (const l of LYING) { const o = prop(g.p.house, l.prop), at = V(l.spot.at); o.position.copy(at); o.position.y += l.lift; o.rotation.y = l.turn; const lit = g.actors.add(o, l.spot.room, .08); this.lying.set(l.id, lit); g.interact.add({ id: 'read:' + l.id, room: l.spot.room, at: at.clone().setY(at.y + .03), slack: .4, can: () => !lit.root.userData.hidden, use: () => { this.learn(l.id); lit.root.userData.hidden = true; g.held.read(l.id === 'gardener' ? 'gardener' : l.prop, at, () => { lit.root.userData.hidden = false; }); } }); this.marks.push({ id: l.id, room: l.spot.room, at: [at], far: 1.25 }); }
  }
  learn(id: Clue) { if (this.g.state.clues.has(id)) return; this.g.state.clues.add(id); this.g.onSound('pencil', null, .5); }
  reset() { for (const l of this.lying.values()) l.root.userData.hidden = false; this.gaze = 0; this.on = null; }
  /** Looking at a mark for a moment, close enough to read it, counts as reading it. */
  update(dt: number) {
    const p = this.g.player; let seen: Clue | null = null; p.aimDir(_a); for (const m of this.marks) { if (m.room !== this.g.room || this.g.state.clues.has(m.id)) continue; for (const at of m.at) { const d = _d.copy(at).sub(p.eye), len = d.length(); if (len > m.far || d.dot(_a) / len < .955) continue; const hit = this.g.p.phys.cast(p.eye, d.divideScalar(len), len, 1 | 2); if (hit && hit.t < len - .45) continue; seen = m.id; } }
    this.gaze = seen && seen === this.on ? this.gaze + dt : 0; this.on = seen; if (seen && this.gaze > .9 && p.speed < 2.5) this.learn(seen);
  }
}
const _a = new THREE.Vector3(), _d = new THREE.Vector3();
