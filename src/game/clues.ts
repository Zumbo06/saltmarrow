// Papers and marks that lie in the house. Ines writes down what she has looked at properly, or held up to the lens.
import * as THREE from 'three/webgpu';
import { BELL_ORDER, CARVED, FLOWER_PIPE, GUESTS, MOONS, NIGHT_IT_ROSE, PIPES, ROOM, SPOTS, TIDE, type Clue, type RoomId, type Vec3 } from '../data/house.ts';
import type { Lit } from '../engine/prop.ts';
import type { Game } from './game.ts';

interface Mark { id: Clue; room: RoomId; at: THREE.Vector3[]; far: number; /** one of several that only mean something together */ part?: string }
const V = (p: Vec3) => new THREE.Vector3(...p);
/** What a clue is called beside the key, and what it says: nobody should fail a puzzle because of the handwriting. */
const SAYS: Partial<Record<Clue, [name: string, text: string, seconds: number]>> = {
  service: ['Order of service', `Order of service: ${BELL_ORDER.map((b) => GUESTS.find((g) => g.bird === b)!.name).join(', ')}.`, 7],
  almanac: ['Almanac', `Ringed in red, the ${NIGHT_IT_ROSE}th: ${MOONS[TIDE.moon]} moon, high water ${TIDE.water} ft.`, 7],
  watch: ['Hale’s watch', `It stopped at ${TIDE.hour} o’clock.`, 5], gardener: ['Gardener’s notes', `The flower opens when its bed is cold. That is valve ${PIPES[FLOWER_PIPE].n}.`, 6],
  salt_line: ['', `The salt line on the wall: exactly ${TIDE.water} ft. Somebody has marked it, the ${NIGHT_IT_ROSE}th.`, 5], chairs: ['', 'Every chair has a bird on its back. I have noted who sits where.', 5],
};
const LYING: { id: Clue; spot: { room: RoomId; at: Vec3 }; turn: number; lift: number }[] = [
  { id: 'service', spot: SPOTS.serviceCard, turn: 1.4, lift: .003 }, { id: 'almanac', spot: SPOTS.almanac, turn: 0, lift: .001 }, { id: 'gardener', spot: SPOTS.notes, turn: .12, lift: .001 }, { id: 'watch', spot: SPOTS.watch, turn: -.6, lift: 0 },
];
export class Clues {
  g: Game; private marks: Mark[]; private gaze = 0; private on: Mark | null = null; lying = new Map<Clue, Lit>();
  constructor(g: Game) {
    this.g = g; this.marks = [{ id: 'chairs', room: 'dining', at: GUESTS.map((s) => new THREE.Vector3(s.seat[0], 1.05, s.seat[2] + (s.face ? .22 : -.22))), far: 2.6 }, { id: 'salt_line', room: 'hall', at: [V(SPOTS.saltLine.at), new THREE.Vector3(.05, TIDE.water * .3048, 6.62) /* the red mark on the gauge */], far: 3.2 }];
    for (const c of CARVED) { const b = ROOM[c.room].box, y = b[1] + c.y; this.marks.push({ id: 'carvings', room: c.room, part: c.side, far: 5, at: [c.wall === 'n' ? new THREE.Vector3(c.at, y, b[2]) : c.wall === 's' ? new THREE.Vector3(c.at, y, b[5]) : new THREE.Vector3(c.wall === 'w' ? b[0] : b[3], y, c.at)] }); }
    for (const l of LYING) { const o = g.p.things.get(l.id), at = V(l.spot.at); o.position.copy(at); o.position.y += l.lift; o.rotation.y = l.turn; const lit = g.actors.add(o, l.spot.room, .08); this.lying.set(l.id, lit); g.interact.add({ id: 'read:' + l.id, room: l.spot.room, at: at.clone().setY(at.y + .03), mesh: () => [o], slack: .4, text: () => SAYS[l.id]![0], can: () => !lit.root.userData.hidden, use: () => { this.learn(l.id); g.onSay(SAYS[l.id]![1], SAYS[l.id]![2]); lit.root.userData.hidden = true; g.held.read(l.id, at, () => { lit.root.userData.hidden = false; }); } }); this.marks.push({ id: l.id, room: l.spot.room, at: [at], far: 1.25 }); }
  }
  learn(id: Clue) { if (this.g.state.clues.has(id)) return; this.g.state.clues.add(id); this.g.onSound('pencil', null, .5); }
  reset() { for (const l of this.lying.values()) l.root.userData.hidden = false; this.gaze = 0; this.on = null; }
  /** GDD: ordinary at first. Only somebody who has looked at every one of them sees what they have in common. */
  private piece(m: Mark) { const s = this.g.state.marks; s['carving:' + m.part] = 1; if (CARVED.every((c) => s['carving:' + c.side])) this.learn(m.id); }
  /** Looking at a mark for a moment, close enough to read it, counts as reading it. */
  update(dt: number) {
    const p = this.g.player; let seen: Mark | null = null; p.aimDir(_a); for (const m of this.marks) { if (m.room !== this.g.room || this.g.state.clues.has(m.id) || m.part && this.g.state.marks['carving:' + m.part]) continue; for (const at of m.at) { const d = _d.copy(at).sub(p.eye), len = d.length(); if (len > m.far || d.dot(_a) / len < .955) continue; const hit = this.g.p.phys.cast(p.eye, d.divideScalar(len), len, 1 | 2); if (hit && hit.t < len - .45) continue; seen = m; } }
    this.gaze = seen && seen === this.on ? this.gaze + dt : 0; this.on = seen; if (seen && this.gaze > .9 && p.speed < 2.5) { if (seen.part) this.piece(seen); else { this.learn(seen.id); const s = SAYS[seen.id]; if (s && !s[0]) this.g.onSay(s[1], s[2]); } }
  }
}
const _a = new THREE.Vector3(), _d = new THREE.Vector3();
