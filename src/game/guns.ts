// The Provost and the Huntsman: held in front of the chest, aimed by the mouse, read by looking at them.
import * as THREE from 'three/webgpu';
import { AMMO, HOLD, HUNTSMAN, NOISE, PLAYER, PROVOST, type Ammo } from '../data/balance.ts';
import type { RoomId } from '../data/house.ts';
import { copy, loadActor, Poser, present } from '../engine/actor.ts';
import { ActorMaterial } from '../engine/material.ts';
import { SOUND } from '../engine/physics.ts';
import type { Lit } from '../engine/prop.ts';
import type { Game } from './game.ts';

export type Gun = 'provost' | 'huntsman';
/** What a shot can run into besides walls. */
export interface Struck { t: number; hit: (ammo: Ammo, dir: THREE.Vector3, at: THREE.Vector3) => void }
type Doing = 'reload' | 'check' | 'swap' | 'ammo' | 'shove';
type P3 = [number, number, number];
interface Part { root: THREE.Object3D; pose: Poser; muzzle: THREE.Object3D; sight: THREE.Vector3 }
const rad = Math.PI / 180, ease = (r: number, dt: number) => 1 - Math.exp(-r * dt), smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Grip of each gun against the lens in metres, held at the hip; how close it comes for the sights; and how it is shown for a check: place, then turn. */
const HOLDING = {
  provost: { hip: [.085, -.135, -.4], turn: [.03, .05, .03], sights: -.27, show: [.03, -.035, -.2], showTurn: [.15, 1.25, -.1], length: .2 },
  huntsman: { hip: [.1, -.15, -.24], turn: [.02, .035, .02], sights: -.14, show: [.045, -.12, -.2], showTurn: [-.42, .16, .06], length: .6 },
} as const;
const SPREAD = { hip: .9, sights: .12, pellets: 1.9 };

export class Guns {
  g: Game; rig = new THREE.Group(); parts = new Map<Gun, Part>(); lit: Lit; /** the gun in her hands; the state can already want the other */ held: Gun = 'provost'; /** 0 lowered, 1 ready */ up = 0; doing: Doing | null = null; t = 0; ready: Promise<void>; /** things that can be shot, nearest first */ targets: (from: THREE.Vector3, dir: THREE.Vector3, max: number) => Struck[] = () => [];
  private cool = 0; private want = 0; private fired = 9; private barrel = 0; private back = 0; private kick = 0; private wall = 0; private closing = 0; private locked = false; private moved = false; private told = 0; private dots: THREE.Mesh[] = []; private brass: THREE.Material; private hole: THREE.Material; private plain: THREE.Mesh | null = null; private rings: { white: THREE.Mesh; dent: THREE.Mesh }[] = []; private blaze = { t: 0, at: new THREE.Vector3(), k: 0, long: 0 }; private clip: THREE.Object3D | null = null; muzzle = new THREE.Vector3(); aim = new THREE.Vector3(0, 0, -1); private paint: (c: number, metal: number, rough: number) => ActorMaterial;
  constructor(g: Game) {
    this.g = g; this.rig.name = 'guns'; this.lit = g.actors.add(this.rig, 'hall', 0); this.paint = (color, metalness, roughness) => { const m = new ActorMaterial(g.p.house.shared.reflections, { color, metalness, roughness }); m.lightsNode = g.held.lights as never; m.name = 'gun part'; return m; }; this.brass = this.paint(0xd9a04a, 1, .28); this.hole = this.paint(0x050505, 0, .9); this.ready = this.load('provost');
  }
  /** Lights a mesh of the rig like everything else that is held. */
  own(o: THREE.Object3D) { o.traverse((c) => { const m = c as THREE.Mesh; if (!m.isMesh || this.lit.meshes.includes(m)) return; m.userData.probe = this.lit.probe; m.userData.room = this.g.p.house.rooms.get(this.lit.room)!.data; m.frustumCulled = false; this.lit.meshes.push(m); }); return o; }
  private loads = new Map<Gun, Promise<void>>();
  load(k: Gun): Promise<void> { let p = this.loads.get(k); if (!p) this.loads.set(k, p = this.fetch(k)); return p; }
  private async fetch(k: Gun) {
    const refl = this.g.p.house.shared.reflections, m = await loadActor(k === 'provost' ? 'provost38' : 'huntsman12', refl, this.g.held.lights as never), root = m.scene, pose = new Poser(root, m.clips), sight = pose.node('sight'); root.updateMatrixWorld(true); const part: Part = { root, pose, muzzle: pose.node(k === 'provost' ? 'muzzle' : 'muzzleL'), sight: new THREE.Vector3().setFromMatrixPosition(sight.matrixWorld) };
    if (k === 'provost') { // eight witness holes down each side of the magazine, and the plain base of the lead magazine
      const mag = pose.node('Magazine'), disc = new THREE.CircleGeometry(.0021, 12); for (let i = 0; i < 8; i++) { const f = i / 7, y = mix(-.006, -.07, f), z = mix(-.0025, .0095, f), d = new THREE.Mesh(disc, this.brass), e = new THREE.Mesh(disc, this.brass); d.position.set(.0069, y, z); d.rotation.y = Math.PI / 2; e.position.set(-.0069, y, z); e.rotation.y = -Math.PI / 2; const pair = new THREE.Group(); pair.add(d, e); mag.add(pair); this.dots.push(d, e); }
      this.plain = new THREE.Mesh(new THREE.BoxGeometry(.0204, .005, .038), this.paint(0x17181a, 1, .5)); this.plain.position.set(0, -.0925, .0168); this.plain.rotation.x = -.18; mag.add(this.plain);
      if ((await present()).has('clip')) { const c = await loadActor('clip', refl, this.g.held.lights as never); this.clip = copy(c); mag.parent!.add(this.clip); this.clip.visible = false; }
    } else for (const n of ['ShellL', 'ShellR']) { const s = pose.node(n), white = new THREE.Mesh(new THREE.RingGeometry(.0062, .0098, 24), this.paint(0xf4f0e2, 0, .5)), dent = new THREE.Mesh(new THREE.CircleGeometry(.0022, 12), this.hole); white.position.z = .0011; dent.position.set(.0004, -.0003, .0014); s.add(white, dent); this.rings.push({ white, dent }); }
    root.visible = false; this.rig.add(this.own(root)); this.parts.set(k, part);
  }
  reset() { this.held = this.g.state.gun; this.doing = null; this.up = this.t = this.cool = this.want = this.back = this.kick = this.closing = this.blaze.t = 0; this.fired = 9; this.locked = this.g.state.mags[this.g.state.loaded] === 0; if (this.g.state.has('huntsman')) void this.load('huntsman'); }
  get busy() { return this.doing !== null; }
  /** Closes the gun and forgets what the hands were doing: a hit does this. */
  interrupt() { if (this.doing === 'check') { this.closing = this.held === 'provost' ? PROVOST.afterCheck : HUNTSMAN.afterCheck; } if (this.doing !== 'shove') this.doing = null; this.want = 0; }
  private start(d: Doing) { this.doing = d; this.t = 0; this.moved = false; this.told = 0; }
  private say(s: Parameters<Game['onSound']>[0], level = .6) { this.g.onSound(s, this.muzzle, level); }

  // ---- input
  private read() {
    const { input: i, settings } = this.g.p, s = this.g.state, p = this.g.player, busy = this.g.held.busy || this.g.care.busy || p.frozen, latch = !!settings.toggles.reload; if (busy) { this.want = 0; if (this.doing && this.doing !== 'shove') this.doing = null; return; }
    if (i.pressed('shove') && !this.doing) { this.start('shove'); this.say('shove', .6); this.g.noise(p.feet, NOISE.shove); this.g.onShove(); }
    const checking = this.doing === 'check'; if (i.hold('reload') && !this.doing) { this.start('check'); this.say(this.held === 'provost' ? 'mag_half' : 'break', .5); } else if (checking && (latch ? i.pressed('reload') : !i.down('reload')) && this.t >= (this.held === 'provost' ? PROVOST.check : HUNTSMAN.check)) this.endCheck(); else if (i.tap('reload') && !this.doing && s.canReload()) { this.start('reload'); }
    const pick = i.tap('gun1') ? 'provost' : i.tap('gun2') ? 'huntsman' : i.wheel || i.tap('swap') ? this.held === 'provost' ? 'huntsman' : 'provost' : null; if (pick && pick !== s.gun && !checking && (pick === 'provost' || s.has('huntsman'))) { s.gun = pick; this.start('swap'); }
    if ((i.hold('gun1') || i.hold('gun2') || i.hold('swap')) && !this.doing) { const mine = i.hold('swap') || (i.hold('gun1') ? 'provost' : 'huntsman') === this.held; if (mine && s.swapAmmo()) this.start('ammo'); else this.say('dry', .2); }
    if (i.pressed('fire')) { this.want = .18; if (checking) { this.endCheck(); this.want = .9; } }
  }
  private endCheck() { if (this.g.p.settings.countRounds) this.g.onSay(`${this.g.state.live()} ${this.held === 'provost' ? this.g.state.loaded === 'steel' ? 'steel-core' : 'lead' : 'live'}`, 2); this.doing = null; this.closing = this.held === 'provost' ? PROVOST.afterCheck : HUNTSMAN.afterCheck; this.say(this.held === 'provost' ? 'mag_in' : 'close', .5); }

  // ---- shooting
  private fire() {
    const s = this.g.state, p = this.g.player, live = s.live(), side = this.held === 'huntsman' ? s.barrels.findIndex((b) => b && !b.fired) : 0, ammo = s.spend(); this.want = 0; if (!ammo) { this.cool = .25; this.say('dry', .4); return; }
    const pistol = this.held === 'provost'; this.cool = pistol ? PROVOST.interval : HUNTSMAN.interval; this.fired = 0; this.barrel = side; this.kick += pistol ? 1 : 2.6; this.back += pistol ? .035 : .075; this.locked = pistol && s.live() === 0; this.g.onSound(pistol ? live <= 2 ? 'shot_high' : 'shot' : 'blast', this.muzzle, 1);
    this.g.p.witness.hit(pistol ? 1.5 : 5, (Math.random() - .5) * (pistol ? .7 : 2), (Math.random() - .5) * (pistol ? 1.2 : 4)); this.g.p.witness.shake(pistol ? .12 : .4); p.aimPitch += (pistol ? .9 : 2.6) * rad; p.aimYaw += (Math.random() - .5) * (pistol ? .6 : 1.6) * rad; this.g.glass.flash(pistol ? .5 : 1.1, pistol ? .034 : .05); if (!pistol) this.g.glass.tear(.03);
    this.blaze = { t: .06, at: this.muzzle.clone(), k: pistol ? 16 : 34, long: .06 }; const fx = this.g.effects, room = this.g.room; fx.puff('fire', this.muzzle, this.aim, pistol ? 4 : 10, .25, pistol ? 1 : 2.2, room); fx.puff('smoke', this.muzzle, this.aim, pistol ? 4 : 10, .5, pistol ? 1 : 1.8, room); if (pistol) { const side = _r.set(Math.cos(p.aimYaw), .5, -Math.sin(p.aimYaw)); fx.puff('steam', _a.copy(this.muzzle).addScaledVector(this.aim, -.2), side, 3, .3, .35, room); fx.eject(this.parts.get('provost')!.pose.node('eject').getWorldPosition(_a), side.clone().multiplyScalar(1.7).setY(1.6 + Math.random() * .5).addScaledVector(p.velocity, 1), p.feet.y, room); }
    this.g.noise(p.feet, pistol ? NOISE.provost : NOISE.huntsman);
    // from the hip the bullet leaves the barrel; over the sights the barrel, the lens and the target are one line
    const from = _f.copy(p.eye).lerp(this.muzzle, 1 - p.sights); if (this.wall > .02) from.copy(p.eye); const wide = AMMO[ammo].pellets > 1 ? SPREAD.pellets : mix(SPREAD.hip, SPREAD.sights, p.sights) * (p.health <= 45 && p.tonic <= 0 ? 1.8 : 1);
    for (let i = 0; i < AMMO[ammo].pellets; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * wide * rad, u = _u.set(0, 1, 0).cross(this.aim).normalize(), v = _w.copy(this.aim).cross(u); this.ray(ammo, from, _d.copy(this.aim).addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).normalize(), i); }
  }
  private ray(ammo: Ammo, from: THREE.Vector3, dir: THREE.Vector3, n: number) {
    const wall = this.g.p.phys.cast(from, dir, 60, 1 | 2 | 32, _n), max = wall?.t ?? 60, struck = this.targets(from, dir, max), through = AMMO[ammo].pierce ? 2 : 1; for (const s of struck.slice(0, through)) s.hit(ammo, dir, _p.copy(from).addScaledVector(dir, s.t)); if (struck.length >= through || !wall) { if (ammo === 'phosphor' && struck.length) this.burn(_p.copy(from).addScaledVector(dir, struck[0].t)); return; }
    const at = _p.copy(from).addScaledVector(dir, wall.t), what = SOUND[wall.surface], fx = this.g.effects, room = this.g.p.house.roomAt(_a.copy(at).addScaledVector(_n, .1), this.g.room); if (wall.surface !== 4) fx.mark(at, _n, ammo === 'buckshot' ? .006 : .008); fx.puff(what === 'metal' ? 'spark' : what === 'flesh' ? 'mist' : 'dust', at, _n, ammo === 'buckshot' ? 2 : 5, .6, 1, room); if (what === 'glass' || what === 'metal') fx.puff('spark', at, _n, 2, .8, .7, room); if (!n || n === 4) this.g.onSound(`hit_${what}`, at, .7); if (ammo === 'phosphor') this.burn(at.addScaledVector(_n, .15));
  }
  /** Phosphor whites out the camera for half a second and lights the room for four. */
  private burn(at: THREE.Vector3) { this.g.glass.flash(1.6, .4); this.blaze = { t: 4, at: at.clone(), k: 30, long: 4 }; this.g.onSound('phosphor', at, .9); this.g.onFire(at); }
  /** Muzzle flash and burning phosphor borrow the lamp's bounce light, so no light has to be added for them. */
  light(l: THREE.PointLight) { const b = this.blaze; if (b.t <= 0) { l.distance = 6; l.color.setHex(0xffc489); return; } l.position.copy(b.at); l.distance = b.long > 1 ? 14 : 9; l.color.setHex(b.long > 1 ? 0xffe9cf : 0xffb060); l.intensity = b.k * (b.long > 1 ? Math.min(1, b.t) * (.8 + Math.sin(this.g.time * 41) * .12 + Math.sin(this.g.time * 23) * .08) : this.g.p.settings.reducedFlashes ? .4 : 1); if (b.long > 1 && Math.random() < .35) this.g.effects.puff('spark', b.at, _u.set(0, 1, 0), 1, .9, .5, this.g.room); }

  update(dt: number) {
    const s = this.g.state, p = this.g.player; if (this.lit.room !== this.g.room) this.g.actors.enter(this.lit, this.g.room as RoomId); this.cool -= dt; this.fired += dt; this.closing = Math.max(0, this.closing - dt); this.blaze.t = Math.max(0, this.blaze.t - dt); this.read(); this.act(dt); if (this.want > 0) { this.want -= dt; if (this.cool <= 0 && !this.doing && this.closing <= 0 && this.up > .85 && !p.sprinting) this.fire(); }
    if (this.doing && this.doing !== 'shove') p.canSprint = false; const down = p.sprinting || this.g.held.busy || p.frozen || !!this.g.interact.grip || this.held !== s.gun; this.up += ((down ? 0 : 1) - this.up) * ease(down ? 11 : 8, dt); this.back += (0 - this.back) * ease(13, dt); this.kick += (0 - this.kick) * ease(10, dt); this.place(dt);
  }
  /** What the hands do over time. Rounds move at the moment the hand moves them. */
  private act(dt: number) {
    if (!this.doing) return; const s = this.g.state, was = this.t, now = this.t += dt, at = (x: number) => was < x && now >= x, pistol = this.held === 'provost';
    if (this.doing === 'reload' && pistol) { if (at(.3)) this.say('mag_out', .6); if (at(1.62)) { s.reload(); this.moved = true; this.say('mag_in', .7); } if (at(1.95) && this.locked) { this.locked = false; this.say('slide', .8); } if (now >= PROVOST.reload) this.doing = null; }
    else if (this.doing === 'reload') { const k = this.pace(); if (at(.12 * k)) this.say('break', .7); if (at(.62 * k)) { this.say('eject', .5); s.barrels.forEach((b, i) => { if (!b?.fired) return; s.barrels[i] = null; const from = this.parts.get('huntsman')!.pose.node(i ? 'ShellR' : 'ShellL').getWorldPosition(_a); this.g.effects.eject(from, _r.set((Math.random() - .5) * .8, 1.4 + Math.random() * .4, 0).addScaledVector(this.aim, -.9), this.g.player.feet.y, this.g.room, 1.7); }); } if (at(1.5 * k)) { s.reload(); this.moved = true; this.say('shell_in', .6); } if (at(1.95 * k) && s.barrels[1]) this.say('shell_in', .55); if (at(2.55 * k)) this.say('close', .8); if (now >= 3.1 * k) this.doing = null; }
    else if (this.doing === 'check') { const n = s.live(), k = pistol ? .34 + this.told * .085 : .6 + this.told * .28; if (this.told < n && now >= k) { this.told++; this.g.onSound(pistol ? 'click' : 'tap', this.muzzle, .45); this.g.noise(this.g.player.feet, NOISE.clicks); } }
    else if (this.doing === 'swap') { if (this.held !== s.gun && this.up < .12) { this.held = s.gun; this.say('draw', .5); this.locked = this.held === 'provost' && s.live() === 0; } if (this.held === s.gun && this.up > .8) this.doing = null; }
    else if (this.doing === 'ammo') { if (pistol) { if (at(.3)) this.say('mag_out', .5); if (at(1.0)) this.say('mag_in', .6); if (at(1.2) && this.locked && s.live()) { this.locked = false; this.say('slide', .7); } if (now > 1.45) { this.doing = null; this.locked = s.live() === 0; } } else { if (at(.1)) this.say('touch', .5); if (now > .4) this.doing = null; } }
    else if (this.doing === 'shove' && now >= PLAYER.shove.recovery) this.doing = null;
  }
  /** The loops on her forearm save almost a second. */
  private pace() { return (this.g.state.has('shell_loops') ? HUNTSMAN.reloadLoops : HUNTSMAN.reload) / HUNTSMAN.reload; }

  // ---- how it looks
  private parted(dt: number) {
    const s = this.g.state, part = this.parts.get(this.held); for (const [k, q] of this.parts) q.root.visible = k === this.held && this.up > .02; if (!part) return null; const q = part.pose, t = this.t; q.clear();
    if (this.held === 'provost') { const mag = q.node('Magazine'), half = this.doing === 'check' ? smooth(t / .28) * .15 : this.closing > 0 ? .15 * this.closing / PROVOST.afterCheck : 0, live = s.mags[s.loaded]; if (this.fired < .23) q.at('Fire', this.fired); if (this.locked && this.fired > .06) q.at('SlideLock', 1, /Slide|Hammer/); mag.visible = true; if (half) q.at('MagOut', half);
      const change = this.doing === 'reload' ? [.3, 1.32] : this.doing === 'ammo' ? [.25, .72] : null; if (change) { const [a, b] = change; if (t < a) { /* thumb goes to the catch */ } else if (t < b) { q.at('MagOut', t - a); const drop = Math.max(0, t - a - .2); mag.position.y -= drop * drop * 3; if (t > a + .55) { const c = smooth((t - (a + .55)) / Math.max(.05, b - a - .55)); q.at('MagIn', 0); mag.position.x -= (1 - c) * .1; mag.position.y -= (1 - c) * .22; mag.position.z += (1 - c) * .06; } } else q.at('MagIn', t - b); }
      const seen = this.doing === 'reload' && !this.moved && change && t > change[0] + .55 ? Math.min(PROVOST.capacity, live + s.count(s.loaded)) : live; this.dots.forEach((d, i) => { d.material = PROVOST.capacity - (i >> 1) <= seen ? this.brass : this.hole; }); if (this.plain) this.plain.visible = s.loaded === 'lead';
      if (this.clip) { const loose = !!change && t > change[0] + .55; this.clip.visible = loose; if (loose) { this.clip.position.copy(mag.position); this.clip.quaternion.copy(mag.quaternion); mag.visible = false; } } }
    else { const k = this.pace(), open = this.doing === 'reload' ? t < 2.5 * k ? smooth(t / (.5 * k)) * .5 : -(t - 2.5 * k) : this.doing === 'check' ? smooth(t / .5) * .5 : this.closing > 0 ? -(HUNTSMAN.afterCheck - this.closing) : null; if (this.fired < .2) q.at(this.barrel ? 'FireRight' : 'FireLeft', this.fired); if (open !== null) { if (open >= 0) q.at('Open', open); else q.at('Close', -open); }
      if (this.doing === 'reload' && t > 1.3 * k && t < 2.5 * k) q.at('Load', (t - 1.3 * k) / (1.1 * k) * .4, /Shell/); s.barrels.forEach((b, i) => { const n = q.node(i ? 'ShellR' : 'ShellL'); n.visible = !!b || this.doing === 'reload' && t > 1.3 * k && !this.moved; const r = this.rings[i]; if (r) { r.white.visible = b?.shell === 'phosphor'; r.dent.visible = !!b?.fired; } }); }
    void dt; return part;
  }
  private place(dt: number) {
    const p = this.g.player, h = HOLDING[this.held], part = this.parted(dt), T = this.g.time, down = 1 - smooth(this.up), S = smooth(p.sights) * (this.doing && this.doing !== 'shove' ? 0 : 1) * this.up, hurt = p.tonic > 0 ? .15 : p.health > 75 ? .3 : p.health > 45 ? .8 : 1.8, sway = (f: number, o: number) => Math.sin(T * f + o) * .6 + Math.sin(T * f * 2.3 + o * 2) * .4;
    // the gun points where the mouse points, on the same frame; breath and wounds are added on top
    const jit = (1 - S * .55) * hurt * rad * .5, yaw = p.aimYaw + sway(1.3, 0) * jit + (hurt > 1.5 ? sway(17, 3) * jit * .4 : 0), pitch = p.aimPitch + sway(1.7, 2) * jit + (hurt > 1.5 ? sway(19, 1) * jit * .4 : 0); this.aim.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    const show = this.doing === 'check' ? smooth(this.t / .32) : this.closing > 0 && this.held === 'huntsman' ? this.closing / HUNTSMAN.afterCheck : 0, work = this.doing === 'reload' || this.doing === 'ammo' ? smooth(this.t / .3) * smooth(((this.doing === 'ammo' ? this.held === 'provost' ? 1.45 : .4 : this.held === 'provost' ? PROVOST.reload : HUNTSMAN.reload * this.pace()) - this.t) / .35) : 0, push = this.doing === 'shove' ? Math.sin(Math.min(1, this.t / .34) * Math.PI) : 0;
    const hit = this.g.p.phys.cast(p.eye, this.aim, h.length + .42, 1 | 2 | 32); this.wall += ((hit ? 1 - hit.t / (h.length + .42) : 0) - this.wall) * ease(14, dt); const W = this.wall * (1 - show), a = p.stride * Math.PI, bob = Math.min(1, p.speed / 2) * (1 - S * .8);
    const sy = part ? -part.sight.y - .001 : -.08, x = mix(h.hip[0], 0, S), y = mix(h.hip[1], sy, S), z = mix(h.hip[2], h.sights, S), pos = _a.set(x + Math.cos(a) * .006 * bob, y - Math.abs(Math.sin(a)) * .007 * bob, z + this.back); pos.x = mix(pos.x, this.held === 'provost' ? .02 : .05, work); pos.y = mix(pos.y, this.held === 'provost' ? -.1 : -.17, work); pos.z = mix(pos.z, this.held === 'provost' ? -.27 : -.22, work); pos.lerp(_b.set(...h.show as unknown as P3), show); pos.y -= down * .3 + W * .05; pos.z += W * h.length * .9 + down * .08 - push * .16; pos.x -= push * .05;
    this.rig.position.copy(p.eye); _q.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ')); const root = part?.root; if (root) { root.position.copy(pos).applyQuaternion(_q); const free = 1 - S, tilt = this.held === 'provost' ? [.35, .5, -.32] : [.3, .3, -.1]; _e.set(mix(h.turn[0] * free, tilt[0], work) + this.kick * .07 + W * .7 - down * .9 + push * .25, mix(h.turn[1] * free, tilt[1], work) + down * .35 + push * .5, mix(h.turn[2] * free, tilt[2], work) + push * .7, 'YXZ'); _q2.setFromEuler(_e); _q2.slerp(_q3.setFromEuler(_e.set(...h.showTurn as unknown as P3, 'YXZ')), show); root.quaternion.copy(_q).multiply(_q2); }
    this.rig.updateMatrixWorld(true); if (part) (this.held === 'huntsman' && this.barrel ? part.pose.node('muzzleR') : part.muzzle).getWorldPosition(this.muzzle); else this.muzzle.copy(p.eye).addScaledVector(this.aim, .5);
  }
}
void HOLD; const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _e = new THREE.Euler();
