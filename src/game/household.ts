// The Household: eleven people, the kennel and a horse, grown into one body round the iron frame of an operating engine.
// It hangs over the shaft and sweeps the walkway, tears loose and crawls round the ring, and is given back to the sea.
import * as THREE from 'three/webgpu';
import { AMMO, BOSS, bossHarm, damage, REGIONS } from '../data/balance.ts';
import { PICKUPS, WATER, WELL, wellAt, type ItemId, type Spawn } from '../data/house.ts';
import type { Remark } from '../data/orrin.ts';
import type { Sound } from '../data/sounds.ts';
import { loadActor } from '../engine/actor.ts';
import { Body } from '../engine/body.ts';
import { Chains } from '../engine/chains.ts';
import { STATIC, type Physics } from '../engine/physics.ts';
import { ease, pulse, rand, smooth, UP, wrap } from './creature.ts';
import type { Game } from './game.ts';
import type { Struck } from './guns.ts';
import { Orrin } from './orrin.ts';
import { Pillars } from './pillars.ts';
import { carry, hole, splatter, type Wound } from './wounds.ts';

type Act = '' | 'rise' | 'hang' | 'sweep' | 'limp' | 'tear' | 'drop' | 'under' | 'climb' | 'crawl' | 'slam' | 'smash' | 'stun' | 'slide' | 'drag';
const [CX, W, CZ] = WELL.centre, rad = Math.PI / 180, HANG = -.7, DEEP = -5.6, RING = 8.7, HOLES = 30, lerp = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Which arms go limp when a governor breaks, and which way every arm points from the body: to its left, forward. */
const GOVERNS = [[1, 2], [4, 5], [3, 6]], ARMS = [[.73, .68], [1, -.08], [.63, -.78], [-.76, .65], [-1, -.14], [-.58, -.81]], STUBS = [[-1, -1], [-1, -1], [-1, 1], [1, 1], [1, 1], [1, -1]];
/** Seconds of an attack: the chains pull tight at 0, the arms are on the walkway from `from` to `to`. */
const SWEEP = { aim: .95, go: 1.38, from: 1.44, to: 1.76, end: 3.1, out: 5.5 }, SLAM = { land: 1.32, end: 2.9, from: 3.5, reach: 3.7 }, CLIMB = 2.6, SLIDE = 2.1;
/** The hub of the sluice wheel from the middle of its frame: to the left, towards the shaft. */
const HUB = [-.62, .62];
/** Whose voice cries out when a bullet finds the flesh there. */
const CRY: Record<string, Sound> = { cook: 'cry_woman', maid: 'cry_woman', isolde: 'cry_woman', guest2: 'cry_woman', guest4: 'cry_woman', horse: 'cry_horse', hound1: 'cry_hound', hound2: 'cry_hound', hump: 'cry_deep', core: 'cry_deep' };
const GUESTS = { guest_lisle: 'guest3', guest_ashcombe: 'guest4' } as const; type Guest = keyof typeof GUESTS;
const ring = (a: number, r: number, y: number, out: THREE.Vector3) => out.set(CX - Math.sin(a) * r, W + y, CZ - Math.cos(a) * r);

export class Household {
  g: Game; orrin: Orrin; pillars: Pillars; chains: Chains; mass: Body | null = null; private yoke: Body | null = null; private loading: Promise<void> | null = null; private solid: ReturnType<Physics['creature']>;
  /** GDD: 0 not met yet, 1 at table, 2 off the frame, 3 high water, 4 the sea has it */ phase = 0; act: Act = ''; t = 0; health = BOSS.health as number; governors = [0, 0, 0]; /** turns of the sluice wheel, and seconds into the next */ turns = 0; turn = 0; drive = 0; /** 0..1 how far the sea has come in */ sea = 0; /** the lights have failed */ dark = false;
  at = new THREE.Vector3(); yaw = 0; /** angle on the ring, and which way round it goes */ a = 0; way = 1; private tip = 0; private vy = 0; private speed = 0; private clock = 0; private wait = 0; private aim = 0; private spin = 1; private breath = 0; private flip = 0; private high = 0; private out = 0; private hit = false; private freed = new Set<Guest>(); private spent = new Set<number>(); private jets: { at: THREE.Vector3; dir: THREE.Vector3; t: number }[] = []; private wounds: Wound[] = []; private holes: THREE.Object3D[] = []; private limp = [0, 0, 0, 0, 0, 0]; private stopped = new Map<number, number>(); private cries = new Map<string, number>(); private jerks = new Map<string, { x: number; z: number; k: number; t: number }>();
  /** phosphor burns on it: seconds left, and the bone it sticks to */ private fire = 0; private lit = 'core';
  // how much each movement shows in the pose
  private crawlT = 0; private walk = 0; private sweepT = 0; private sweepW = 0; private stagT = 9; private droop = 0; private raise = 0; private tuck = 0; private look = 0; private sunk = 0; private frame = new THREE.Vector3(); private frameV = new THREE.Vector3(); private wet = 0;
  constructor(g: Game) {
    this.g = g; this.orrin = new Orrin(g); this.pillars = new Pillars(g); this.chains = new Chains(g.p.house.shared.reflections, WELL.anchors.map((d) => new THREE.Vector3(...wellAt(d, WELL.anchorRadius, 8.45)))); g.actors.add(this.chains.mesh, 'well', 5); this.chains.mesh.position.set(0, 0, 0); this.solid = g.p.phys.creature(1.3, .3); g.foes.also.push((f, d, m) => this.target(f, d, m), (f, d, m) => this.valve(f, d, m)); this.wheel();
  }
  /** Reads the models while the lift is still on its way. */
  load() {
    return this.loading ??= (async () => {
      const g = this.g, m = await loadActor('household', g.p.house.shared.reflections); for (const n of Object.keys(GUESTS)) g.foes.call(n); this.mass = new Body(m, {}); this.mass.keep(/IronYoke/, false); this.mass.centre = 'core'; for (const n of [1, 2, 3]) this.mass.loosen('Governor' + n); this.yoke = new Body(m, {}); this.yoke.keep(/IronYoke/); this.yoke.centre = 'yoke';
      this.mass.ignore = (r, b) => r === 'iron' || r === 'governor' && this.governors[+b.slice(-1) - 1] <= 0 || this.freed.size > 0 && [...this.freed].some((f) => b.startsWith(GUESTS[f])); this.yoke.ignore = (r) => r !== 'iron'; g.actors.add(this.mass.root, 'well', 1.6); g.actors.add(this.yoke.root, 'well', 3.4); this.reset();
    })();
  }
  /** metres a second round the ring */ get pace() { return this.speed; }
  /** Is the fight going on? */ get on() { return this.phase > 0 && this.phase < 4; }
  private get ashore() { return this.act === 'climb' && this.t > CLIMB * .55 || this.act === 'crawl' || this.act === 'slam' || this.act === 'smash' || this.act === 'stun'; }
  private do(a: Act) { this.act = a; this.t = 0; this.hit = false; }
  reset() {
    const g = this.g; this.dry = this.given = this.fire = 0; this.phase = this.turns = this.turn = this.drive = this.sea = this.sunk = this.clock = this.tip = this.vy = this.high = this.speed = this.walk = this.sweepW = this.raise = this.tuck = this.wet = 0; this.do(''); this.health = BOSS.health; this.governors = [0, 0, 0].map(() => BOSS.governor); this.dark = false; g.wade = 1; this.freed.clear(); this.spent.clear(); this.jets = []; this.wounds = []; this.limp.fill(0); this.stopped.clear(); this.jerks.clear(); this.cries.clear(); this.stagT = 9; this.droop = 1; this.a = 0; this.yaw = Math.PI; this.orrin.reset(); this.pillars.reset(); this.at.set(CX, W + DEEP, CZ); this.frame.copy(this.at); this.frameV.set(0, 0, 0); for (const c of this.chains.all) c.tight = true;
    for (const h of this.holes) h.removeFromParent(); this.holes = []; if (this.mass) { for (const m of this.mass.loose.values()) m.visible = true; for (const b of Object.values(GUESTS)) this.mass.bone(b).scale.setScalar(1); } this.solid.move(_a.set(CX, W - 60, CZ), true); const s = g.p.house.set('sluice'); s?.when('handle', () => { s.node('CrankHandle').visible = false; }); s?.pose('Turn1', 0); if (g.state.is('boss_dead')) this.phase = 4;
  }

  // ---- the wheel
  /** Why it does not turn yet, for the label at it; nothing when it does. */
  private get jammed() { return !this.g.state.has('crank_handle') ? 'the crank is missing' : this.phase < 3 ? 'it will not turn until the thing is worn down: shoot it' : this.act !== 'under' || this.wait <= 1e3 ? 'shoot the thing back into the water first' : ''; }
  private wheel() {
    const q = WELL.wheel * rad, c = Math.cos(q), s = Math.sin(q), at = new THREE.Vector3(...wellAt(WELL.wheel, WELL.outer - .85, 1.3)).add(_a.set(HUB[0] * c + HUB[1] * s, 0, -HUB[0] * s + HUB[1] * c)); this.g.interact.add({
      id: 'sluice', room: 'well', at, slack: 1, can: () => this.phase < 4 && this.turns < BOSS.turns, how: () => this.jammed,
      use: () => { const why = this.jammed; if (why) { this.g.interact.drop(); this.g.onSound('stuck', at, .5); this.g.say(`The wheel: ${why}.`, 3); return; } const s = this.g.p.house.set('sluice'); if (s) s.node('CrankHandle').visible = true; if (!this.turn && !this.turns) this.g.onSound('fit', at, .8); },
      held: (dt) => { if (this.jammed) return this.g.interact.drop(); const was = this.turn; this.turn += dt; if (Math.floor(was * 2) !== Math.floor(this.turn * 2)) this.g.p.witness.shake(.06); if (this.turn >= BOSS.turnSeconds) this.turned(at); },
    });
  }
  private turned(at: THREE.Vector3) { const g = this.g; g.p.house.set('sluice')?.pose('Turn' + (this.turns + 1), 1e9); this.turns++; this.turn = 0; g.state.marks['sluice'] = this.turns + 1; g.interact.drop(); g.onSound(this.turns < BOSS.turns ? 'gate' : 'gate_open', at, 1); g.p.witness.shake(.4); if (this.turns < BOSS.turns) { this.orrin.remark(('turn' + this.turns) as Remark); this.wait = .9; const side = wrap(this.her - WELL.wheel * rad) > 0 ? -1 : 1; this.a = WELL.wheel * rad + side * .3; } else { this.phase = 4; this.a = WELL.wheel * rad; this.do('drag'); g.foes.list.forEach((c) => { if (!c.dead && c.room === 'well') c.kill(null); }); } }
  /** Held, it goes on; let go, the weight of the water turns it back. */
  private unwind(dt: number) { if (this.phase !== 3 || this.turns >= BOSS.turns) return; this.turn = Math.max(0, this.turn - dt * .5); this.g.p.house.set('sluice')?.pose('Turn' + (this.turns + 1), this.turn); }

  // ---- being shot
  private target(from: THREE.Vector3, dir: THREE.Vector3, max: number): Struck | null {
    if (!this.mass || !this.on || this.act === 'under') return null; const h = this.mass.hit(from, dir, max, 4.8), y = this.phase === 1 ? this.yoke!.hit(from, dir, h?.t ?? max, 3.4) : null /* later the empty frame stops no bullets */, b = y && (!h || y.t < h.t) ? y : h; if (!b) return null;
    return { t: b.t, hit: (ammo, d, at) => { this.wounds.push({ region: b.region, bone: b.bone, ammo, dir: d.clone(), at: at.clone(), far: b.t, harm: damage('household', b.region, ammo) * carry(ammo, b.t) }); } };
  }
  /** The steam valves on the wall. One bursts for good when it is shot while the Household is beside it. */
  private valve(from: THREE.Vector3, dir: THREE.Vector3, max: number): Struck | null {
    if (!this.on) return null; let best: Struck | null = null; WELL.valves.forEach((deg, i) => {
      if (this.spent.has(i)) return; const c = _a.set(...wellAt(deg, 10.4, 1.2)), t = _b.subVectors(c, from).dot(dir); if (t < 0 || t > max || t > (best?.t ?? 1e9) || _b.copy(from).addScaledVector(dir, t).distanceTo(c) > .27) return; const at0 = c.clone();
      best = { t, hit: () => { const g = this.g, inward = new THREE.Vector3(CX - at0.x, 0, CZ - at0.z).normalize(); g.effects.puff('spark', at0, inward, 5, .9, 1, 'well'); if (this.phase !== 2 || !this.ashore || Math.abs(wrap(deg * rad - this.a)) * RING > 3.1) { g.effects.puff('steam', at0, inward, 8, .3, 1.4, 'well'); g.onSound('spine_steam', at0, .8); return; } if (this.spent.has(i)) return;
        this.spent.add(i); this.jets.push({ at: at0, dir: inward, t: BOSS.valveStun }); this.health -= BOSS.valve; this.stagT = 0; g.onSound('valve_stun', at0, 1); g.p.witness.shake(.35); if (g.player.feet.distanceTo(at0) < 3.4) { g.glass.steam = 1; } this.do('stun'); this.orrin.remark('valve'); this.after(); } };
    }); return best;
  }
  private resolve() {
    const g = this.g, all = this.wounds; this.wounds = []; const room = 'well'; let blast = 0; all.forEach((w, i) => {
      const r = REGIONS.household[w.region], who = w.bone.split('_')[0]; splatter(g, r, w, w.bone.endsWith('_head'), i < 4, all.length, room); const harm = bossHarm(w.region, w.ammo) * carry(w.ammo, w.far); blast += harm; this.wear(harm); if (w.ammo === 'phosphor') { this.fire = AMMO.phosphor.burn!.seconds; this.lit = w.bone; }
      if (w.region === 'orrin' || w.region === 'iron') return; if (w.region === 'governor') { const n = +w.bone.slice(-1) - 1; if (this.governors[n] > 0 && (this.governors[n] -= w.harm) <= 0) this.broken(n, w); return; }
      if (this.holes.length < HOLES) this.holes.push(hole(this.mass!, w, g.foes.hole, 1.3)); const s = Math.sin(this.yaw), c = Math.cos(this.yaw), j = this.jerks.get(w.bone); this.jerks.set(w.bone, { x: w.dir.x * c - w.dir.z * s, z: w.dir.x * s + w.dir.z * c, k: Math.min(.7, (j && j.t < .2 ? j.k : 0) + (w.region === 'arm' ? .16 : .26)), t: 0 });
      if (w.region === 'flesh') { if ((this.cries.get(who) ?? -9) < this.clock - 1.3) { this.cries.set(who, this.clock); g.onSound(CRY[who] ?? 'cry_man', w.at, 1); } } else if (this.phase === 1 && this.act === 'sweep') { const n = +w.bone[3], sum = (this.stopped.get(n) ?? 0) + w.harm; this.stopped.set(n, sum); if (sum >= BOSS.armStop && this.limp[n - 1] <= 0) { this.limp[n - 1] = BOSS.armLimp; g.onSound('snap', w.at, 1); g.onSound('choir_cry', w.at, .7); if (n <= 3 && !this.hit) { this.sweepT = Math.max(this.sweepT, 1.9); this.t = Math.max(this.t, SWEEP.to + .2); this.stagT = 0; } } }
      if (w.far < 2) g.glass.splash('blood', all.length > 1 ? 1 : 2, .8);
    });
    if (all.some((w) => w.region === 'orrin')) { this.orrin.cut(); this.jerks.set('orrin', { x: 0, z: -1, k: .12, t: 0 }); } if (blast > 90 && this.ashore) { this.speed *= .3; this.breath = Math.max(this.breath, .5); if (this.stagT > 1.2 && this.act === 'crawl') this.stagT = 0; } this.after();
  }
  /** Every hit counts, in every phase. On its chains it cannot die yet: it tears loose first. */
  private wear(harm: number) { if (this.phase === 1) this.health = Math.max(1, this.health - harm); else if (this.phase === 2) this.health -= harm; else if (this.phase === 3 && this.act !== 'slide') this.drive += harm; }
  /** GDD: phosphor goes on burning, 15 a second for four seconds. The water puts it out. */
  private burn(dt: number) {
    if (this.act === 'under') { this.fire = 0; return; } const harm = AMMO.phosphor.burn!.perSecond * Math.min(dt, this.fire); this.fire -= dt; if (Math.random() < dt * 40) { this.mass!.at(this.lit, _a); _a.x += rand(-.35, .35); _a.y += rand(-.2, .5); _a.z += rand(-.35, .35); this.g.effects.puff('fire', _a, UP, 1, .5, 1.6, 'well'); }
    if (this.phase === 1 || this.ashore) { this.wear(harm); this.after(); }
  }
  /** What the loss of health sets off. */
  private after() {
    if (this.phase === 1 && this.health <= BOSS.tear && !this.torn) this.tearLoose();
    if (this.phase === 2) { for (const [n, at] of Object.entries(BOSS.leave) as [Guest, number][]) if (this.health <= at && !this.freed.has(n) && this.health > 0) this.free(n); if (this.health <= 0 && this.act !== 'slide') { this.health = 0; this.do('slide'); this.stagT = 0; this.orrin.quiet(); this.g.onSound('choir_cry', this.at.clone(), 1); } }
    if (this.phase === 3 && this.drive >= BOSS.drive && this.ashore) { this.do('slide'); this.stagT = 0; this.g.onSound('choir_cry', this.at.clone(), 1); }
  }
  private broken(n: number, w: Wound) {
    const g = this.g, at = this.mass!.at('governor' + (n + 1), new THREE.Vector3()), left = this.governors.filter((h) => h > 0).length; const o = this.mass!.detach('Governor' + (n + 1)); if (o) g.foes.debris.drop(o, 'well', new THREE.Vector3(w.dir.x * 2 + rand(-1, 1), 2.6, w.dir.z * 2 + rand(-1, 1)), 'brass'); g.effects.puff('spark', at, UP, 12, .9, 1.4, 'well'); g.onSound('governor', at, 1); g.onSound('choir_cry', at, .7); this.jets.push({ at, dir: UP.clone(), t: 2.4 }); for (const k of GOVERNS[n]) this.limp[k - 1] = BOSS.armLimp; this.stagT = 0; g.p.witness.shake(.25);
    if (left) { this.orrin.remark(('governor' + (3 - left)) as Remark); g.onSound('limp', at, .8); } if (this.phase !== 1 || this.torn) return; if (left) { this.do('limp'); this.chains.jerk(1.5); } else this.tearLoose();
  }
  private get torn() { return this.act === 'tear' || this.act === 'drop'; }
  /** It has had enough of the chains. */
  private tearLoose() { this.orrin.remark('governor3'); this.do('tear'); this.chains.jerk(1.5); for (const c of this.chains.all) c.tight = true; this.g.onSound('tear', this.at.clone(), 1); }
  /** One of the last two guests at the table gets up. */
  private free(n: Guest) {
    const at = this.g.p.nav.floor(ring(this.a - this.way * .3, 9, 0, _a), 'small', 2.4) ?? ring(this.a - this.way * .3, 9, 0, _a), sp: Spawn = { id: n, kind: 'footman', room: 'well', at: [at.x, at.y, at.z], face: this.yaw + Math.PI, habit: 'stand', model: n, health: .5 }, c = this.g.foes.bring(sp); if (!c) return; this.freed.add(n); this.mass!.bone(GUESTS[n]).scale.setScalar(.001); c.do('down'); c.slip.copy(this.forward).multiplyScalar(-3); this.g.effects.puff('mist', this.mass!.at(GUESTS[n], _b), UP, 12, .9, 1.6, 'well'); this.g.onSound('flesh_torn', _b.clone(), 1); this.stagT = 0; this.orrin.remark(n); /* it leaves the walkway to the one who got up */ this.wait = BOSS.away; this.do('slide');
  }

  // ---- what it does
  private get forward() { return _f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  /** Where Ines is on the ring. */
  get her() { const p = this.g.player.feet; return Math.atan2(CX - p.x, CZ - p.z); }
  private turnTo(to: number, rate: number, dt: number) { const e = wrap(to - this.yaw), m = rate * dt; this.yaw = wrap(this.yaw + clamp(e, -m, m)); return Math.abs(e); }
  private splash(at: THREE.Vector3, k = 1) { const g = this.g; for (let i = 0; i < 10 * k; i++) { _b.set(at.x + rand(-1.6, 1.6), W + g.deep.level + .05, at.z + rand(-1.6, 1.6)); g.effects.puff('splash', _b, UP, 3, .7, 1.4 + 1.6 * k * Math.random(), 'well'); if (i % 3 === 0) g.effects.puff('smoke', _b, UP, 1, .8, 3.2, 'well'); } g.onSound('splash', at.clone(), Math.min(1, .6 + .3 * k)); this.wet = Math.max(this.wet, k); if (g.player.feet.distanceTo(at) < 5) g.glass.splash('water', 5); }
  private begin() { const g = this.g; this.phase = 1; g.doors.set('lift_well', false); g.doors.get('lift_well').sealed = 1e6; g.onSound('cage_close', g.doors.get('lift_well').handle, 1); g.state.marks['household'] = 1; for (const n of Object.keys(GUESTS)) delete g.state.dead[n]; this.do('rise'); g.onSound('chain_run', new THREE.Vector3(CX, W + 7, CZ), 1); }
  /** The wall of the shaft that hides somebody from an arm. */
  private behind(): THREE.Vector3 | null { const f = this.g.player.feet, o = _a.set(this.at.x, W + 1, this.at.z), d = _b.set(f.x, W + 1, f.z).sub(o), l = d.length(), h = this.g.p.phys.cast(o, d.divideScalar(l), l - .1, STATIC); return h ? o.clone().addScaledVector(d, h.t) : null; }
  /** Metres between an arm and Ines, between her ankles and her head. */
  private reach(n: number) { const f = this.g.player.feet, m = this.mass!; let best = 9; for (const [p, q] of [['_2', '_3'], ['_3', '_fingers']]) { const a = m.at(`arm${n}${p}`, _a), b = m.at(`arm${n}${q}`, _b), dx = b.x - a.x, dz = b.z - a.z, t = clamp(((f.x - a.x) * dx + (f.z - a.z) * dz) / (dx * dx + dz * dz || 1)), y = a.y + (b.y - a.y) * t; if (y < f.y + 1.75 && y > f.y - .5) best = Math.min(best, Math.hypot(a.x + dx * t - f.x, a.z + dz * t - f.z)); } return best; }

  private think(dt: number) {
    const g = this.g, t = this.t, past = (s: number) => t >= s && t - dt < s, her = this.her;
    switch (this.act) {
      case 'rise': this.at.y = W + lerp(DEEP, HANG, smooth(t / 5)); this.turnTo(her + Math.PI, .6, dt); if (past(.02)) this.orrin.turn('table', 3.2); if (past(1.6)) this.splash(this.at, 1.6); if (past(5)) g.onSound('chain', this.at.clone(), 1); if (t > 5.4) { for (const c of this.chains.all) c.tight = false; this.wait = 1.8; this.do('hang'); } break;
      case 'hang': case 'limp': { const k = this.act === 'limp' ? 0 : 1; this.yaw = wrap(this.yaw + this.spin * .34 * k * dt); this.high -= k * dt; _a.set(CX + Math.sin(this.clock * .5) * .4, W + HANG + 2.3 * pulse(this.high, .2, BOSS.high, 1.4) + Math.sin(this.clock * .9) * .06, CZ + Math.cos(this.clock * .37) * .4); this.at.lerp(_a, ease(1.6, dt)); if (this.act === 'limp') { if (t > BOSS.armLimp) { this.high = BOSS.high; this.wait = BOSS.high; g.onSound('chain_run', new THREE.Vector3(CX, W + 7, CZ), .9); this.do('hang'); } break; }
        if ((this.wait -= dt) <= 0 && !g.over && g.room === 'well') { this.do('sweep'); this.aim = her; this.stopped.clear(); for (const [i, c] of this.chains.all.entries()) c.tight = Math.abs(wrap(WELL.anchors[i] * rad - her)) < 1.1; g.onSound('chain', ring(her, 5, 6, new THREE.Vector3()), 1); g.onSound('sweep', ring(her, 6, 1.4, new THREE.Vector3()), 1); } break; }
      case 'sweep': {
        if (t < SWEEP.aim) this.aim += clamp(wrap(her - this.aim), -1.4 * dt, 1.4 * dt); const r = t < SWEEP.go ? 1.7 * smooth(t / 1.2) : lerp(1.7, SWEEP.out, smooth((t - SWEEP.go + .12) / .34)) * smooth((SWEEP.end + .5 - t) / 1.4), y = HANG - .12 * smooth(t / 1.2) + .1 * pulse(t, 1.3, 2.2, .3); this.at.lerp(ring(this.aim, r, y, _a), t > SWEEP.go ? 1 : ease(6, dt)); this.turnTo(this.aim + Math.PI - .85, 4.2, dt); this.sweepT = t < .3 ? 0 : t < 1 ? (t - .3) / .7 * .6 : t < SWEEP.go ? .6 + (t - 1) / (SWEEP.go - 1) * .5 : Math.max(this.sweepT, 1.1) + dt;
        if (!this.hit && t >= SWEEP.from && t <= SWEEP.to && !g.over && [1, 2, 3].some((n) => this.limp[n - 1] <= 0 && this.reach(n) < .55)) { this.hit = true; const wall = this.behind(); if (wall) { g.effects.puff('dust', wall, UP, 12, 1, 2, 'well'); g.onSound('hit_stone', wall, 1); g.onSound('slam', wall, .7); g.p.witness.shake(.4); this.stagT = 0; } else { g.hurt(BOSS.sweep, this.at); g.player.knock.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(5.5); g.onSound('swept', g.player.feet, 1); } }
        if (t > SWEEP.end) { for (const c of this.chains.all) c.tight = false; this.spin = Math.random() < .5 ? -1 : 1; const gone = this.governors.filter((h) => h <= 0).length; this.wait = rand(BOSS.rest[0], BOSS.rest[1]) - gone * .5; this.do('hang'); } break; }
      case 'tear': this.at.lerp(_a.set(CX, W + HANG - .25 * smooth(t), CZ), ease(4, dt)); if (Math.floor(t * 7) !== Math.floor((t - dt) * 7)) { this.chains.jerk(.6); g.p.witness.shake(.12); } if (past(.9)) this.stagT = 0; if (t > 1.9) { g.p.witness.shake(.5); this.vy = 0; this.frame.copy(this.at); this.frameV.set(.6, 2.6, -.4); for (const c of this.chains.all) c.tight = false; this.chains.jerk(5); g.state.marks['frame'] = 1; this.do('drop'); } break;
      case 'drop': { const was = this.at.y; this.vy -= 9.81 * dt; this.at.y += this.vy * dt; this.tip = Math.min(.5, this.tip + .6 * dt); if (was > W - 2 && this.at.y <= W - 2) { this.splash(this.at, 2.4); g.p.witness.shake(.5); } if (this.at.y < W - 7) { this.phase = 2; this.wait = 2.6; this.do('under'); this.orrin.quiet(); } break; }
      case 'under': this.sunk = 1; this.at.y = W - 9; if (this.wait < 1e3 && (this.wait -= dt) <= 0) { this.sunk = 0; if (this.phase === 2) this.a = wrap(her + (Math.random() < .5 ? 1 : -1) * rand(1.5, 2.3)); this.drive = 0; this.out = 0; this.do('climb'); this.splash(ring(this.a, 5.6, 0, _c), 1.6); g.onSound('climb', _c.clone(), 1); } break;
      case 'climb': { const k = t / CLIMB; ring(this.a, lerp(5, RING, smooth((k - .3) / .7)), lerp(-4.4, 0, smooth(k * 1.35)) + .75 * Math.sin(Math.PI * clamp((k - .35) / .65)), this.at); this.tip = -.95 * (1 - smooth(k * 1.1)); this.yaw = this.a + Math.PI; this.walk = 1; this.crawlT += dt * 1.4; if (Math.random() < dt * 30) g.effects.puff('splash', _b.copy(this.at).add(_c.set(rand(-1.4, 1.4), rand(.4, 1.8), rand(-1.4, 1.4))), DOWN, 2, .5, 1, 'well'); if (k >= 1) { this.tip = 0; this.flip = 0; this.breath = .3; this.speed = 0; this.way = wrap(her - this.a) >= 0 ? 1 : -1; if (this.phase === 2 && !this.orrin.talking) this.orrin.turn('ring', .6); this.do('crawl'); } break; }
      case 'crawl': {
        const d = wrap(her - this.a); this.flip -= dt; this.breath -= dt; if (Math.abs(d) < 2.7 && Math.sign(d) !== this.way && this.flip <= 0 && Math.abs(d) > .06) { this.way = Math.sign(d); this.flip = 1.6; } const dd = this.way * d, arc = (dd < -.06 ? dd + Math.PI * 2 : Math.max(0, dd)) * RING, err = this.turnTo(this.a - this.way * Math.PI / 2, 2.4, dt), stun = pulse(this.stagT, 0, 1.2, .2);
        for (const p of this.pillars.all) if (p.col) { const q = this.way * wrap(p.a - this.a) * RING; if (q > 0 && q < 2.5 && err < .5) { this.do('smash'); return; } } if (arc < SLAM.from && err < .4 && this.breath <= 0 && !g.over) { this.do('slam'); g.onSound('slam_warning', this.at.clone(), 1); break; }
        const want = arc < 2.2 || this.breath > 0 && arc < 5 || g.over ? 0 : BOSS.crawl * Math.max(0, Math.cos(Math.min(1.57, err))) ** 2 * (1 - stun * .8); this.speed += (want - this.speed) * ease(4, dt); this.a = wrap(this.a + this.way * this.speed * dt / RING); if (Math.floor(this.crawlT * 2) !== Math.floor((this.crawlT - dt * this.speed * .75) * 2)) { g.p.witness.shake(Math.min(.1, .5 / Math.max(3, g.player.feet.distanceTo(this.at)))); } break; }
      case 'smash': this.turnTo(this.a - this.way * Math.PI / 2, 2.4, dt); this.speed *= Math.exp(-5 * dt); if (past(.02)) g.onSound('slam_warning', this.at.clone(), .8); if (past(.62)) { const p = this.pillars.all.filter((x) => x.col).sort((x, y) => Math.abs(wrap(x.a - this.a)) - Math.abs(wrap(y.a - this.a)))[0]; if (p) this.pillars.smash(p, this.forward.clone()); } if (t > 1.35) { this.breath = Math.max(this.breath, 0); this.do('crawl'); } break;
      case 'slam': this.turnTo(this.a - this.way * Math.PI / 2, 1.2, dt); this.speed *= Math.exp(-6 * dt); if (past(SLAM.land - .16)) g.onSound('whoosh', this.at.clone(), .9); if (past(SLAM.land)) this.land(); if (t > SLAM.end) { this.breath = rand(1, 1.9); this.do('crawl'); } break;
      case 'stun': this.speed = 0; if (this.stagT > 1.5) this.stagT = .3; if (t > BOSS.valveStun) { this.breath = .6; if (this.phase === 2) this.orrin.turn('ring', 2); this.do('crawl'); } break;
      case 'slide': { const k = t / SLIDE; ring(this.a, lerp(RING, 5, smooth(k * 1.3)), lerp(0, -5.6, smooth((k - .25) / .75)), this.at); this.turnTo(this.a + Math.PI, 3, dt); this.tip = -.9 * smooth(k * 1.4); this.walk = 1; this.crawlT -= dt * 2; if (past(SLIDE * .62)) this.splash(ring(this.a, 5.4, 0, _c), 1.6); if (k >= 1) { this.do('under'); this.tip = 0; this.sunk = 1; if (this.phase === 3) this.wait = 1e9; else if (this.health > 0) this.wait = BOSS.away; else { this.wait = 1e9; this.flood(); } } break; }
      case 'drag': {
        const k = t; ring(this.a, lerp(5, 7.2, smooth(k / 1.8)), lerp(-4.2, -.6, smooth(k / 1.8)) - 8 * smooth((k - 3.4) / 3.2) + Math.sin(k * 9) * .05, this.at); this.tip = -.75 + .5 * smooth((k - 3.4) / 2); this.yaw = this.a + Math.PI; this.sunk = t < 6.6 ? 0 : 1; if (past(.05)) { this.splash(ring(this.a, 5.4, 0, _c), 2.4); g.onSound('drag', _c.clone(), 1); this.stagT = 0; } if (past(2)) this.orrin.remark('end'); if (past(2.6)) { g.onSound('choir_cry', this.at.clone(), 1); this.stagT = 0; } if (past(4.6)) { this.splash(ring(this.a, 5.2, 0, _c), 2); this.orrin.quiet(); g.say('', .1); } if (t < 6) g.p.witness.shake(.1); if (t < 5) g.player.knock.add(_b.set(CX - g.player.feet.x, 0, CZ - g.player.feet.z).normalize().multiplyScalar(dt * 5)); if (past(6.6)) { g.state.set('boss_dead'); this.dark = false; } if (past(11.5)) g.finish(); break; }
    }
  }
  /** The front arms come down. */
  private land() {
    const g = this.g, f = g.player.feet, F = this.forward, dx = f.x - this.at.x, dz = f.z - this.at.z, z = dx * F.x + dz * F.z, x = dx * F.z - dz * F.x, at = _c.copy(this.at).addScaledVector(F, 2.5).setY(W + Math.max(0, g.deep.level)); g.onSound('slam', at.clone(), 1); g.p.witness.shake(Math.min(.8, 3 / Math.max(2.5, Math.hypot(dx, dz)))); for (let i = 0; i < 6; i++) g.effects.puff(g.wade < 1 ? 'splash' : 'dust', _b.copy(at).add(_a.set(rand(-1.6, 1.6), .05, rand(-1.6, 1.6))), UP, 4, 1, 2.2, 'well'); if (g.wade < 1) this.splash(at, .8);
    if (z > -.6 && z < SLAM.reach && Math.abs(x) < 2.8 && Math.abs(f.y - W) < 1.2 && !g.over) { g.hurt(BOSS.slam, this.at); g.player.knock.copy(F).multiplyScalar(7); }
  }
  private dry = 0; private given = 0;
  /** Nobody gets stuck here without a round: when there is nothing left that she can fire, on her or on the ledges, a box from the house above falls down the shaft. */
  private alms(dt: number) {
    const g = this.g, s = g.state, armed = s.has('huntsman'), ammo: ItemId[] = armed ? ['lead', 'steel', 'buckshot', 'phosphor'] : ['lead', 'steel']; if (g.over || this.phase > 3 || ammo.some((i) => s.has(i)) || s.mags.lead + s.mags.steel > 0 || armed && s.barrels.some((b) => b && !b.fired) || [...g.supplies.lying.values()].some((l) => l.lit.room === 'well' && ammo.includes(l.item))) { this.dry = 0; return; }
    if ((this.dry += dt) < BOSS.alms) return; this.dry = 0; const her = this.her, far = (d: number) => Math.abs(wrap(d - her)), safe = (d: number) => !this.ashore || Math.abs(wrap(d - this.a)) > .9, spots = PICKUPS.filter((p) => p.room === 'well' && ammo.includes(p.item)).map((p) => ({ p, d: Math.atan2(CX - p.at[0], CZ - p.at[2]) })).filter((q) => far(q.d) > .3).sort((x, y) => +safe(y.d) - +safe(x.d) || far(x.d) - far(y.d)), at = spots[0].p, shells = ++this.given % 2 === 0 && armed;
    g.supplies.put('well_alms' + this.given, shells ? 'buckshot' : 'lead', shells ? 4 : 8, 'well', [at.at[0], g.p.house.index.pickups[at.id] ?? at.at[1], at.at[2]], this.given, undefined, 1.3);
  }
  /** GDD: the sea comes in, the lights fail. */
  private flood() { const g = this.g; this.phase = 3; this.sea = 0; this.dark = true; g.ending.prepare(); g.state.marks['sluice'] = 1; g.onSound('sea', new THREE.Vector3(CX, W, CZ), 1); g.onSound('lights_out', null, 1); this.orrin.turn('water', 9); this.orrin.remark('sea'); }

  update(dt: number) {
    const g = this.g, p = g.player; if (!this.mass) { if (g.state.is('lift_down')) void this.load(); return; } const seen = g.p.house.rooms.get('well')!.visible; if (!seen && this.phase !== 0) return; if (!seen) return;
    this.clock += dt; this.t += dt; this.stagT += dt; if (!this.phase && g.room === 'well' && Math.hypot(p.feet.x - CX, p.feet.z - CZ) < 10.35 && !g.over && !g.state.is('boss_dead')) this.begin(); if (this.wounds.length) this.resolve(); if (this.fire > 0) this.burn(dt); this.limp = this.limp.map((l) => Math.max(0, l - dt)); if (this.phase) { this.think(dt); this.alms(dt); } if (this.on || this.phase === 4) { this.mass.at('orrin_head', this.orrin.mouth); this.orrin.update(dt); }
    if (this.phase === 3 && this.act !== 'under' && this.act !== 'slide' && (this.out += dt) > BOSS.stay && this.act === 'crawl') this.do('slide'); if (g.interact.grip?.id !== 'sluice') this.unwind(dt); else g.p.house.set('sluice')?.pose('Turn' + (this.turns + 1), this.turn);
    // it fills the walkway: over stumps, and nobody walks through it
    const on = this.act === 'crawl' || this.act === 'slam' || this.act === 'smash' || this.act === 'stun'; if (on) { let y = 0; for (const q of this.pillars.all) if (!q.col) y = Math.max(y, .95 * smooth(1.35 - Math.abs(wrap(q.a - this.a)) * RING / 2.1)); ring(this.a, RING, y, this.at); }
    this.solid.move(this.ashore ? _a.copy(this.at).setY(W) : _a.set(CX, W - 60, CZ), !this.ashore); if (this.ashore) { _a.subVectors(p.feet, this.at).setY(0); const d = _a.length(); if (d < 1.95) p.knock.lerp(_a.divideScalar(d || 1).multiplyScalar(4.4), .5); for (const c of g.foes.list) { if (c.dead || c.room !== 'well') continue; _a.subVectors(c.at, this.at).setY(0); const l = _a.length(); if (l < 2.3) c.slip.copy(_a.divideScalar(l || 1).multiplyScalar(3.4)); } }
    this.water(dt); this.jets = this.jets.filter((j) => (j.t -= dt) > 0); for (const j of this.jets) for (let n = Math.floor(dt * 42 + Math.random()); n > 0; n--) g.effects.puff('steam', j.at, j.dir, 1, .22, 2.4, 'well'); this.pose(dt); this.hang(dt);
  }
  /** GDD: knee-deep. The deep one's water is the sea's water. */
  private water(dt: number) {
    const g = this.g, w = g.deep; if (this.phase >= 3) { const goes = this.phase === 4 && this.t > 2.6; this.sea = goes ? this.sea - dt / 7 : Math.min(1, this.sea + dt / BOSS.sea); w.level = goes ? Math.max(-2.5, lerp(-WATER, .45, this.sea)) : lerp(-WATER, .45, smooth(this.sea)); } this.wet *= Math.exp(-dt * .5); w.water.stir.value = .25 + this.wet * .8 + (this.phase >= 3 ? .5 : 0); const s = w.water.swell.value as THREE.Vector4; if (!w.passing) s.set(this.at.x, this.at.z, 3.2, this.wet > .02 ? Math.min(3, this.wet * 2) : 0);
    const deep = clamp((w.level - .02) / .43); g.wade = g.room === 'well' ? 1 - .27 * deep : 1; if (deep > .1 && g.player.noise > 0) { g.effects.puff('splash', _a.copy(g.player.feet).setY(W + w.level + .02), UP, 4, .9, 1, 'well'); g.onSound('wade', g.player.feet, .3 + .4 * deep); }
  }
  /** The iron frame on its chains, with the body in it or without. */
  private hang(dt: number) {
    if (this.phase <= 1) { if (this.act !== 'drop') this.frame.copy(this.at); } else { _a.set(CX, W + .55 + (this.phase >= 3 ? .3 : 0), CZ).sub(this.frame); this.frameV.addScaledVector(_a, 5.5 * dt).multiplyScalar(Math.exp(-.35 * dt)); this.frame.addScaledVector(this.frameV, dt); }
    const y = this.yoke!; y.near(true); _a.set(this.frame.x - CX, 0, this.frame.z - CZ); const l = _a.length(); _q.setFromAxisAngle(l > .01 ? _b.set(-_a.z, 0, _a.x).divideScalar(-l) : UP, l * -.03); y.pose.clear(); y.pose.at('Idle', this.clock % 6, /yoke/); y.place(this.frame, _q, false); this.chains.all.forEach((c, i) => { c.to.set(STUBS[i][0] * .62, 4.83, -.1 + STUBS[i][1] * .66).applyQuaternion(_q).add(this.frame); }); this.chains.update(dt);
  }
  private pose(dt: number) {
    const m = this.mass!, P = m.pose, phase1 = this.phase <= 1; m.root.userData.hidden = !!this.sunk; if (this.sunk) return; const sweeping = this.act === 'sweep'; this.sweepW += ((sweeping && this.t < SWEEP.end - .35 ? 1 : 0) - this.sweepW) * ease(sweeping ? 9 : 5, dt); if (sweeping && this.t > SWEEP.go) this.sweepW = Math.max(this.sweepW, this.t < SWEEP.end - .35 ? .95 : 0);
    const ringing = !phase1 && this.phase < 4; this.walk += ((this.act === 'crawl' ? clamp(this.speed / 1.2) : this.act === 'climb' || this.act === 'slide' ? 1 : 0) - this.walk) * ease(6, dt); this.crawlT += this.act === 'crawl' ? this.speed * .75 * dt : 0; this.droop += ((phase1 ? 1 : 0) - this.droop) * ease(3, dt); this.tuck += ((ringing ? 1 : 0) - this.tuck) * ease(3, dt); const s = this.act === 'slam' ? (this.t < SLAM.land - .14 ? smooth(this.t / .95) : Math.max(-.12, 1 - (this.t - SLAM.land + .14) / .14 * 1.12) * smooth((SLAM.end - this.t) / .9)) : this.act === 'smash' ? pulse(this.t, 0, .74, .3) : this.act === 'drag' ? pulse(this.t, .4, 6, 1.2) * (.8 + .2 * Math.sin(this.t * 5)) : 0; this.raise = s;
    P.clear(); P.at('Idle', this.clock % 6); P.mix('Crawl', ((this.crawlT % 2) + 2) % 2, this.walk); P.mix('Sweep', this.sweepT, this.sweepW); P.mix('Stagger', this.stagT, pulse(this.stagT, 0, 1.6, .16) * (sweeping ? .4 : .85));
    for (let n = 1; n <= 6; n++) { const [x, z] = ARMS[n - 1], front = n === 1 || n === 4, mid = n === 2 || n === 5, still = sweeping && n <= 3 ? 1 - this.sweepW : 1, down = (this.droop * .38 + .5 * smooth(this.limp[n - 1] / .5)) * still + .04 * Math.sin(this.clock * 1.3 + n), up = (front ? 1.05 : mid ? .35 : 0) * this.raise, k = down - up; m.bend(`arm${n}_1`, z * k, 0, -x * k); m.bend(`arm${n}_2`, z * k * .35, 0, -x * k * .35); const side = n <= 3 ? -1 : 1; if (this.tuck > .01 && (mid || front)) m.bend(`arm${n}_1`, 0, side * (mid ? .74 : .3) * this.tuck, 0); }
    if (Math.abs(this.raise) > .01) m.bend('hump', -.16 * this.raise, 0, 0); for (const [b, j] of this.jerks) { j.t += dt; if (j.t > .9) { this.jerks.delete(b); continue; } const a = j.k * Math.exp(-5 * j.t) * Math.cos(19 * j.t); m.bend(b, j.z * a, 0, -j.x * a); }
    const f = this.g.player.feet, off = clamp(wrap(Math.atan2(f.x - this.at.x, f.z - this.at.z) - this.yaw), -.85, .85); this.look += (off - this.look) * ease(2.2, dt); m.bend('orrin_head', 0, this.look, 0); m.bend('orrin', 0, this.look * .35, 0);
    m.near(this.at.distanceTo(this.g.p.camera.position) < 11); _q.setFromAxisAngle(UP, this.yaw).multiply(_r.setFromAxisAngle(X, this.tip - .1 * this.raise)); m.place(this.at, _q, false);
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), DOWN = new THREE.Vector3(0, -1, 0);
