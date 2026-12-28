// The Tide Globe. Its three rings are turned by hand, right where she looks: a tap is one mark, holding the key keeps it
// turning, and the mouse wheel goes both ways. It opens by itself at the moment moon, hour and high water are those of the
// night the shaft rose. The answer lies in src/data/house.ts.
import * as THREE from 'three/webgpu';
import { MOONS, TIDE } from '../data/house.ts';
import { ActorMaterial } from '../engine/material.ts';
import type { SetPiece } from '../engine/sets.ts';
import { CENTRE, DIAL, dialShapes, drawDials, pointers } from './dials.ts';
import type { Game } from './game.ts';

/** Marks on the ring, degrees per mark in the direction its clip turns, its clip and node, the knob that turns along with it, seconds between two marks while the key is held, where its label hangs in the model and where her left hand holds it. */
const RINGS = {
  moon: { n: 8, step: -45, clip: 'SetMoon', node: 'RingMoon', knob: 'KnobMoon', every: .3, tag: [0, 1.2, .62], hold: [-.47, 1.4, .33], says: (i: number) => `Moon: ${MOONS[i]}` },
  hour: { n: 12, step: 30, clip: 'SetHour', node: 'RingHour', knob: 'KnobHour', every: .22, tag: [0, 1.79, .1], hold: [-.49, 1.55, .05], says: (i: number) => `Hour: ${i || 12} o’clock` },
  water: { n: 24, step: -15, clip: 'SetWater', node: 'RingWater', knob: 'KnobWater', every: .16, tag: [0, 1.485, .5], hold: [-.41, 1.52, .16], says: (i: number) => `High water: ${i} ft` },
} as const;
export type Ring = keyof typeof RINGS; export const RING = Object.keys(RINGS) as Ring[];
/** Seconds: how long a held key waits before it repeats, from the last ring to the case, from there to the bookcase, and how long the rings lie still before they count as a wrong answer. */
const WAIT = .38, OPENS = .6, SHELF = 2.4, STILL = 1.6;
const rad = Math.PI / 180, ease = (r: number, dt: number) => 1 - Math.exp(-r * dt), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), mod = (a: number, n: number) => (a % n + n) % n;

export class Globe {
  g: Game; private at: Record<Ring, number> = { moon: 0, hour: 0, water: 0 }; private shown: Record<Ring, number> = { moon: 0, hour: 0, water: 0 }; private tick = 0; private idle = 0; private told = false; /** seconds since the last ring fell into place, -1 before */ private since = -1; private place = new THREE.Matrix4();
  constructor(g: Game) {
    this.g = g; const root = this.piece.root; root.updateMatrixWorld(true); this.place.copy(root.matrixWorld); const world = (p: THREE.Vector3) => this.world(p), stand = world(V(0, 0, 1.17));
    for (const r of RING) {
      const d = DIAL[r], k = RINGS[r], side = d.axis.clone().cross(d.front), rim: THREE.Vector3[] = [], at = V(0, 0, 0), tag = world(V(...k.tag as [number, number, number])), read = world(CENTRE.clone().addScaledVector(d.front, d.r)); for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; if (r === 'hour' && Math.cos(a) < 0) continue; rim.push(world(CENTRE.clone().addScaledVector(d.front, d.r * Math.cos(a)).addScaledVector(side, d.r * Math.sin(a)))); } at.copy(read);
      g.interact.add({ id: 'ring:' + r, room: 'library', at, centre: read, hold: world(V(...k.hold as [number, number, number])), stand, reach: 1.65, slack: 1.3, mesh: () => [this.piece.node(k.node)], can: () => !g.state.is('globe_done'), text: () => k.says(this.mark(r)), how: 'hold to keep turning · mouse wheel turns both ways',
        // the hand goes to the part of the ring she looks at, on her side of the globe
        aim: (eye, look) => { let best = -2; const c = world(_c.copy(CENTRE)); for (const p of rim) { if (r !== 'hour' && (p.x - c.x) * (eye.x - c.x) + (p.z - c.z) * (eye.z - c.z) < 0) continue; const s = _d.copy(p).sub(eye).normalize().dot(look); if (s > best) { best = s; at.copy(p); } } },
        /* from the front the label hangs under the mark that counts */ tag: () => _d.copy(read).sub(g.player.eye).dot(_c.copy(read).sub(world(_e.copy(CENTRE)))) < 0 || r === 'hour' ? tag : at,
        use: () => { this.tick = k.every - WAIT; this.turn(r, 1); }, held: (dt) => { this.tick += dt; if (this.tick >= k.every) { this.tick -= k.every; this.turn(r, 1); } }, wheel: (way) => this.turn(r, way) });
    }
    this.piece.when('scales', () => this.dress());
  }
  private get piece(): SetPiece { return this.g.p.house.set('tideglobe'); }
  private get marks() { return this.g.state.marks; }
  /** What stands at the pointer. */
  mark(r: Ring) { return this.marks[r] ?? 0; }
  /** The case stands open and what lies in it can be taken. */
  get open() { return this.g.state.is('globe_done') && this.since < 0 && !this.piece.playing('OpenCase'); }
  /** Lays the scales on the rings. They are part of them from then on. */
  private dress() {
    const p = this.piece, house = this.g.p.house, refl = house.shared.reflections, scale = new ActorMaterial(refl, { map: drawDials(), roughness: 1 /* no glare of the lamp on the figures */ }), brass = new ActorMaterial(refl, { color: 0xb08a45, metalness: 1, roughness: .34 }), shapes = dialShapes(); scale.name = 'dial'; brass.name = 'pointer'; p.root.updateMatrixWorld(true); const inv = p.root.matrixWorld.clone().invert();
    const lay = (g: THREE.BufferGeometry, m: THREE.Material, on: THREE.Object3D) => { const o = new THREE.Mesh(g, m); o.userData = { room: house.rooms.get('library')!.data, probe: p.probe }; if (on !== p.root) g.applyMatrix4(inv.clone().multiply(on.matrixWorld).invert()); on.add(o); };
    for (const r of RING) { const on = p.node(RINGS[r].node); lay(shapes[r].scale, scale, on); if (shapes[r].brass) lay(shapes[r].brass!, brass, on); } lay(pointers(), brass, p.root);
  }
  private turn(r: Ring, way: number) {
    const s = this.g.state; if (s.is('globe_done')) return; this.at[r] += way; this.marks[r] = mod(this.at[r], RINGS[r].n); this.idle = 0; this.told = false; this.g.onSound(`ring_${r}`, this.world(V(0, 1.4, .5)), .8);
    if (RING.every((k) => this.mark(k) === TIDE[k])) { s.set('globe_done'); this.since = 0; } // no lever, no button: the last ring does it
  }
  private world(p: THREE.Vector3) { return p.applyMatrix4(this.place); }
  update(dt: number) {
    if (this.since >= 0) { const was = this.since, now = this.since += dt, at = this.world(V(0, .45, .5)); if (was < OPENS && now >= OPENS) { this.piece.play('OpenCase'); this.g.onSound('globe_open', at, 1); this.g.onSay('The case under the globe slides open.', 4); /* she looks at the rings, not at her feet */ } if (now >= SHELF) { this.since = -1; this.g.onSound('fit', V(13.5, 5, -1.75), 1); } }
    // a wrong answer costs nothing: the case strains, and something moves under the floor
    else if (!this.told && !this.g.state.is('globe_done') && RING.every((r) => this.mark(r))) { const was = this.idle, now = this.idle += dt; if (was < STILL && now >= STILL) this.g.onSound('grind', this.world(V(0, .45, .5)), .45); if (now >= STILL + 1.1) { this.told = true; this.g.onSound('water_below', V(18, 3.6, -5), .8); } }
    this.show(dt);
  }
  private show(dt: number, now = false) { for (const r of RING) { const d = this.at[r] - this.shown[r], k = RINGS[r]; if (!now && Math.abs(d) < 1e-3) continue; this.shown[r] = now ? this.at[r] : this.shown[r] + d * ease(11, dt); this.piece.spin(k.clip, k.node, this.shown[r] * k.step * rad); this.piece.spin(k.clip, k.knob, this.shown[r] * 1.9); } }
  restore() { for (const r of RING) this.at[r] = this.mark(r); this.since = -1; this.idle = 0; this.told = true; this.piece.pose('OpenCase', this.g.state.is('globe_done') ? 1e9 : 0); this.show(0, true); }
}
const _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
