// The Provost and the Huntsman: aimed by the mouse, worked by Ines's hands, read by looking at them.
import * as THREE from 'three/webgpu';
import { AMMO, HUNTSMAN, NOISE, PLAYER, PROVOST, type Ammo } from '../data/balance.ts';
import { NAME } from '../data/names.ts';
import { loadActor, Poser } from '../engine/actor.ts';
import { ActorMaterial } from '../engine/material.ts';
import { SOUND } from '../engine/physics.ts';
import { Arms, pace } from './arms.ts';
import type { Game } from './game.ts';
import { Hands, type Act } from './hands.ts';
import type { Round, Shell } from './state.ts';

export type Gun = 'provost' | 'huntsman';
/** What a shot can run into besides walls. */
export interface Struck { t: number; hit: (ammo: Ammo, dir: THREE.Vector3, at: THREE.Vector3) => void }
type Doing = 'reload' | 'check' | 'swap' | 'ammo' | 'shove';
/** A clip with the clock of the work: the hands hurry and wait, the clock does not. */
interface Work extends Act { now: number; long: number }
interface Part { root: THREE.Object3D; pose: Poser; muzzle: THREE.Object3D; /** how far its sights lie beside and above her eye while she aims */ line: [number, number] }
const rad = Math.PI / 180, ease = (r: number, dt: number) => 1 - Math.exp(-r * dt), smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** How far the arms hang below the eye at the hip: the clips were made for a camera on her chest. */
export const ARMS = [0, -.062, -.05];
/** When the hands do what, in seconds of their clips. The rounds change places at `in`. */
const WORK = {
  provost: { clip: 'Pistol_Reload', long: PROVOST.reload, out: .3, show: .78, in: 1.5, slide: 1.78 },
  huntsman: { clip: 'Shotgun_Reload', long: HUNTSMAN.reload, open: .3, eject: .8, show: 1.36, load: 1.95, in: 2.25, close: 2.55, bone: 'PropL' },
  loops: { clip: 'Shotgun_ReloadLoops', long: HUNTSMAN.reloadLoops, open: .12, eject: .62, show: .84, load: 1.32, in: 1.62, close: 1.75, bone: 'PropR' },
} as const;
const LOOK = { provost: { clip: 'Pistol_Check', hold: .6, long: PROVOST.check, first: .34, gap: .05 }, huntsman: { clip: 'Shotgun_Check', hold: .8, long: HUNTSMAN.check, first: .55, gap: .2 } } as const, CHANGE = 1.5;
const SPREAD = { hip: .9, sights: .12, pellets: 1.9 };

/** Rooms whose walls are plastered. */
const PLASTER = new Set(['hall', 'lodge', 'dining', 'trophy', 'landing', 'library', 'tobias', 'barlobby']);
export class Guns {
  g: Game; hands: Hands; arms = new Arms(); parts = new Map<Gun, Part>(); /** the gun in her hands; the state can already want the other */ held: Gun = 'provost'; /** 0 lowered, 1 ready */ up = 0; doing: Doing | null = null; t = 0; ready: Promise<void>; /** things that can be shot, nearest first */ targets: (from: THREE.Vector3, dir: THREE.Vector3, max: number) => Struck[] = () => [];
  /** she has just taken the shotgun and wants it in her hands */ private eager = false; private cool = 0; private want = 0; private fired = 9; private barrel = 0; private wall = 0; private closing = 0; private shut = 1; private locked = false; private told = 0; private over = 0; private from: Round = 'lead'; private dots: THREE.Mesh[] = []; private brass: THREE.Material; private hole: THREE.Material; private plain: THREE.Mesh | null = null; private rings: { white: THREE.Mesh; dent: THREE.Mesh }[] = []; private blaze = { t: 0, at: new THREE.Vector3(), k: 0, long: 0 }; muzzle = new THREE.Vector3(); aim = new THREE.Vector3(0, 0, -1); private paint: (c: number, metal: number, rough: number) => ActorMaterial;
  constructor(g: Game) {
    this.g = g; this.hands = new Hands(g); this.paint = (color, metalness, roughness) => { const m = new ActorMaterial(g.p.house.shared.reflections, { color, metalness, roughness }); m.lightsNode = g.held.lights as never; m.name = 'gun part'; return m; }; this.brass = this.paint(0xd9a04a, 1, .28); this.hole = this.paint(0x050505, 0, .9); this.ready = this.load('provost');
  }
  private loads = new Map<Gun, Promise<void>>();
  load(k: Gun): Promise<void> { let p = this.loads.get(k); if (!p) this.loads.set(k, p = this.fetch(k)); return p; }
  private async fetch(k: Gun) {
    const refl = this.g.p.house.shared.reflections, m = await loadActor(k === 'provost' ? 'provost38' : 'huntsman12', refl, this.g.held.lights as never), root = m.scene, pose = new Poser(root, m.clips), part: Part = { root, pose, muzzle: pose.node(k === 'provost' ? 'muzzle' : 'muzzleL'), line: [0, 0] }; await this.hands.ready;
    if (k === 'provost') { // eight witness holes down each side of the magazine, and the plain base of the lead magazine
      const mag = pose.node('Magazine'), disc = new THREE.CircleGeometry(.0021, 12); for (let i = 0; i < 8; i++) { const f = i / 7, y = mix(-.006, -.07, f), z = mix(-.0025, .0095, f), d = new THREE.Mesh(disc, this.brass), e = new THREE.Mesh(disc, this.brass); d.position.set(.0069, y, z); d.rotation.y = Math.PI / 2; e.position.set(-.0069, y, z); e.rotation.y = -Math.PI / 2; const pair = new THREE.Group(); pair.add(d, e); mag.add(pair); this.dots.push(d, e); }
      this.plain = new THREE.Mesh(new THREE.BoxGeometry(.0204, .005, .038), this.paint(0x17181a, 1, .5)); this.plain.position.set(0, -.0925, .0168); this.plain.rotation.x = -.18; mag.add(this.plain);
    } else for (const n of ['ShellL', 'ShellR']) { const s = pose.node(n), white = new THREE.Mesh(new THREE.RingGeometry(.0062, .0098, 24), this.paint(0xf4f0e2, 0, .5)), dent = new THREE.Mesh(new THREE.CircleGeometry(.0022, 12), this.hole); white.position.z = .0011; dent.position.set(.0004, -.0003, .0014); s.add(white, dent); this.rings.push({ white, dent }); }
    root.visible = false; this.hands.hold(root); part.line = this.hands.line(k === 'provost' ? 'Pistol' : 'Shotgun', pose.node('sight')); this.parts.set(k, part);
  }
  reset() { this.held = this.g.state.gun; this.doing = null; this.up = this.t = this.cool = this.want = this.over = this.closing = this.blaze.t = 0; this.hands.reset(); this.arms.reset(); this.fired = 9; this.eager = false; this.locked = this.g.state.mags[this.g.state.loaded] === 0; }
  /** She has the Huntsman now. It was hung up loaded, and she keeps it in her hands. */
  take() { const s = this.g.state; if (s.barrels.every((b) => !b)) s.barrels = [{ shell: 'buckshot', fired: false }, { shell: 'buckshot', fired: false }]; this.eager = true; }
  get busy() { return this.doing !== null; }
  /** Closes the gun and forgets what the hands were doing: a hit does this. */
  interrupt() { if (this.doing === 'check') this.shutGun(true); if (this.doing !== 'shove') this.doing = null; this.want = 0; }
  /** seconds that the change of magazines takes: longer when the other one has to be filled */ private change = CHANGE;
  /** The other magazine, filled from the pouch; false when there are no rounds of that kind. For the shotgun the other shell goes in next. */
  private other(): boolean {
    const s = this.g.state; this.from = s.loaded; if (!s.swapAmmo()) return false; const pistol = this.held === 'provost'; this.change = pistol && s.canReload() ? PROVOST.reload : CHANGE; this.start('ammo'); if (pistol) this.g.say(NAME[s.loaded] + '.', 2); return true;
  }
  private start(d: Doing) { this.doing = d; this.t = 0; this.told = 0; }
  /** The gun goes back together, in a hurry when something is coming. */
  private shutGun(fast: boolean) { const l = LOOK[this.held]; this.shut = this.closing = fast ? this.held === 'provost' ? PROVOST.afterCheck : HUNTSMAN.afterCheck : l.long - l.hold; }
  private say(s: Parameters<Game['onSound']>[0], level = .6) { this.g.onSound(s, this.muzzle, level); }

  // ---- input
  private read() {
    const { input: i, settings } = this.g.p, s = this.g.state, p = this.g.player, busy = this.g.held.busy || this.g.care.busy || p.frozen, latch = !!settings.toggles.reload; if (busy) { this.want = 0; if (this.doing && this.doing !== 'shove') this.doing = null; return; }
    if (i.pressed('shove') && !this.doing) { this.start('shove'); this.hands.shove(); this.say('shove', .6); this.g.noise(p.feet, NOISE.shove); this.g.onShove(); }
    const checking = this.doing === 'check'; if (i.hold('reload') && !this.doing) { this.start('check'); this.say(this.held === 'provost' ? 'look_mag' : 'look_break', .8); } else if (checking && (latch ? i.pressed('reload') : !i.down('reload')) && this.t >= LOOK[this.held].hold && this.told >= s.live()) this.endCheck(false); else if (i.tap('reload') && !this.doing) { if (s.canReload()) this.start('reload'); else if (this.held === 'provost' && s.live() < PROVOST.capacity) this.other(); }
    const pick = i.tap('gun1') ? 'provost' : i.tap('gun2') ? 'huntsman' : i.wheel || i.tap('swap') ? this.held === 'provost' ? 'huntsman' : 'provost' : null; if (pick && pick !== s.gun && !checking && this.parts.has(pick) && (pick === 'provost' || s.has('huntsman'))) { s.gun = pick; this.start('swap'); }
    if (this.eager && !this.doing && this.parts.has('huntsman')) { this.eager = false; s.gun = 'huntsman'; } if (!this.doing && this.held !== s.gun && this.parts.has(s.gun)) this.start('swap'); // whatever came in between: a gun she has reached for comes up
    if ((i.hold('gun1') || i.hold('gun2') || i.hold('swap')) && !this.doing) { const mine = i.hold('swap') || (i.hold('gun1') ? 'provost' : 'huntsman') === this.held; if (!mine || !this.other()) this.say('dry', .2); }
    if (i.pressed('fire')) { this.want = .18; if (checking) { this.endCheck(true); this.want = .9; } }
  }
  private endCheck(fast: boolean) { if (this.g.p.settings.countRounds) this.g.say(`${this.g.state.live()} ${this.held === 'provost' ? this.g.state.loaded === 'steel' ? 'steel-core' : 'lead' : 'live'}`, 2); this.doing = null; this.shutGun(fast); this.say(this.held === 'provost' ? 'look_mag_end' : 'look_break_end', .8); }

  // ---- shooting
  private fire() {
    const s = this.g.state, p = this.g.player, live = s.live(), side = this.held === 'huntsman' ? s.barrels.findIndex((b) => b && !b.fired) : 0, ammo = s.spend(); this.want = 0; if (!ammo) { this.cool = .25; this.say(this.held === 'provost' ? 'dry' : 'dry_long', .8); if (s.canReload()) this.start('reload'); else if (this.held === 'provost') this.other(); return; }
    const pistol = this.held === 'provost'; this.cool = pistol ? PROVOST.interval : HUNTSMAN.interval; this.fired = 0; this.barrel = side; this.locked = pistol && s.live() === 0; this.g.onSound(pistol ? live === 1 ? 'shot_last' : live === 2 ? 'shot_high' : ammo === 'steel' ? 'shot_steel' : 'shot' : ammo === 'phosphor' ? 'blast_phosphor' : 'blast', this.muzzle, 1);
    this.g.p.witness.hit(pistol ? 1.5 : 5, (Math.random() - .5) * (pistol ? .7 : 2), (Math.random() - .5) * (pistol ? 1.2 : 4)); this.arms.blow(pistol ? 'shot' : 'blast'); this.g.p.witness.shake(pistol ? .12 : .4); p.aimPitch += (pistol ? .9 : 2.6) * rad; p.aimYaw += (Math.random() - .5) * (pistol ? .6 : 1.6) * rad;
    const long = pistol ? .034 : .05, fx = this.g.effects, room = this.g.room; this.blaze = { t: long, at: this.muzzle.clone(), k: pistol ? 3 : 8, long }; fx.flame.light(pistol ? .13 : .3, pistol ? .09 : .17, long, this.g.p.settings.reducedFlashes ? .25 : 1); fx.puff('haze', this.muzzle, this.aim, pistol ? 2 : 4, pistol ? .45 : 1.3 /* to the sides: not between her and what she shot at */, pistol ? .8 : 1.1, room); if (pistol) { const side = _r.set(Math.cos(p.aimYaw), .5, -Math.sin(p.aimYaw)); fx.puff('haze', _a.copy(this.muzzle).addScaledVector(this.aim, -.2), side, 1, .3, .5, room); fx.eject(this.parts.get('provost')!.pose.node('eject').getWorldPosition(_a), side.clone().multiplyScalar(1.7).setY(1.6 + Math.random() * .5).addScaledVector(p.velocity, 1), p.feet.y, room); }
    this.g.noise(p.feet, pistol ? NOISE.provost : NOISE.huntsman);
    // from the hip the bullet leaves the barrel; over the sights the barrel, the lens and the target are one line
    const from = _f.copy(p.eye).lerp(this.muzzle, 1 - p.sights); if (this.wall > .02) from.copy(p.eye); const wide = AMMO[ammo].pellets > 1 ? SPREAD.pellets : mix(SPREAD.hip, SPREAD.sights, p.sights) * (p.health <= 45 && p.tonic <= 0 ? 1.8 : 1);
    for (let i = 0; i < AMMO[ammo].pellets; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * wide * rad, u = _u.set(0, 1, 0).cross(this.aim).normalize(), v = _w.copy(this.aim).cross(u); this.ray(ammo, from, _d.copy(this.aim).addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).normalize(), i); }
  }
  private ray(ammo: Ammo, from: THREE.Vector3, dir: THREE.Vector3, n: number) {
    const wall = this.g.p.phys.cast(from, dir, 60, 1 | 2 | 32, _n), max = wall?.t ?? 60, struck = this.targets(from, dir, max), through = AMMO[ammo].pierce ? 2 : 1; for (const s of struck.slice(0, through)) s.hit(ammo, dir, _p.copy(from).addScaledVector(dir, s.t)); if (struck.length >= through || !wall) { if (ammo === 'phosphor' && struck.length) this.burn(_p.copy(from).addScaledVector(dir, struck[0].t)); return; }
    const at = _p.copy(from).addScaledVector(dir, wall.t), what = SOUND[wall.surface], fx = this.g.effects, room = this.g.p.house.roomAt(_a.copy(at).addScaledVector(_n, .1), this.g.room); if (wall.surface !== 4) fx.mark(at, _n, ammo === 'buckshot' ? .006 : .008); fx.puff(what === 'metal' ? 'spark' : what === 'flesh' ? 'mist' : 'dust', at, _n, ammo === 'buckshot' ? 2 : 5, .6, 1, room); if (what === 'glass' || what === 'metal') fx.puff('spark', at, _n, 2, .8, .7, room); if (!n || n === 4) this.g.onSound(what === 'stone' && PLASTER.has(room) && Math.abs(_n.y) < .5 ? 'hit_plaster' : `hit_${what}`, at, .8); if (ammo === 'phosphor') this.burn(at.addScaledVector(_n, .15));
  }
  /** Phosphor whites out the camera for half a second and lights the room for four. */
  private burn(at: THREE.Vector3) { this.g.glass.flash(1.6, .4); this.blaze = { t: 4, at: at.clone(), k: 30, long: 4 }; this.g.onFire(at); }
  /** where phosphor is burning */ get burning() { return this.blaze.t > 0 && this.blaze.long > 1 ? this.blaze.at : null; }
  get flashing() { return this.blaze.t > 0 && this.blaze.long < 1; }
  /** Muzzle flash and burning phosphor borrow the lamp's bounce light, so no light has to be added for them. */
  light(l: THREE.PointLight) { const b = this.blaze; if (b.t <= 0) { l.distance = 6; l.color.setHex(0xffc489); return; } l.position.copy(b.at); l.distance = b.long > 1 ? 14 : 7; l.color.setHex(b.long > 1 ? 0xffe9cf : 0xffb060); l.intensity = b.k * (b.long > 1 ? Math.min(1, b.t) * (.8 + Math.sin(this.g.time * 41) * .12 + Math.sin(this.g.time * 23) * .08) : (this.g.p.settings.reducedFlashes ? .4 : 1) * (.3 + .7 * b.t / b.long)); if (b.long > 1 && Math.random() < .35) this.g.effects.puff('spark', b.at, _u.set(0, 1, 0), 1, .9, .5, this.g.room); }

  update(dt: number) {
    const s = this.g.state, p = this.g.player; if (!this.loads.has('huntsman') && (s.has('huntsman') || this.g.room === 'trophy')) void this.load('huntsman'); /* ready before she can take it */ this.cool -= dt; this.fired += dt; this.closing = Math.max(0, this.closing - dt); this.blaze.t = Math.max(0, this.blaze.t - dt); this.read(); this.act(dt); if (this.want > 0) { this.want -= dt; if (this.hands.wiped >= 0) this.hands.unwipe(); if (this.cool <= 0 && !this.doing && this.closing <= 0 && this.up > .8 && !p.sprinting) this.fire(); }
    if (this.doing && this.doing !== 'shove') p.canSprint = false; const down = p.sprinting || this.g.held.busy || this.g.care.busy || this.hands.wiped >= 0 || p.frozen || !!this.g.interact.grip || this.held !== s.gun, long = this.held === 'provost' ? .5 : .6; this.up = Math.max(0, Math.min(1, this.up + (down ? -dt / .28 : dt / long))); this.place(dt);
  }
  /** What the hands do over time. Rounds move at the moment the hand moves them. */
  private act(dt: number) {
    if (!this.doing) return; const s = this.g.state, was = this.t, now = this.t += dt, at = (x: number) => was < x && now >= x, pistol = this.held === 'provost';
    if (this.doing === 'reload' && pistol) { const w = WORK.provost; if (at(w.out)) { this.say('mag_out', .6); this.jolt('mag_out', .12); } if (at(w.out + .26)) this.jolt('pouch'); if (at(w.in)) { s.reload(); this.say('mag_in', .7); this.jolt('mag_in', .4); } if (at(w.slide)) { if (this.locked) { this.locked = false; this.say('slide', .8); this.jolt('slide', .25); } else this.jolt('slide', 0, .4); } if (now >= w.long) this.doing = null; }
    else if (this.doing === 'reload') { const w = this.work; if (at(w.open)) { this.say('break', .7); this.jolt('break', .25); } if (at(w.eject)) { this.say('eject', .5); this.jolt('eject', .15); s.barrels.forEach((b, i) => { if (!b?.fired) return; s.barrels[i] = null; const from = this.parts.get('huntsman')!.pose.node(i ? 'ShellR' : 'ShellL').getWorldPosition(_a); this.g.effects.eject(from, _r.set(Math.cos(this.g.player.aimYaw), 0, -Math.sin(this.g.player.aimYaw)).multiplyScalar(.5 + i * .25 + Math.random() * .3).setY(1.35 + Math.random() * .4).addScaledVector(this.aim, -.45) /* past her right shoulder, not into the lens */, this.g.player.feet.y, this.g.room, 1.7); }); } if (at(w.in)) { if (s.reload() > 1) this.say('shell_in', .55); this.say('shell_in', .6); this.jolt('shells', .12); } if (at(w.close + .12)) { this.say('close_gun', .8); this.jolt('close', .5); } if (now >= w.long) this.doing = null; }
    else if (this.doing === 'check') { const n = s.live(), l = LOOK[this.held], k = l.first + this.told * l.gap; if (this.told < n && now >= k) { this.told++; this.g.onSound(pistol ? 'click' : 'tap', this.muzzle, .45); this.g.noise(this.g.player.feet, NOISE.clicks); } }
    else if (this.doing === 'swap') { if (this.held !== s.gun && this.up <= 0 && this.parts.has(s.gun)) { this.held = s.gun; this.say(this.held === 'provost' ? 'draw' : 'draw_long', .8); this.locked = this.held === 'provost' && s.live() === 0; } if (this.held === s.gun && this.up > .8) this.doing = null; }
    else if (this.doing === 'ammo') { if (pistol) { const k = this.change / PROVOST.reload, w = WORK.provost; if (at(w.out * k)) { this.say('mag_out', .5); this.jolt('mag_out', .12); } if (at((w.out + .26) * k)) this.jolt('pouch'); if (at(w.in * k)) { s.reload(); this.say('mag_in', .6); this.jolt('mag_in', .4); } if (at(w.slide * k)) { if (this.locked && s.live()) { this.locked = false; this.say('slide', .7); this.jolt('slide', .25); } else this.jolt('slide', 0, .4); } if (now > this.change) { this.doing = null; this.locked = s.live() === 0; } } else { if (at(.1)) this.say('shells_change', .8); if (now > .4) this.doing = null; } }
    else if (this.doing === 'shove' && now >= PLAYER.shove.recovery) this.doing = null;
  }
  /** Metal meets metal: her arms give, and a little of it reaches the camera. */
  private jolt(n: Parameters<Arms['blow']>[0], eye = 0, k = 1) { this.arms.blow(n, k); if (eye) this.g.p.witness.hit(-eye, (Math.random() - .5) * eye * .6, (Math.random() - .5) * eye * 2); }
  /** The loops on her forearm save almost a second. */
  private get work() { return this.g.state.has('shell_loops') ? WORK.loops : WORK.huntsman; }
  /** Shells that go in next, for the empty barrels only. */
  private next(): Shell[] { const s = this.g.state, left = { buckshot: s.count('buckshot'), phosphor: s.count('phosphor') }, out: Shell[] = []; for (const b of s.barrels) { if (b && !b.fired) continue; const o: Shell = s.shell === 'buckshot' ? 'phosphor' : 'buckshot', k = left[s.shell] > 0 ? s.shell : o; if (left[k]-- > 0) out.push(k); } return out; }

  // ---- how it looks
  /** The clip that has her hands right now, and how far into it she is. */
  private clip(): Work | null {
    const l = LOOK[this.held], over = (clip: string, t: number, long: number): Work => ({ clip, t: pace(clip, t), w: smooth(t / .12) * smooth((long - t) / .16), now: t, long }); if (this.doing === 'check') return over(l.clip, Math.min(this.t, l.hold), l.long); if (this.closing > 0) return over(l.clip, l.long - (l.long - l.hold) * this.closing / this.shut, l.long);
    if (this.doing === 'reload') { const w = this.held === 'provost' ? WORK.provost : this.work; return over(w.clip, this.t, w.long); } return this.doing === 'ammo' && this.held === 'provost' ? over(WORK.provost.clip, this.t * PROVOST.reload / this.change, PROVOST.reload) : null;
  }
  private provost(a: Act | null): Round | null {
    const s = this.g.state, q = this.parts.get('provost')!.pose, mag = q.node('Magazine'), w = WORK.provost, t = a?.clip === w.clip ? a.t : -1; let hand: Round | null = null, kind = s.loaded, seen = s.mags[s.loaded]; mag.visible = true; if (this.fired < .23) q.at('Fire', this.fired); if (this.locked && this.fired > .06) q.at('SlideLock', 1, /Slide|Hammer/); else if (t > w.slide && t < w.slide + .07) q.at('SlideRelease', t - w.slide);
    if (a?.clip === LOOK.provost.clip) q.at('MagOut', .17 * smooth((a.t - .2) / .18) * smooth((.92 - a.t) / .14));
    if (t >= 0 && t < w.in) { if (this.doing === 'ammo') { kind = this.from; seen = s.mags[kind]; } if (t > w.out) q.at('MagOut', t - w.out); mag.visible = t < w.out + q.length('MagOut'); if (t > w.show) hand = s.loaded; }
    this.dots.forEach((d, i) => { d.material = PROVOST.capacity - (i >> 1) <= seen ? this.brass : this.hole; }); if (this.plain) this.plain.visible = kind === 'lead'; return hand;
  }
  private huntsman(a: Act | null): { bone: 'PropL' | 'PropR'; list: Shell[] } | null {
    const s = this.g.state, q = this.parts.get('huntsman')!.pose, w = this.work, t = a?.t ?? 0, busy = a?.clip === w.clip, look = a?.clip === LOOK.huntsman.clip; if (this.fired < .2) q.at(this.barrel ? 'FireRight' : 'FireLeft', this.fired);
    if (busy) { if (t >= w.close) q.at('Close', t - w.close); else if (t >= w.open) q.at('Open', t - w.open); if (t >= w.in) q.at('Load', t - w.load, /Shell/); } else if (look) { if (t >= 1.06) q.at('Close', t - 1.06); else q.at('Open', t - .12); }
    s.barrels.forEach((b, i) => { q.node(i ? 'ShellR' : 'ShellL').visible = !!b; const r = this.rings[i]; if (r) { r.white.visible = b?.shell === 'phosphor'; r.dent.visible = !!b?.fired; } }); return busy && t > w.show && t < w.in ? { bone: w.bone, list: this.next() } : null;
  }
  private place(dt: number) {
    const p = this.g.player, part = this.parts.get(this.held), h = this.hands, T = this.g.time, act = this.clip(), hurt = p.tonic > 0 ? .15 : p.health > 75 ? .3 : p.health > 45 ? .8 : 1.8, sway = (f: number, o: number) => Math.sin(T * f + o) * .6 + Math.sin(T * f * 2.3 + o * 2) * .4; if (!h.pose) return; for (const [k, q] of this.parts) { q.root.visible = k === this.held && this.up > 0; q.pose.clear(); }
    this.over += ((act ? 0 : p.sights) - this.over) * ease(act ? 16 : 30, dt); const S = smooth(this.over);
    // the gun points where the mouse points, on the same frame; breath and wounds are added on top
    const jit = (1 - S * .55) * hurt * rad * .5, yaw = p.aimYaw + sway(1.3, 0) * jit + (hurt > 1.5 ? sway(17, 3) * jit * .4 : 0), pitch = p.aimPitch + sway(1.7, 2) * jit + (hurt > 1.5 ? sway(19, 1) * jit * .4 : 0); this.aim.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    const magazine = part && this.held === 'provost' ? this.provost(act) : null, shells = part && this.held === 'huntsman' ? this.huntsman(act) : null, long = this.held === 'provost' ? .55 : .85, hit = this.g.p.phys.cast(p.eye, this.aim, long + .15, 1 | 2 | 32); this.wall += ((hit ? Math.min(1, (long + .15 - hit.t) / (long * .7)) : 0) - this.wall) * ease(12, dt);
    // close to a wall she draws the gun in and lets the barrel drop; walking moves it a little
    const arms = this.arms; arms.update(dt, this.held === 'provost' ? 'Pistol' : 'Shotgun', act && { clip: act.clip, t: act.now, long: act.long }, S, p.aimYaw, p.aimPitch, p.eye.y, p.stride, p.speed, 1 - .8 * smooth(this.wall)); const own = 1 - arms.hold, W = this.wall * own, a = p.stride * Math.PI, bob = Math.min(1, p.speed / 2) * (1 - S * .8), rig = h.rig; rig.quaternion.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ')); h.aim(this.held === 'provost' ? 'Pistol' : 'Shotgun', (1 - S) * own, _q); _q2.setFromAxisAngle(_x, -W * .8); _q.premultiply(_q2);
    _a.set(Math.cos(a) * .006 * bob, -Math.abs(Math.sin(a)) * .007 * bob, W * long * .25).add(_b.set(0, -.2, .12)).sub(_f.set(0, -.2, .12).applyQuaternion(_q2)); if (part) { _a.x -= part.line[0] * S; _a.y -= part.line[1] * S; } const low = (1 - S) * own; _a.x += ARMS[0] * low; _a.y += ARMS[1] * low; _a.z += ARMS[2] * low; _a.applyQuaternion(arms.turn).add(arms.offset); rig.position.copy(p.eye).add(_a.applyQuaternion(rig.quaternion)); rig.quaternion.multiply(arms.turn).multiply(_q);
    h.update(dt, { grip: this.held === 'provost' ? 'Pistol' : 'Shotgun', sights: S, fired: this.fired, up: this.up, act, hold: arms.hold }, magazine, shells); rig.updateMatrixWorld(true); if (part) (this.held === 'huntsman' && this.barrel ? part.pose.node('muzzleR') : part.muzzle).getWorldPosition(this.muzzle); else this.muzzle.copy(p.eye).addScaledVector(this.aim, .5); this.g.effects.flame.follow(this.muzzle, this.aim);
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
