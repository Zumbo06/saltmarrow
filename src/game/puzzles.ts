// The machines of the house: what each one does when a hand works it, and how it stands after a spool is loaded.
// Answers live in src/data/house.ts. A mistake costs time, ammunition or nerve, never progress.
import * as THREE from 'three/webgpu';
import { BELL_ORDER, BIRDS, CLAMP_ANSWER, CLAMPS, FLOWER_PIPE, GRIP, GUESTS, PIPES, SPOTS, TIDE, VOICE_ORDER, type Bird, type ItemId, type RoomId, type Vec3 } from '../data/house.ts';
import { prop, type Lit } from '../engine/prop.ts';
import type { SetPiece } from '../engine/sets.ts';
import { pickup } from '../data/sounds.ts';
import type { Game } from './game.ts';
import type { Usable } from './interact.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), rad = Math.PI / 180, ease = (r: number, dt: number) => 1 - Math.exp(-r * dt);
/** Bird plates of the bell board from east to west, as the model has them. */
const PLATES: Record<Bird, number> = { heron: -16.2, owl: -16.52, swan: -16.84, crow: -17.16, gull: -17.48, cormorant: -17.8 };
/** Rings of the globe: marks on the ring, degrees per mark in the direction its clip turns, its clip and node, and where its handle is. */
const RINGS = { moon: { n: 8, step: -45, clip: 'SetMoon', node: 'RingMoon', knob: 'KnobMoon', at: [18.12, 4.65, -5.38] }, hour: { n: 12, step: 30, clip: 'SetHour', node: 'RingHour', knob: 'KnobHour', at: [18.25, 4.65, -5.2] }, water: { n: 24, step: -15, clip: 'SetWater', node: 'RingWater', knob: 'KnobWater', at: [18.44, 4.66, -5.09] } } as const;
type Ring = keyof typeof RINGS; const RING = Object.keys(RINGS) as Ring[];
/** Water column of the boiler: the two marks, and how fast it moves per second. */
export const FEED = { low: .675, high: 1.65, start: 1, up: .15, down: .24, seconds: 40 } as const;
const SLOTS: Vec3[] = [[4.64, 1.29, 1.79], [4.64, 1.4, 1.58], [4.64, 1.51, 1.39]];
/** What is on the cylinders. Each voice asks for the next one by name; the labels say the same. */
export const VOICES: Record<number, [string, string]> = {
  1: ['Cornelius Orrin', 'The shaft rose eleven feet tonight. It is not rising towards us, it is rising past us. Fetch my son. Tobias, tell them how it feels.'],
  2: ['Isolde Orrin', 'Every graft in this house is one body now, and I made the stitches. Let whoever hears this come down and see. Open the lift, Cornelius.'],
  3: ['Tobias Orrin', 'It does not hurt, Father. It is only very crowded. There is singing under the floor. Ask Mother. Ask Isolde what she put in me.'],
};

export class Puzzles {
  g: Game; private rings: Record<Ring, number> = { moon: 0, hour: 0, water: 0 }; private shown: Record<Ring, number> = { moon: 0, hour: 0, water: 0 }; private needles = { arm: 50, door: 50 }; /** the marrow flower */ petals: 'shut' | 'opening' | 'open' | 'closing' = 'shut'; private cooling = 0; private valves: { lit: Lit; to: number }[] = []; private cylinders: Lit[] = []; private plate = 0; private later: { t: number; fn: () => void }[] = []; /** a recording is running */ playing = false; private tick = 0;
  /** the boiler while it is being fed */ level: number = FEED.start; fed = 0; cranking = false; /** seconds until the pressure is back */ blown = 0; private half = false; private wheel = 0;
  constructor(g: Game) {
    this.g = g; for (const b of BIRDS) this.use('bell:' + b, 'kitchen', V(PLATES[b], 1.68, 5.4), () => this.ring(b), () => !this.is('bells_done'));
    this.keep('heron_key', 'kitchen', V(-17.01, .55, 5.55), 'bellboard', 'HeronKey', () => this.is('bells_done') && !this.set('bellboard').playing('Deliver'));
    for (const r of RING) this.use('ring:' + r, 'library', V(...RINGS[r].at as Vec3), () => { this.tick = 0; this.turn(r); }, () => !this.is('globe_done'), (dt) => { this.tick += dt; if (this.tick > .42) { this.tick = .1; this.turn(r); } });
    this.use('globe:case', 'library', V(18.19, 4.22, -5.1), () => this.tryCase(), () => !this.is('globe_done'), undefined, V(17.93, 4, -4.68), 1.2, () => [this.set('tideglobe').node('CaseFront')] /* she looks down on it past the globe */);
    const FRONT = V(18.08, 4, -4.88), open = () => this.is('globe_done') && !this.set('tideglobe').playing('OpenCase'); this.keep('cylinder1', 'library', V(18.43, 4.33, -5.5), 'tideglobe', 'Cylinder1', open, undefined, FRONT); this.keep('crank_handle', 'library', V(18.62, 4.28, -5.36), 'tideglobe', 'CrankHandle', open, undefined, FRONT);
    for (const [k, x] of [['A', 17.9], ['B', 17.5], ['C', 17.1]] as const) this.use('grip:' + k, 'trophy', V(x, .72, 5.58), () => this.valve(k), () => !this.is('grip_done') && !this.later.length);
    this.keep('huntsman', 'trophy', V(...SPOTS.grip.at), 'steamarm', 'Gun', () => this.is('grip_done') && !this.set('steamarm').playing('Release'));
    PIPES.forEach((_, i) => { const o = prop(g.p.house, 'valve'); o.position.set(-7.2 + i * .5, 1.15, 6.64); this.valves.push({ lit: g.actors.add(o, 'conservatory', .1), to: 0 }); this.use('pipe:' + i, 'conservatory', o.position.clone(), () => this.pipe(i), undefined, undefined, undefined, undefined, () => [o]); });
    this.keep('cylinder2', 'conservatory', V(...SPOTS.flowerMouth.at), 'flower', 'Cylinder2', () => this.petals === 'open');
    this.use('feed', 'boiler', V(...SPOTS.feed.at), () => { if (!g.state.has('crank_handle')) { this.dead(SPOTS.feed.at); g.interact.drop(); } }, () => !this.is('boiler_lit') && this.blown <= 0, () => { if (g.state.has('crank_handle')) this.cranking = true; });
    this.keep('galvanic_cell', 'boiler', V(-15.36, -2.6, -8.98), 'boiler', 'GalvanicCell', () => this.is('boiler_lit'), 'TakeCell');
    this.use('table:cell', 'theatre', V(...SPOTS.xray.at), () => { if (!this.is('boiler_lit') || !g.state.take('galvanic_cell')) return this.dead(SPOTS.xray.at); g.state.set('cell_fitted'); g.onSound('xray', this.v(SPOTS.xray.at), 1); }, () => !this.is('cell_fitted'));
    CLAMPS.forEach((c, i) => this.use('clamp:' + i, 'theatre', V(-3 + c.x, -2.35, -9.4 + c.z), () => this.clamp(i), () => !this.is('clamp_done') && !this.set('operatingtable').playing('Release' + (i + 1))));
    SLOTS.forEach((p, i) => this.use('voice:' + i, 'hall', V(...p), () => this.slot(i), () => !this.is('voices_done') && !this.playing, undefined, V(4.62, .1, 2.6)));
    for (const n of [1, 2, 3]) { const o = g.p.things.lay('cylinder' + n); this.cylinders.push(g.actors.add(o, 'hall', .1)); }
    this.use('recorder', 'lodge', V(...SPOTS.recorder.at), () => this.record(), () => !this.set('recorder').playing('Record') && !this.set('recorder').playing('FitSpool'));
  }
  // ---- small helpers
  private is(f: Parameters<Game['has']>[0]) { return this.g.state.is(f); }
  private set(n: string): SetPiece { return this.g.p.house.set(n); }
  private get marks() { return this.g.state.marks; }
  private v(p: Vec3) { return V(...p); }
  private use(id: string, room: RoomId | RoomId[], at: THREE.Vector3, use: () => void, can?: () => boolean, held?: Usable['held'], stand?: THREE.Vector3, slack = .7, mesh?: Usable['mesh']) { this.g.interact.add({ id, room, at, use, can, held, slack, stand, mesh }); }
  /** Something that is part of a model until Ines takes it. */
  private keep(item: ItemId, room: RoomId, at: THREE.Vector3, piece: string, node: string, can: () => boolean, clip?: string, stand?: THREE.Vector3) {
    this.use('take:' + item, room, at, () => { const s = this.g.state; if (!s.give(item)) return this.g.onSound('stuck', at, .3); s.taken.add('kept:' + item); const gone = () => { this.set(piece).node(node).visible = false; }; if (clip) this.set(piece).play(clip, { done: gone }); else gone(); this.g.onSound(pickup(item), at, .9); }, () => can() && !this.g.state.taken.has('kept:' + item), undefined, stand, 1, () => [this.set(piece).node(node)]);
    this.kept.push(() => { this.set(piece).when('gone:' + node, () => { this.set(piece).node(node).visible = !this.g.state.taken.has('kept:' + item); }); });
  }
  private kept: (() => void)[] = [];
  private dead(at: Vec3) { this.g.onSound('stuck', this.v(at), .6); }
  private after(t: number, fn: () => void) { this.later.push({ t, fn }); }

  // ---- the bell board
  private ring(b: Bird) {
    const n = this.marks.bells ?? 0, right = b === BELL_ORDER[n], at = V(PLATES[b], 2.25, 5.36); this.set('bellboard').play('Ring' + b[0].toUpperCase() + b.slice(1)); this.g.onSound(`bell_${b}`, at, 1); this.g.noise(at, 9);
    this.marks.bells = right ? n + 1 : b === BELL_ORDER[0] ? 1 : 0; if (!right && n > 0) this.after(1.4, () => this.g.onSound('bell_far', V(9, 5.5, -2), 1)); // a bell answers from an empty room upstairs
    if (this.marks.bells === BELL_ORDER.length) { this.g.state.set('bells_done'); this.after(1, () => { this.set('bellboard').play('Deliver'); this.g.onSound('dumbwaiter', V(-17, .8, 5.6), .9); }); }
  }
  // ---- the tide globe
  private turn(r: Ring) { this.rings[r]++; this.marks[r] = this.rings[r] % RINGS[r].n; this.g.onSound(`ring_${r}`, V(...RINGS[r].at as Vec3), .9); }
  private tryCase() {
    const at = V(18.43, 4.41, -5.43); if (RING.every((r) => (this.marks[r] ?? 0) === TIDE[r])) { this.g.state.set('globe_done'); this.set('tideglobe').play('OpenCase'); this.g.onSound('globe_open', at, 1); this.after(1.8, () => this.g.onSound('fit', V(13.5, 5, -1.75), 1)); return; }
    this.g.onSound('grind', at, 1); this.after(1.1, () => this.g.onSound('water_below', V(18, 3.6, -5), .9)); this.g.noise(at, 12); for (const r of RING) { this.rings[r] = 0; this.marks[r] = 0; }
  }
  // ---- the arm that holds the shotgun
  private valve(k: 'A' | 'B' | 'C') {
    const used = this.marks.grip ?? 0, bit = { A: 1, B: 2, C: 4 }[k], at = V({ A: 17.9, B: 17.5, C: 17.1 }[k], .7, 5.63), piece = this.set('steamarm'); if (used & bit) return this.g.onSound('stuck', at, .4); this.marks.grip = used | bit; this.marks['learned:' + k] = 1; piece.play('Turn' + k); this.g.onSound(`grip_${k}`, at, .9);
    this.marks.arm = (this.marks.arm ?? GRIP.start) + GRIP.valves[k].arm; this.marks.door = (this.marks.door ?? GRIP.start) + GRIP.valves[k].door;
    this.after(1.1, () => {
      if (this.marks.door <= GRIP.floor) { this.g.state.set('grip_failed'); piece.play('Clench'); this.g.doors.slam('hall_trophy', 6.5); this.g.onSound('grip_clench', V(...SPOTS.grip.at), 1); this.g.onSound('grip_wrong', V(14.15, 1.2, 2.4), 1); this.g.wake('t1'); this.g.noise(at, 20); this.after(6, () => { this.marks.grip = 0; this.marks.arm = this.marks.door = GRIP.start; for (const n of 'ABC') piece.pose('Turn' + n, 0); }); }
      else if (this.marks.arm <= 0) { this.g.state.set('grip_done'); piece.play('Release', { skip: /Needle/ }); this.g.onSound('grip_release', V(...SPOTS.grip.at), 1); }
    });
  }
  // ---- pipes and the flower
  private pipe(i: number) {
    const was = this.marks.pipes ?? 0, now = was ^ 1 << i; this.marks.pipes = now; this.valves[i].to = now >> i & 1; this.g.onSound('valve', this.valves[i].lit.root.position, .9); if (now === (1 << PIPES.length) - 1) this.g.state.set('room_cold');
    const hound = PIPES[i].hound; if (hound && now >> i & 1) this.after(3.2, () => { if ((this.marks.pipes ?? 0) >> i & 1) this.g.wake(hound); }); if (i === FLOWER_PIPE) this.set('flower').play('CoolBed', now >> i & 1 ? {} : { from: 9, speed: -1 });
  }
  private flower(dt: number) {
    const cold = (this.marks.pipes ?? 0) >> FLOWER_PIPE & 1, f = this.set('flower'), at = V(...SPOTS.flower.at); this.cooling = Math.max(0, Math.min(2.5, this.cooling + (cold ? dt : -dt)));
    if (this.petals === 'shut' && this.cooling >= 2.5) { this.petals = 'opening'; this.g.onSound('flower_open', at, 1); f.play('Open', { done: () => { this.petals = 'open'; this.g.state.set('flower_open'); f.play('Idle', { loop: true }); } }); }
    if (this.petals === 'open' && this.cooling <= 0) { this.petals = 'closing'; f.stop('Idle'); this.g.onSound('flower_close', at, 1); f.play('Close', { done: () => { this.petals = 'shut'; } }); }
  }
  // ---- the boiler: forty seconds at the crank, with the water between the marks
  private feed(dt: number) {
    const b = this.set('boiler'), at = V(...SPOTS.feed.at); if (this.is('boiler_lit')) return; const on = this.cranking && this.blown <= 0; this.cranking = false;
    if (this.blown > 0) { this.blown -= dt; this.level += (FEED.start - this.level) * ease(1.6, dt); }
    else if (on) { this.level += FEED.up * dt; this.fed += dt; const was = this.wheel; this.wheel += dt * 5.2; if (Math.floor(was / 3.14) !== Math.floor(this.wheel / 3.14)) this.g.noise(at, 8); if (!this.half && this.fed > FEED.seconds / 2) { this.half = true; this.g.wake('boiler_half'); } }
    else if (this.fed > 0) this.level -= FEED.down * dt;
    if (this.blown <= 0 && (this.level > FEED.high || this.fed > 0 && this.level < FEED.low)) { this.g.onSound('pressure_lost', V(-14, -1, -9.5), 1); this.fed = 0; this.blown = 2.6; this.g.interact.drop(); }
    if (this.fed >= FEED.seconds) { this.g.state.set('boiler_lit'); this.dinner(); this.g.interact.drop(); b.play('Light', { skip: /Needle/ }); b.play('OpenDoors'); this.g.onSound('boiler', V(-14, -2, -9.5), 1); }
    b.spin('Crank', 'FeedCrank', this.wheel); b.stretch('WaterLevel', this.level);
  }
  // ---- the table under the X-ray
  private clamp(i: number) {
    const t = this.set('operatingtable'), clip = 'Release' + (i + 1), at = V(-3 + CLAMPS[i].x, -2.4, -9.4 + CLAMPS[i].z); if (!this.is('cell_fitted')) return this.g.onSound('stuck', at, .5); this.g.onSound('clamp', at, 1);
    if (i === CLAMP_ANSWER) t.play(clip, { done: () => { this.g.state.set('clamp_done'); this.lay(); this.g.onSound('scream', at, .7); this.after(4, () => this.groom()); } });
    else t.play(clip, { done: () => { this.g.onSound('scream', at, 1); this.g.noise(at, 25); this.groom(); t.play(clip, { from: 9, speed: -.8 }); } });
  }
  private groom() { if (this.is('groom_out')) return; this.g.state.set('groom_out'); this.g.wake('g1'); }
  /** Cylinder 3 lies on his chest, where the clamp held it, until it is taken. */
  private lay() { const s = this.g.supplies; if (this.is('clamp_done') && !this.g.state.taken.has('cylinder3') && !s.lying.has('cylinder3')) s.put('cylinder3', 'cylinder3', 1, 'theatre', [-3.13, -3.6 + 1.13, -9.4], Math.PI / 2 + .1); }
  // ---- the voice lock: three slots, three voices
  private slot(i: number) {
    const s = this.g.state, at = V(...SLOTS[i]), was = this.marks['voice' + i] ?? 0, held = [1, 2, 3].filter((n) => s.has(('cylinder' + n) as ItemId)); if (was) s.give(('cylinder' + was) as ItemId); const next = held.find((n) => n > was) ?? 0; if (!was && !next) return this.g.onSound('stuck', at, .4);
    if (next) { s.take(('cylinder' + next) as ItemId); this.g.onSay(`Cylinder ${next}. ${VOICES[next][0]}.`, 2.5); } this.marks['voice' + i] = next; this.g.onSound('take_cylinder', at, .9); if ([0, 1, 2].every((k) => this.marks['voice' + k])) { this.playing = true; this.after(1.2, () => this.voice(0)); }
  }
  private voice(i: number) {
    const n = this.marks['voice' + i], at = V(4.65, 2, 1.6), lift = this.set('voicelift'); if (!this.is('boiler_lit')) { this.playing = false; this.g.onSound('stuck', at, .5); return this.g.onSay('The spindles do not turn. The pipes behind the wall are cold.', 4); }
    const seconds = (this.g.lasts(`voice${n}`) || 7) + 1.5; lift.play('Play' + (i + 1), { loop: true }); this.g.onSound('cylinder', at, 1); this.g.onSound(`voice${n}`, at, 1); this.g.onSay(`${VOICES[n][0]}: ${VOICES[n][1]}`, seconds);
    this.after(seconds, () => { lift.stop('Play' + (i + 1)); if (VOICE_ORDER[i] !== 'cylinder' + n) { this.g.onSound('wrong_order', at, 1); this.g.onSound('horn_ines', at, 1); this.g.onSay('Ines’s own voice, from the horn: Not yet. Ask for us in order.', 4.5); this.playing = false; return; } if (i < 2) return this.voice(i + 1); this.playing = false; this.g.state.set('voices_done'); this.g.onSound('unlocked', at, 1); this.after(.8, () => { this.g.doors.set('hall_lift', true); this.g.onSound('cage_open', at, 1); }); });
  }
  // ---- the recorder in the lodge
  private record() { const r = this.set('recorder'), at = this.v(SPOTS.recorder.at); this.g.onSound('recorder', at, 1); r.play('FitSpool', { done: () => { r.pose('FitSpool', 0); r.play('Record'); void this.g.save('lodge').then((ok) => this.g.onSay(ok ? 'The new spool is running. Everything up to now is on it.' : 'The spool did not take. This browser does not let the game store anything.', 4)); } }); }

  // ---- every frame, and after loading
  update(dt: number) {
    for (const l of [...this.later]) if ((l.t -= dt) <= 0) { this.later = this.later.filter((x) => x !== l); l.fn(); } this.feed(dt); this.flower(dt); this.dials(dt);
  }
  private dials(dt: number, now = false) {
    const k = now ? 1 : ease(7, dt), globe = this.set('tideglobe'); for (const r of RING) { const d = this.rings[r] - this.shown[r]; if (!now && Math.abs(d) < 1e-3) continue; this.shown[r] = now ? this.rings[r] : this.shown[r] + d * (d < 0 ? ease(2.4, dt) : k); globe.spin(RINGS[r].clip, RINGS[r].node, this.shown[r] * RINGS[r].step * rad); globe.spin(RINGS[r].clip, RINGS[r].knob, this.shown[r] * 1.9); }
    // both gauges run from 0 to 100 over 270 degrees and stand at 50 in the model
    const arm = this.set('steamarm'); for (const [n, node, v] of [['arm', 'ArmNeedle', this.marks.arm ?? 50], ['door', 'ShutterNeedle', this.marks.door ?? 50]] as const) { this.needles[n] += (v - this.needles[n]) * (now ? 1 : ease(3, dt)); arm.spin('Release', node, (50 - this.needles[n]) * 2.7 * rad); }
    const lit = this.is('boiler_lit'); this.pressure += ((lit ? 1 : this.fed / FEED.seconds * .4) - this.pressure) * (now ? 1 : ease(lit ? .9 : 2.5, dt)); this.set('boiler').spin('Crank', 'PressureNeedle', this.pressure * 187 * rad + (lit ? Math.sin(this.g.time * 7) * .008 : 0));
    for (const v of this.valves) v.lit.root.rotation.z += (v.to * -5.4 - v.lit.root.rotation.z) * (now ? 1 : ease(3.5, dt)); this.plate += ((this.is('cell_fitted') ? 1 : 0) - this.plate) * (now ? 1 : ease(1.4, dt)); this.set('operatingtable').glow('switch', this.plate * (this.plate > .97 ? 1 : .55 + .45 * Math.sin(this.g.time * 43)));
    const lift = this.set('voicelift'); this.cylinders.forEach((c, i) => { const n = i + 1, s = [0, 1, 2].find((k) => this.marks['voice' + k] === n); c.root.userData.hidden = s === undefined || !lift.ready; if (s === undefined) return; c.root.position.set(SLOTS[s][0], SLOTS[s][1] + lift.lowered, SLOTS[s][2]); if (lift.playing('Play' + (s + 1))) c.root.rotation.x += dt * 9; this.g.actors.enter(c, lift.room); });
  }
  private pressure = 0;
  /** The six at dinner sit there until the house is warm. */
  private dinner() { const t = this.set('dinner_guests'), there = !this.is('boiler_lit'); t.when('gone', () => { for (const g of GUESTS) t.node('Guest' + g.name.split(' ').at(-1)).visible = there; }); }
  /** Puts every machine where the state says it stands. */
  restore() {
    this.later = []; this.playing = false; this.level = FEED.start; this.fed = 0; this.blown = 0; this.half = false; this.wheel = 0; const m = this.marks, end = 1e9; for (const s of this.g.p.house.sets) s.stop();
    for (const r of RING) this.rings[r] = m[r] ?? 0; if (m.arm !== undefined && !this.is('grip_done')) { m.grip = 0; m.arm = m.door = GRIP.start; } for (const k of 'ABC') this.set('steamarm').pose('Turn' + k, 0);
    this.set('bellboard').pose('Deliver', this.is('bells_done') ? end : 0); this.set('tideglobe').pose('OpenCase', this.is('globe_done') ? end : 0); this.set('steamarm').pose('Release', this.is('grip_done') ? end : 0); this.set('boiler').pose('OpenDoors', this.is('boiler_lit') ? end : 0); this.set('boiler').pose('TakeCell', 0); this.set('boiler').stretch('WaterLevel', this.is('boiler_lit') ? 1.5 : FEED.start);
    this.valves.forEach((v, i) => { v.to = (m.pipes ?? 0) >> i & 1; }); const cold = this.valves[FLOWER_PIPE].to; this.cooling = cold ? 2.5 : 0; this.petals = cold ? 'open' : 'shut'; this.set('flower').pose('CoolBed', cold ? end : 0); this.set('flower').pose('Open', cold ? end : 0); if (cold) this.set('flower').play('Idle', { loop: true });
    CLAMPS.forEach((_, i) => this.set('operatingtable').pose('Release' + (i + 1), i === CLAMP_ANSWER && this.is('clamp_done') ? end : 0)); this.lay(); for (const k of this.kept) k(); for (const n of [1, 2, 3]) this.set('voicelift').when('own' + n, () => { this.set('voicelift').node('Cylinder' + n).visible = false; });
    this.dinner(); this.dials(0, true);
  }
}
