// Groom: a stable hand hanging from the chest of a carriage horse. Hears, remembers the last noise and charges at it. The
// brass spine is only soft after a charge that missed, and every doorway costs it three seconds.
import * as THREE from 'three/webgpu';
import { ENEMY, NOISE } from '../data/balance.ts';
import type { Spawn } from '../data/house.ts';
import type { ActorModel } from '../engine/actor.ts';
import { Creature, ease, pulse, rand, smooth, UP, wrap, type Blow, type Hum } from './creature.ts';
import type { Foes } from './foes.ts';

const E = ENEMY.groom, FEET = { hoof_l: .02, hoof_r: .02, hhand_l: .03, hhand_r: .03, hfing_l: .02, hfing_r: .02, mhand_l: .03, mhand_r: .03, hcannon_l: .05, hcannon_r: .05, shin_l: .1, shin_r: .1, spine_02: .33, spine_01: .33, pelvis: .33, mhead: .1, hhead: .14 };
const WALK = .95, RUN = 3.4, REAR = 1.15, LASTS: Record<string, number> = { rear: REAR, stamp: 1.95, spent: 2.8, scream: 1.5, shy: 1, collapse: 2, stagger: 1.1, stumble: 2.2, burst: 2.9, crash: .5 };

export class Groom extends Creature {
  private phase = 0; private walk = 0; private run = 0; private dash = new THREE.Vector3(); private gone = 0; private rushing = false; private hit = false; private cool = 2.5; private canister = 3; private cracked = false; private arms = { L: 0, R: 0 }; private screams: number[] = []; private low = 0; private door: string | null = null; private squeeze = 0; private spot: THREE.Vector3 | null = null; private pause = 0; private open = 0; private turned = 0; private bend = 0; private charge = 0; private gaze = 0;
  constructor(foes: Foes, spawn: Spawn, model: ActorModel) { super(foes, spawn, model, FEET, E.health); this.size = 'large'; this.radius = .5; this.tall = .5; }
  get exposed() { return this.open > 0; }
  private get full() { return this.cracked ? E.hurtCharge : E.charge; }
  hear(at: THREE.Vector3, strength: number) { if (this.spawn.habit === 'fold' && this.mood === 'habit') return; this.last.copy(at); this.fresh = 0; if (this.mood !== 'hunting') { this.feel('hunting'); if (strength > .2) this.say('neigh', .8); } }
  shoved(dir: THREE.Vector3) { this.jolt(dir, .6, 1); this.notice(); }
  /** Two blows against the doors of the stall, and then they give way. */
  wake() { if (this.mood !== 'habit') return; this.notice(); this.feel('hunting'); this.do('burst'); }

  protected override get way0() { return { hits: [.45, 1.1], open: 1.15, speed: 3 }; }
  think(dt: number) {
    this.open = Math.max(0, this.open - dt); this.cool -= dt; if (this.act) { this.acting(dt); return; } if (this.away < 1.1) this.notice();
    switch (this.mood) {
      case 'habit': return this.rest0(dt); case 'suspicious': return this.feel('hunting');
      case 'hunting': return this.hunt(dt);
      case 'searching': if (this.since > 40) return this.feel('returning'); if ((this.pause -= dt) > 0) return this.rest0(dt); this.spot ??= this.about(this.last, 4); if (!this.spot || this.walkTo(this.spot, 1.2, dt) < .6 /* or no way there */) { this.spot = null; this.pause = rand(1, 2.4); if (Math.random() < .6) this.say('snort', .6); } return;
      case 'returning': if (Math.abs(this.walkTo(_h.set(-5.4, this.spawn.at[1], -11.6), 1.4, dt)) < .8 || this.since > 60) { this.feel('searching'); this.last.copy(this.at); } return;
    }
  }
  /** Walking, but folded up and slow through every doorway. */
  private walkTo(to: THREE.Vector3, speed: number, dt: number) { const d = this.foes.gap(this.at, this.forward, 1.35); if (d && d !== this.door) { this.door = d; this.squeeze = E.door; this.say('bones', 1); } if (!d && this.squeeze <= 0) this.door = null; if (this.squeeze > 0) { this.squeeze -= dt; speed = .85; } return this.go(to, speed, dt, 2.1); }
  private hunt(dt: number) {
    const d = this.at.distanceTo(this.last), ahead = this.off(this.last), left = this.walkTo(this.last, E.speed, dt); if (this.squeeze > 0) return; if (this.fresh > 3 && (left < 1.2 && left >= 0 || left < 0 && this.fresh > 6)) return this.feel('searching'); if (this.g.over) return;
    if (d < 2.4 && ahead < .7 && this.fresh < 2.5) { this.hit = false; this.do('stamp'); this.say('rear', .9); return; }
    if (this.cool <= 0 && d > 3 && d < 12 && ahead < .3 && Math.abs(this.last.y - this.at.y) < .3 && this.straight()) { this.do('rear'); this.say('charge', 1); }
  }
  /** Is the floor open all the way to where it heard her? */
  private straight() { const n = Math.ceil(this.at.distanceTo(this.last) / .5); for (let i = 1; i < n; i++) { _a.lerpVectors(this.at, this.last, i / n); const f = this.g.p.nav.floor(_a, 'large', .35); if (!f || Math.hypot(f.x - _a.x, f.z - _a.z) > .3) return false; } return !this.foes.shut(this.at, this.last) && !this.foes.gap(this.at, _b.copy(this.last).sub(this.at).normalize(), this.at.distanceTo(this.last)); }
  private acting(dt: number) {
    const t = this.t, p = this.g.player; if (!this.rushing) this.speed = 0;
    if (this.act === 'burst') { for (const [i, at] of [.15, 1.05].entries()) if (t >= at && t - dt < at) { this.foes.stall.bang(); this.g.onSound('stall', this.at.clone(), .8 + i * .2); this.g.p.witness.shake(.12); } if (t >= 1.95 && t - dt < 1.95) { this.foes.stall.burst(); this.g.onSound('stall_open', this.at.clone(), 1); this.say('neigh', 1); this.g.p.witness.shake(.35); this.stand(); } if (t > 2) { const f = this.forward; this.speed = 2.4; this.step(f.x * 2.4 * dt, f.z * 2.4 * dt); } }
    else if (this.act === 'rear') { if (t < REAR - .25) this.face(this.last, 1.6, dt); }
    else if (this.act === 'charge') {
      this.speed += (this.full - this.speed) * ease(5, dt); const x = this.at.x, z = this.at.z, m = this.speed * dt; this.step(this.dash.x * m, this.dash.z * m); const went = Math.hypot(this.at.x - x, this.at.z - z); this.gone -= m; if (Math.floor(this.gone / .9) !== Math.floor((this.gone + m) / .9)) { this.g.p.witness.shake(Math.max(0, .2 - this.away * .02)); }
      const f = p.feet, dx = f.x - this.at.x, dz = f.z - this.at.z, fwd = dx * this.dash.x + dz * this.dash.z, side = Math.abs(dx * this.dash.z - dz * this.dash.x); if (!this.hit && !this.foes.safe && fwd > -.3 && fwd < 1.55 && side < .72 && Math.abs(f.y - this.at.y) < 1) { this.hit = true; this.g.hurt(E.hit, this.at); p.knock.set(this.dash.x * 5 + this.dash.z * 3, 0, this.dash.z * 5 - this.dash.x * 3); this.gone = Math.min(this.gone, 1.2); }
      if (went < m * .35 && t > .2) { this.rushing = false; this.say('crash', 1); this.g.p.witness.shake(.3); this.jolt(this.dash, 8, 10); this.miss(); return; } if (this.gone <= 0) { this.rushing = false; this.slip.copy(this.dash).multiplyScalar(this.speed * (this.hit ? .3 : .55)); /* so much weight does not stop at once */ this.whip(2.5, 5, 5); if (this.hit) { this.do('crash'); this.cool = rand(2.5, 4); } else this.miss(); } return;
    } else if (this.act === 'stamp') { if (t < .9) this.face(this.last, 1.5, dt); if (t >= .43 && t - dt < .43) this.say('stamp', 1); if (t >= 1.12 && t - dt < 1.12) { this.whip(3.2, 8, 7); for (const n of ['hhand_l', 'hhand_r']) this.g.effects.puff('dust', this.body.at(n, _a).setY(this.at.y + .04), UP, 4, .7, 1.3, this.room); } if (!this.hit && t >= 1.12) { this.hit = true; this.g.p.witness.shake(.25); const f = this.forward, c = _a.copy(this.at).addScaledVector(f, 1.15); if (!this.foes.safe && Math.hypot(p.feet.x - c.x, p.feet.z - c.z) < 1.15 && Math.abs(p.feet.y - this.at.y) < 1) { this.g.hurt(E.stamp, this.at); p.knock.set(f.x * 4, 0, f.z * 4); } } }
    else if (this.act === 'shy') this.yaw = wrap(this.yaw + this.turned * dt * 1.5);
    if (t < (LASTS[this.act] ?? 1)) return; const was = this.act; this.act = ''; if (was === 'rear') { this.dash.copy(this.last).sub(this.at).setY(0); this.gone = Math.min(13, this.dash.length() + 2.6); this.dash.normalize(); this.yaw = Math.atan2(this.dash.x, this.dash.z); this.hit = false; this.rushing = true; this.speed = 2; this.do('charge'); } else if (was === 'stamp') this.cool = Math.max(this.cool, .8);
  }
  /** Ran past her: skids, and for a moment the spine lies open. */
  private miss() { this.open = LASTS.spent; this.cool = rand(3, 5); this.do('spent'); this.say('snort', 1); }

  // ---- being shot
  react(b: Blow) {
    if (this.spawn.habit === 'fold' && this.act === 'burst') return; this.feel('hunting'); const now = this.clock;
    if (b.region === 'canister' && !this.cracked) { this.canister -= b.ammo === 'steel' || b.ammo === 'phosphor' ? 3 : 1; this.g.effects.puff('steam', this.body.at('spine_01', _a), UP, 3, .5, 1, this.room); if (this.canister <= 0) { this.cracked = true; this.stop(); this.g.effects.puff('steam', this.body.at('spine_01', _a), UP, 26, 1, 2.6, this.room); this.g.effects.puff('spark', _a, UP, 14, 1, 1.4, this.room); this.say('burst', 1); this.g.noise(this.at.clone(), NOISE.steam); this.health -= 120; if (this.health <= 0) { this.kill(b); return; } this.do('stagger'); } return; }
    if (b.region === 'spine' && this.open > 0) { this.stop(); this.g.effects.puff('steam', this.body.at('spine_01', _a), UP, 12, .8, 1.8, this.room); this.do('collapse'); this.open = Math.max(this.open, 1.6); this.say('spine_steam', 1); return; }
    if (b.region === 'hands' && this.rushing) { this.stop(); this.slip.copy(this.dash).multiplyScalar(7); this.open = LASTS.stumble; this.do('stumble'); this.say('stumble', 1); this.cool = rand(3, 5); return; } if (b.blast) { this.jolt(b.dir, 4, 5); if (!this.rushing || b.n > 5) { this.stop(); this.do('stagger'); this.say('stumble', 1); } return; }
    if (b.region === 'man' || b.region === 'horse') { this.jolt(b.dir, 1.5, 7); this.screams = this.screams.filter((s) => now - s < 5); if (this.rushing || this.screams.length >= 2 || this.act === 'collapse') return; this.screams.push(now); this.open = 0; if (b.region === 'man') { this.do('scream'); this.say('man_scream', 1); } else { this.turned = this.local(b.dir)[0] > 0 ? 1 : -1; this.do('shy'); this.say('neigh', .8); } return; }
    if (b.region === 'armL' || b.region === 'armR') { this.arms[b.region === 'armL' ? 'L' : 'R']++; this.say('snap', .7); } this.jolt(b.dir, 1.2, 1); // the hide ripples and it does not slow down
  }
  private stop() { this.rushing = false; this.act = ''; this.speed = 0; }
  die(b: Blow | null) { this.stop(); this.do('fall'); if (b) this.jolt(b.dir, 5, 8); this.say('groom_dies', 1); }
  fall(dt: number) { if (this.t >= 1.35 && this.t - dt < 1.35) { this.g.p.witness.shake(.3); this.thud(9); this.whip(-2.4, -8, -6); this.neck[3] += rand(-4, 4); } if (this.t > 3.2) this.finish(); }
  rest() { this.dead = this.still = true; this.t = 9; this.body.near(false); this.body.pose.clear(); this.pose(0); this.settle(); }

  /** Two chests, or the hands and hooves of a charge. */
  get hum(): Hum[] { return [this.rushing ? ['groom/charge_loop', 1, Math.max(.7, Math.min(1.15, this.speed / E.charge))] : ['groom/breath_loop', 1, this.mood === 'hunting' ? 1.12 : 1]]; }
  // ---- how it moves
  protected override leans = [.03, .008];
  protected override fades(to: string, from: string) { return to === 'charge' ? .26 : /^(stagger|stumble|collapse|scream|shy|crash)/.test(to) ? .22 : from === 'stamp' ? .3 : .26; }
  /** The horse bows into its turns and nods with every step; the man under it hangs on by his arms and comes after. */
  private live(dt: number, dead = 0) {
    const B = this.body, T = this.clock, f = this.loose.f.x, s = this.loose.s.x, alive = 1 - dead; this.bend += (Math.max(-2, Math.min(2, this.turning)) * alive - this.bend) * ease(7, dt); this.charge += ((this.rushing ? 1 : 0) - this.charge) * ease(5, dt); const y = this.bend * .1, go = this.walk * (1 - this.run) * alive, w = this.phase / WALK * 6.283, r = this.phase / RUN * 6.283, c = this.charge;
    B.bend('spine_02', 0, y * .8, 0); B.bend('hneck_01', .055 * Math.sin(w * 2) * go + (.2 + .13 * Math.sin(r)) * c + f * .35, y, 0); B.bend('hneck_02', -.06 * Math.sin(r - .7) * c, y * .6, -s * .3); B.bend('hhead', -.05 * Math.sin(w * 2 - .6) * go - (.12 + .1 * Math.sin(r - .9)) * c, y * .5, 0); B.bend('hjaw', (.07 + .06 * Math.sin(T * 7)) * (c + (this.act === 'spent' ? 1 : 0)), 0, 0);
    B.bend('mspine_02', f * .45, 0, -s * .5 + .03 * Math.sin(w) * go); B.bend('mneck', f * .5 + .05 * Math.sin(w * 2 - 1) * go, 0, -s * .5); for (const e of ['_l', '_r'] as const) { const L = e === '_l' ? 'L' : 'R'; B.bend('mupperarm' + e, -f * .9 + .06 * Math.sin(w + (L === 'L' ? 0 : 3.1)) * go, 0, s * .9); B.bend('mlowerarm' + e, -Math.abs(f) * .5, 0, s * .4); }
    for (const [i, n] of (['tail_01', 'tail_02'] as const).entries()) B.bend(n, (.55 - i * .15) * c + f * .4, -s * .6 + Math.sin(T * 1.7 - i) * .12 * alive, 0);
  }
  pose(dt: number) {
    const q = this.body.pose, B = this.body, T = this.clock, t = this.t, a = this.act; this.nose = 0; if (this.dead) { q.at('Idle', 0); q.mix('Death', Math.min(2.33, t), smooth(t / .3)); this.live(dt, 1); this.shaken('spine_02', 'mneck'); return; }
    this.phase += this.speed * dt; this.run += ((this.rushing ? 1 : 0) - this.run) * ease(9, dt); this.walk += ((this.speed > .08 ? 1 : 0) - this.walk) * ease(6, dt); q.at('Idle', T % q.length('Idle')); if (this.walk > .01) q.mix('Walk', this.phase / WALK * .72 % q.length('Walk'), this.walk * (1 - this.run)); if (this.run > .01) q.mix('Charge', this.phase / RUN % q.length('Charge'), this.run); if (!this.rushing && this.speed > .1 && Math.floor(this.phase / .4) !== Math.floor((this.phase - this.speed * dt) / .4)) this.g.onSound(Math.floor(this.phase / .4) & 1 ? 'slap' : 'hoof', this.at.clone(), .8);
    this.low += ((this.squeeze > 0 ? 1 : 0) - this.low) * ease(4, dt); if (this.low > .01 || this.mood === 'habit') { const k = this.mood === 'habit' && !a ? 1 : this.low; this.crouch(.55 * k, .5 * k); B.bend('hneck_01', .75 * k, 0, 0); B.bend('hhead', -.3 * k, 0, 0); B.bend('mspine_02', .2 * k, 0, 0); }
    if (a === 'rear') { /* back onto its haunches, up, and there it hangs for a moment and rakes the air */ const k = smooth(t / .3), up = smooth((t - .2) / .7), hang = pulse(t, .6, REAR, .2); q.mix('Attack', .46 * smooth((t - .06) / (REAR - .22)), k); this.nose = -.07 * up; for (const [e, o] of [['_l', 0], ['_r', 1.9]] as const) { B.bend('hupper' + e, Math.sin(t * 12 + o) * .16 * hang, 0, 0); B.bend('hfore' + e, Math.cos(t * 12 + o) * .22 * hang, 0, 0); } B.bend('hhead', -.12 * up + Math.sin(t * 17) * .05 * hang, Math.sin(t * 9) * .1 * hang, 0); } else if (a === 'stamp') { const c = t < 1 ? .46 * smooth(t / 1) : t < 1.14 ? .46 + (t - 1) / .14 * .31 : .77 + (t - 1.14) * .9; q.mix('Attack', c, pulse(t, 0, 1.95, .25)); } else if (a === 'scream') { q.mix('Attack', .36 + Math.sin(t * 9) * .05, pulse(t, 0, 1.5, .25)); B.bend('mneck', -.5 * pulse(t, 0, 1.5, .2), Math.sin(t * 21) * .15, 0); }
    else if (a === 'spent') { const k = pulse(t, 0, LASTS.spent, .4), skid = 1 - smooth(t / .7); this.crouch(.28 * k + .25 * skid, .1 * k + .6 * skid); this.nose = -.07 * skid; B.bend('hneck_01', .5 * k, Math.sin(t * 5) * .15 * k, 0); B.bend('spine_02', Math.sin(t * 6.5) * .05 * k, 0, 0); } else if (a === 'collapse') { const k = pulse(t, 0, 2, .3); this.crouch(.05 * k, 1.05 * k); B.bend('hneck_01', -.5 * k, 0, 0); B.bend('mneck', -.4 * k, 0, 0); } else if (a === 'stagger') { const k = pulse(t, 0, 1.1, .2); this.crouch(.3 * k, .35 * k); B.bend('hneck_01', 0, .5 * k, 0); B.bend('spine_01', 0, .12 * k, .1 * k); } else if (a === 'stumble') { const k = pulse(t, 0, LASTS.stumble, .35); this.crouch(1.05 * k, .1 * k); B.bend('hneck_01', -.45 * k, 0, 0); } else if (a === 'shy') { const k = pulse(t, 0, 1, .2); B.bend('hneck_01', -.3 * k, this.turned * .8 * k, 0); B.bend('hhead', 0, this.turned * .5 * k, 0); } else if (a === 'burst') { const k = pulse(t, .1, .4, .1) + pulse(t, 1, 1.3, .1); B.bend('hneck_01', .4 * k, 0, 0); q.mix('Attack', .4, .3 * k); }
    for (const s of ['L', 'R'] as const) if (this.arms[s]) { const e = s === 'L' ? '_l' : '_r'; B.bend('mupperarm' + e, .5, 0, 0); B.bend('mlowerarm' + e, .4, 0, 0); } this.gaze += ((this.fresh < 6 && !a && this.mood === 'hunting' ? Math.max(-.9, Math.min(.9, wrap(Math.atan2(this.last.x - this.at.x, this.last.z - this.at.z) - this.yaw))) : 0) - this.gaze) * ease(5, dt); B.bend('hneck_01', 0, this.gaze * .35, 0); B.bend('mneck', 0, this.gaze * .5, 0); this.live(dt); this.shaken('spine_02', 'mneck');
  }
  /** Front and hind legs give way by this much. */
  private crouch(fore: number, hind: number) { const B = this.body; for (const e of ['_l', '_r']) { if (fore > .001) { B.bend('hupper' + e, -.9 * fore, 0, 0); B.bend('hfore' + e, 1.7 * fore, 0, 0); B.bend('hcannon' + e, -.8 * fore, 0, 0); } if (hind > .001) { B.bend('thigh' + e, -.8 * hind, 0, 0); B.bend('shin' + e, 1.5 * hind, 0, 0); B.bend('cannon' + e, -1.1 * hind, 0, 0); } } if (fore !== hind) B.bend('pelvis', (fore - hind) * .3, 0, 0); }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _h = new THREE.Vector3();
