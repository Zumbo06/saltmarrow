// One run of the demo: owns every system, moves them in order, and turns house data into things that react.
import * as THREE from 'three/webgpu';
import { DOORS, LEAKS, ROOM, START, type Flag, type RoomId } from '../data/house.ts';
import { PLAYER } from '../data/balance.ts';
import type { House } from '../engine/house.ts';
import { flash, weather } from '../engine/material.ts';
import { Outside } from '../engine/outside.ts';
import { doorWords, refused, WORK } from '../data/names.ts';
import { Guide } from './guide.ts';
import { Hints } from './hints.ts';
import type { Nav } from '../engine/nav.ts';
import type { Physics } from '../engine/physics.ts';
import { doorSound, pickup, type Sound } from '../data/sounds.ts';
import type { Pipeline } from '../engine/pipeline.ts';
import { Actors } from '../engine/prop.ts';
import type { Witness } from '../engine/witness.ts';
import { Doors } from './doors.ts';
import type { Input } from './input.ts';
import { Interact } from './interact.ts';
import { Player } from './player.ts';
import { Puzzles } from './puzzles.ts';
import { Lift } from './lift.ts';
import type { Settings } from './settings.ts';
import { GameState, spools, type Save, type Spool } from './state.ts';
import { Supplies } from './supplies.ts';
import type { Things } from './things.ts';
import { Care } from './care.ts';
import { Cards } from './cards.ts';
import { Clues } from './clues.ts';
import { Held } from './held.ts';
import { Glass } from './glass.ts';
import { Guns } from './guns.ts';
import { Effects } from '../engine/effects.ts';
import { Deep } from './deep.ts';
import { Ending } from './ending.ts';
import { Foes } from './foes.ts';
import { Household } from './household.ts';

/** How close she has to be to a door: she sees it, and stops before it. */
const REACH = 1.5;
/** When the boiler is lit the gas reaches the rooms one after another; seconds after the flame catches. */
const GAS_DELAY: Partial<Record<RoomId, number>> = { boiler: 0, cellar: 2.5, theatre: 5, cellarstair: 4, barstair: 5.5, barlobby: 7, kitchen: 7, dining: 9, hall: 10, trophy: 12, conservatory: 11, landing: 13, library: 15, hiddenstair: 15, tobias: 17 };
export interface Parts { house: House; things: Things; phys: Physics; nav: Nav; input: Input; witness: Witness; pipeline: Pipeline; lamp: THREE.SpotLight; bounce: THREE.PointLight; settings: Settings; scene: THREE.Scene; camera: THREE.PerspectiveCamera }
export class Game {
  p: Parts; state = new GameState(); player: Player; actors: Actors; doors: Doors; interact: Interact; supplies: Supplies; puzzles: Puzzles; lift: Lift; held: Held; care: Care; clues: Clues; cards: Cards; glass: Glass; hints: Hints; guide: Guide; guns: Guns; foes: Foes; deep: Deep; household: Household; ending: Ending; /** how much slower standing water makes her, 1 on dry floor */ wade = 1; effects: Effects; outside = new Outside(); room: RoomId = 'outside'; time = 0; over = false; lampOn = true;
  /** `from`: 0..1, how much of a sentence has already been said */ onSound: (s: Sound, at: THREE.Vector3 | null, level: number, from?: number) => void = () => {}; /** seconds a spoken line lasts, 0 when there is no file of it */ lasts: (s: Sound) => number = () => 0; onSay: (text: string, seconds?: number) => void = () => {}; /** seconds that the caption on the screen still stays */ quiet = 0; onOver: (won: boolean) => void = () => {}; /** a creature, or an event that calls one, by its id in src/data/house.ts */ onWake: (id: string) => void = () => {}; /** Ines pushes whatever is in front of her */ onShove: () => void = () => {}; /** burning phosphor lies here */ onFire: (at: THREE.Vector3) => void = () => {}; /** something loud, heard this many metres away */ onNoise: (at: THREE.Vector3, metres: number) => void = () => {};
  /** hands, guns and everything she holds */ get ready() { return Promise.all([this.guns.ready, this.held.ready]); }
  /** the lamp at full strength, and how much of it the camera lets through */ private power: number; private glare = 1; private boilerAt = -1; private bolt = 6; private strike = 0; private sway = new THREE.Vector3();
  constructor(p: Parts) {
    this.p = p; this.power = p.lamp.intensity; this.player = new Player(p.phys, p.input, p.witness); this.actors = new Actors(p.house); this.doors = new Doors(p.house, p.phys, this.actors); this.interact = new Interact(p.phys); this.supplies = new Supplies(p.house, p.things, this.actors, this.state, this.interact); p.scene.add(this.actors.group, this.outside.group);
    this.player.onStep = (_s, loud) => this.onSound('step', this.player.feet, loud); this.player.onLand = (v) => this.onSound('land', this.player.feet, Math.min(1, v / 8)); this.supplies.onLand = (at) => this.onSound('hit_wood', at, 1); this.supplies.onTake = (i) => this.onSound(pickup(i), this.player.eye, .8); this.interact.onUse = () => this.guns.hands.tap(); this.doorways(); this.puzzles = new Puzzles(this); this.lift = new Lift(this); this.held = new Held(this); this.care = new Care(this); this.clues = new Clues(this); this.cards = new Cards(this); this.glass = new Glass(this); this.hints = new Hints(this); this.guide = new Guide(this); this.effects = new Effects(p.house); p.scene.add(this.effects.group); this.guns = new Guns(this); this.effects.onTinkle = (at, shell) => this.onSound(shell ? 'case_shell' : 'case_brass', at, .3);
    // the cases fly past right in front of the lamp: like what she holds they get only its spill, or they would be white
    void this.held.ready.then(() => this.effects.stock(() => { const o = new THREE.Object3D().add(this.held.things.get('Casing38'), this.held.things.get('ShellSpent')), l = this.actors.add(o, 'hall', .05); return { o, enter: (r) => this.actors.enter(l, r) }; })); this.foes = new Foes(this); this.deep = new Deep(this); this.household = new Household(this); this.ending = new Ending(this); this.names();
  }
  /** Whatever can be used and has no name yet says what it is, and what it needs. */
  private names() {
    for (const u of this.interact.list.values()) { if (u.text) continue; const [kind, which] = u.id.split(':'), d = kind === 'door' ? DOORS.find((x) => x.id === which)! : null, words = d ? () => doorWords(this.state, d, this.room) : WORK[kind] && (() => WORK[kind](this.state, which)); if (!words) continue; u.text = () => words().text; u.how ??= d ? () => this.doors.get(which).sealed > 0 ? 'steam holds a shutter behind it' : words().how : () => words().how; }
  }
  /** Writes a caption: what somebody says, or what Ines thinks. */
  say(text: string, seconds = 4) { this.quiet = seconds; this.onSay(text, seconds); }
  private doorways() {
    for (const d of DOORS) {
      if (d.kind === 'open') continue; const v = this.doors.get(d.id), at = v.handle;
      if (d.kind === 'shutter') { const { base, crank } = this.winch(d.id), turn = base.position.clone(); this.interact.add({ id: 'door:' + d.id, room: d.rooms, at: turn, slack: .5, reach: REACH, can: () => v.amount < 1, use: () => { if (this.state.pass(d.id, this.room) !== 'open') { this.state.marks['tried:' + d.id] = 1; this.onSound('locked', at, .5); this.say(refused(this.state, d, this.room), 3.5); this.interact.drop(); } }, held: (dt) => { if (this.state.pass(d.id, this.room) !== 'open') return; if (v.amount === 0) { this.state.opened.add(d.id); this.onSound('fit', turn, .8); } this.doors.crank(d.id, dt / 4); crank.rotation.z -= dt * 5; } }); continue; }
      this.interact.add({ id: 'door:' + d.id, room: d.rooms, at, reach: d.set === 'cellardoor' ? 1.95 /* over its sill */ : REACH, mesh: d.set === 'cellardoor' ? () => [this.p.house.set('cellardoor').node('Door')] : d.set ? undefined : () => v.leaves.map((l) => l.pivot), slack: .35, can: () => (!v.moving || v.held > .3 /* she stands in its way: let her turn it back */) && (d.kind !== 'bookcase' || v.amount < .5 && this.state.is('globe_done')) && (d.id !== 'hall_lift' || !this.state.is('lift_down')) && (d.id !== 'lift_well' || this.state.is('lift_down')), use: () => {
        const pass = this.state.pass(d.id, this.room); if (pass !== 'open' || v.sealed > 0) { this.state.marks['tried:' + d.id] = 1; this.doors.try(d.id); this.onSound('locked', at, .8); this.say(refused(this.state, d, this.room), 3.5); return; }
        const first = !!d.opensFrom && !this.state.opened.has(d.id); if (d.opensFrom || d.set === 'cellardoor') this.state.opened.add(d.id); if (first && v.bar) this.onSound('bar', at, .9); const open = v.target < .5; this.doors.set(d.id, open, this.player.feet); this.onSound(doorSound(d, open, first || d.set === 'cellardoor' && v.bolts < .5), at, .9);
      } });
    }
  }
  /** The crank goes into the box on the housing of the storm shutter, on the hall side. */
  private winch(id: string) { const d = DOORS.find((x) => x.id === id)!, base = new THREE.Object3D(); base.position.set(d.at[0] + .16, 1.18, d.at[2] - 1.16); base.rotation.y = Math.PI / 2; const crank = this.p.things.lay('crank_handle'); crank.position.set(0, 0, .23); base.add(crank); this.actors.add(base, d.rooms[0], 0); crank.visible = false; this.winches.push(() => { crank.visible = this.state.opened.has(id); }); return { base, crank }; }
  private winches: (() => void)[] = [];

  // ---- starting, saving, loading
  begin(save?: Save | null) {
    const s = this.state; if (save) s.load(save); else s.load(new GameState().save({ room: 'outside', feet: START.at, yaw: START.yaw, health: PLAYER.health, tonic: 0, lamp: true, ajar: [] })); this.over = false; this.fallen = 0; this.guns.hands.rig.userData.hidden = false; this.time = 0; this.p.input.clear(); this.player.reset(save?.health ?? PLAYER.health, save?.tonic ?? 0); this.lampOn = save?.lamp ?? true; this.boilerAt = s.is('boiler_lit') ? 1e3 : -1;
    this.doors.restore(s.opened, save?.ajar ?? []); this.machines(); this.puzzles.restore(); this.lift.restore(); this.held.reset(); this.guns.reset(); this.glass.reset(); this.effects.clear(); this.care.reset(); this.clues.reset(); this.cards.reset(); this.supplies.reset(); this.foes.reset(); this.deep.reset(); this.household.reset(); this.ending.reset(); this.guide.reset(); this.quiet = 0; this.interact.drop(); this.player.place(new THREE.Vector3(...(save?.feet ?? START.at)), save?.yaw ?? START.yaw); this.room = this.p.house.roomAt(this.player.eye, save?.room ?? 'outside'); this.p.pipeline.u.snap.value = 1; this.light(0, true);
  }
  /** Sets every machine as the state says it stands. */
  private machines() { for (const n of [0, 1]) this.p.house.set('stormwindow', n)?.pose('Shut', this.state.is('shutters_down') ? 1e9 : 0); }
  // ---- what is done to Ines
  /** GDD: the gyroscope slips, blood on the glass, and whatever her hands were doing is over. */
  hurt(n: number, from: THREE.Vector3 | null) {
    const p = this.player; if (this.over || p.health <= 0 || from && this.foes.safe) return; const side = from ? Math.sign((from.x - p.feet.x) * Math.cos(p.yaw) - (from.z - p.feet.z) * Math.sin(p.yaw)) || 1 : Math.random() < .5 ? 1 : -1, k = Math.min(1.3, n / 25); p.health = Math.max(0, p.health - n); this.p.witness.hit(-3.5 * k, side * 4 * k, side * 11 * k); this.p.witness.shake(.5 * k); this.glass.splash('blood', Math.ceil(n / 7), 1.1); this.glass.tear(.1); this.letGo(); this.onSound('hurt', null, .5 + .4 * k); if (p.health <= 0) this.die();
  }
  /** Something has hold of her: she can only shove. */
  grabbed() { this.letGo(); this.p.witness.hit(4, 0, 5); this.onSound('grabbed', null, 1); }
  private letGo() { this.care.stop(); this.guns.interrupt(); this.held.close(); this.interact.drop(); }
  private fallen = 0;
  /** The camera falls and records until the spool runs out. */
  private die() { this.over = true; this.fallen = 0; this.player.frozen = true; this.guns.hands.rig.userData.hidden = true; this.p.witness.drop(this.player.feet.y); this.glass.tear(.35); this.onSound('torn_off', this.player.feet, 1); }
  private dying(dt: number) { if (!this.over || this.player.health > 0) return; const was = this.fallen; this.fallen += dt; this.glass.dead = Math.min(1, this.fallen / 2.5); this.glass.dark = Math.max(0, Math.min(1, (this.fallen - 4.5) / 1.6)); if (this.fallen >= 6.4 && was < 6.4) this.onOver(false); }
  /** The sea has it: the recording breaks off and goes on somewhere else. */
  finish() { this.ending.start(); }
  wake(id: string) { this.onWake(id); } noise(at: THREE.Vector3, metres: number) { this.onNoise(at, metres); }
  async save(k: Spool, at?: Partial<Save>): Promise<boolean> { try { await spools.write(k, { ...this.spool(), ...at }); return true; } catch { return false; } }
  spool(): Save { const f = this.player.feet; return this.state.save({ room: this.room, feet: [f.x, f.y, f.z], yaw: this.player.yaw, health: this.player.health, tonic: this.player.tonic, lamp: this.lampOn, ajar: [...this.doors.all.values()].filter((d) => d.target > .5 && d.def.kind !== 'open').map((d) => d.def.id) }); }
  apply(s: Settings) { const w = this.p.witness, u = this.p.pipeline.u, i = this.p.input; w.strength = s.stabiliser; w.fov = s.fov as typeof w.fov; w.curve = s.fisheye ? s.curve : 0; w.reduced = s.reducedMotion; u.dot.value = s.dot ? 1 : 0; u.rim.value = s.fisheye ? Math.min(1, s.curve) : 0; u.tape.value = s.tape ? s.wear : 0; u.wear.value = u.tape.value * .5; u.jumps.value = s.reducedFlashes || s.reducedMotion ? 0 : 1; i.sensitivity = s.mouse; i.toggles = s.toggles; this.p.pipeline.resolution(s.scale); }

  private light(dt: number, now = false) {
    const lit = this.state.is('boiler_lit'); if (lit && this.boilerAt < 0) this.boilerAt = 0; if (this.boilerAt >= 0) this.boilerAt += dt;
    for (const v of this.p.house.rooms.values()) { const d = v.data, always = v.id === 'lodge' || v.id === 'outside' /* the lanterns at the door burn oil */ || v.id === 'well' && !this.household.dark, want = always || v.id !== 'well' && lit && (now || this.boilerAt > (GAS_DELAY[v.id] ?? 6)) ? 1 : 0, was = d.gas; d.storm = 1; if (now) d.gas = want; else if (d.gas !== want) { const t = want ? Math.min(1, d.gas + dt / 3.2) : Math.max(0, d.gas - dt / 4 * (.4 + 1.6 * Math.random())); d.gas = t; if (was === 0 && want) this.onSound('gas', v.box.getCenter(_a), .5); } const breathe = always || d.gas < 1 ? 1 : 1; d.hot = d.gas * breathe; }
    // lightning: two quick pulses, softened to a single slow one when flashes are reduced
    if (dt > 0) { this.bolt -= dt; if (this.bolt <= 0) { this.bolt = 14 + Math.random() * 26; this.strike = 1; this.thunder = .6 + Math.random() * 2.6; } if (this.thunder > 0 && (this.thunder -= dt) <= 0) this.onSound('thunder', null, .5 + Math.random() * .5); this.strike = Math.max(0, this.strike - dt * (this.p.settings.reducedFlashes ? .9 : 2.4)); const k = this.strike; flash.value = this.p.settings.reducedFlashes ? Math.sin(k * Math.PI) * .06 : k > 0 ? Math.max(0, Math.sin(k * 11) * k) * .55 : 0; }
  }
  private thunder = 0; private drop = 1;
  /** It rains all night. Now and then a drop hits the lens. */
  private rain(dt: number, open: boolean) { const u = this.p.pipeline.u, w = weather(); u.rain.value = open ? 1 : 0; const dark = this.room === 'outside' ? .56 : .1; u.night.value = (u.night.value as number) + (dark - (u.night.value as number)) * Math.min(1, dt * 1.5); (u.sky.value as THREE.Vector3).set(.36, .52, .74).multiplyScalar(w * .24); if (this.room !== 'outside' || this.player.eye.z < 10.8 || this.ending.on) return; if ((this.drop -= dt * (1 + Math.max(0, this.player.pitch) * 3)) < 0) { this.drop = .35 + Math.random() * 1.1; this.glass.rain(); } }

  /** Everything that happens because of where Ines stands. */
  private story() { const s = this.state, p = this.player.feet; s.seen.add(this.room); if (this.room === 'hall' && p.z < 7.9 && !s.is('shutters_down')) { s.set('shutters_down'); this.doors.set('front', false); for (const n of [0, 1]) this.p.house.set('stormwindow', n)?.play('Shut', { speed: 1 + n * .12 }); this.onSound('storm_shutters', _a.set(7, 2, 10), 1); this.p.witness.shake(.5); } }

  tick(dt: number) {
    const { input, phys, witness, house, lamp, bounce } = this.p, pl = this.player; this.time += dt; this.quiet = Math.max(0, this.quiet - dt); this.state.seconds += dt; input.poll(dt); pl.update(dt); this.doors.update(dt, this.room, pl.feet, phys.radius + .06); pl.drift.copy(this.doors.shove).addScaledVector(pl.knock, dt); phys.step(dt); pl.late(dt); this.room = house.roomAt(pl.eye, this.room); this.story();
    this.interact.update(dt, pl.eye, pl.yaw, pl.pitch, this.room, !pl.frozen && !pl.sprinting && !pl.bag /* her hand is in the satchel */, input.pressed('use'), input.down('use')); { const w = this.interact.near?.wheel; if (w && input.wheel && !this.held.busy) { for (let i = Math.abs(input.wheel); i > 0; i--) w(-Math.sign(input.wheel)); input.wheel = 0; /* the guns stay where they are */ } } if (input.pressed('lamp')) { this.lampOn = !this.lampOn; this.onSound(this.lampOn ? 'lamp_on' : 'lamp_off', null, .8); } for (const w of this.winches) w(); this.puzzles.update(dt); this.lift.update(dt); this.care.update(dt); this.held.update(dt); this.guns.update(dt); this.foes.update(dt); this.household.update(dt); this.deep.update(dt); this.dying(dt); this.ending.update(dt); this.clues.update(dt); this.glass.update(dt); this.leaks(dt); this.effects.update(dt);
    // the lamp is fixed to the chest: it follows the body, not the gun
    const cp = Math.cos(pl.pitch), D = _d.set(-Math.sin(pl.yaw) * cp, Math.sin(pl.pitch), -Math.cos(pl.yaw) * cp), R = _r.set(Math.cos(pl.yaw), 0, -Math.sin(pl.yaw)); this.sway.x += ((Math.sin(pl.stride * Math.PI) * .012 * Math.min(1, pl.speed)) - this.sway.x) * Math.min(1, dt * 9); D.addScaledVector(R, this.sway.x).normalize(); lamp.visible = this.lampOn; lamp.position.copy(witness.position).addScaledVector(R, .11).addScaledVector(D, .06); lamp.position.y -= .13; lamp.target.position.copy(lamp.position).add(D); this.held.light(this.lampOn, lamp.position, D); this.effects.lamp(this.lampOn, lamp.position, D);
    const hit = this.lampOn ? phys.cast(lamp.position, D, 12, 1 | 2, _n) : null; bounce.intensity = hit ? this.power * .05 / (1 + hit.t * .5) : 0;
    // a camera turns itself down when its own lamp shines onto something close: otherwise every plate, dial and page near her would be a white spot
    this.glare += ((hit ? Math.max(.16, Math.min(1, (hit.t / 2.05) ** 1.6)) : 1) - this.glare) * Math.min(1, dt * 7); lamp.intensity = this.power * this.glare; if (hit) bounce.position.copy(lamp.position).addScaledVector(D, hit.t).addScaledVector(_n, .35); this.guns.light(bounce); this.held.echo(bounce, this.guns.flashing);
    this.supplies.update(dt, _a.copy(witness.position).addScaledVector(D, .3).setY(witness.position.y - .55)); this.light(dt); /* the air of the shaft is wet, not dusty */ { const d = this.p.pipeline.u.dust; d.value += ((this.room === 'well' ? .00042 : .0011) - d.value) * Math.min(1, dt * 1.5); } witness.lens(this.p.pipeline.aspect); const seen = house.see(this.p.camera, this.room); this.outside.update(seen.has('outside'), seen.has('conservatory')); this.rain(dt, seen.has('outside') || seen.has('conservatory')); this.guide.update(dt); this.hints.update(dt); this.ahead(); house.update(dt, weather()); this.actors.update(weather()); input.end();
  }
  /** Steam across two corridors, in gusts. */
  private leaks(dt: number) { if (!this.state.is('boiler_lit')) return; LEAKS.forEach((l, i) => { if (!this.p.house.rooms.get(l.room)!.visible) return; const k = .55 + .45 * Math.sin(this.time * 1.7 + i * 2); if (Math.random() < dt * 34 * k) this.effects.puff('steam', _a.set(...l.at), _d.set(...l.dir), 1, .16, 1.9, l.room); }); }
  /** Loads the rooms behind the doors of this one, and the ones behind those, before they are needed. */
  private last: RoomId | null = null; private ahead() { if (this.last === this.room) return; this.last = this.room; const near = (r: RoomId) => DOORS.filter((d) => d.rooms.includes(r)).map((d) => d.rooms[0] === r ? d.rooms[1] : d.rooms[0]); void (async () => { const one = near(this.room); await Promise.all(one.map((r) => this.p.house.ensure(r))); for (const r of new Set(one.flatMap(near))) await this.p.house.ensure(r); })(); }
  frame(dt: number) { this.tick(dt); this.p.pipeline.render(this.p.witness, dt); }
  has(f: Flag) { return this.state.is(f); }
}
const _a = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _n = new THREE.Vector3(); void ROOM;
