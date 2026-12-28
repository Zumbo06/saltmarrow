// What the microphone on Ines's chest hears. Every sound comes from somewhere: through open doors from the direction of the
// door, through shut ones and through walls dull and quiet. And everything the house does without being asked sounds from here:
// tide and pipes, breath and heart, the voices of the salts, and music in two places only.
import * as THREE from 'three/webgpu';
import { BOSS } from '../data/balance.ts';
import { LEAKS, LIFT, ROOM, ROOMS, SPOTS, type Door, type RoomId } from '../data/house.ts';
import { BEDS, CUES, ECHO, floorOf, SKY, SPEECH, type Cue, type Sound } from '../data/sounds.ts';
import { RAIN, type Audio, type Place } from '../engine/audio.ts';
import { LADY } from './footman.ts';
import type { Game } from './game.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), CLOCK = V(13.6, 1.7, 5.7), BOILER = V(-14, -2, -9.5), HORN = V(4.65, 2, 1.6), THEATRE = V(-3, -2.4, -9.6), SHOTS = new Set<Sound>(['shot', 'shot_steel', 'shot_high', 'shot_last', 'blast', 'blast_phosphor']), clamp = (x: number) => Math.max(0, Math.min(1, x));
const LAMPS = ROOMS.flatMap((r) => r.lamps.filter((l) => l.kind !== 'fire' && l.kind !== 'table' && l.kind !== 'xray').map((l) => ({ room: r.id, at: V(...l.at) })));
export class Ear {
  private g: Game; private a: Audio; private ways = new Map<string, Door[] | null>(); private timers = new Map<string, number>(); private keys = new Set<string>(); private ran = 0; private winded = 0; private rang = 0; private warm = false; private calm = 0; private aimed = 0;
  constructor(g: Game, a: Audio) { this.g = g; this.a = a; a.hear = (at, far, out) => this.reach(at, far, out); g.onSound = (s, at, level, from) => this.on(s, at, level, from); g.lasts = (s) => a.ctx ? a.seconds(s) : 0; }
  /** A new recording: nothing of the old one is heard any more. */
  reset() { this.a.clear(); this.timers.clear(); this.keys.clear(); this.ran = this.winded = this.calm = 0; this.warm = this.g.state.is('boiler_lit'); }

  // ---- the way of a sound through the house
  private way(from: RoomId, to: RoomId) { const k = from + '>' + to; let w = this.ways.get(k); if (w === undefined) { w = this.g.doors.route(from, to, () => true); this.ways.set(k, w); } return w; }
  private reach(at: THREE.Vector3, far: number, out: Place) {
    const g = this.g, ear = g.player.eye, room = g.p.house.roomAt(at, g.room); let d = ear.distanceTo(at), gain = 1, cut = 15000; _p.copy(at);
    if (room !== g.room) {
      const way = this.way(g.room, room); let shut = 0, open = 1, along = 0; _q.copy(ear); if (way) { for (const w of way) { const s = w.kind === 'open' ? 0 : 1 - clamp(this.g.doors.get(w.id).amount / .5); shut += s; open *= 1 - s; _r.set(w.at[0], w.at[1] + 1.3, w.at[2]); along += _q.distanceTo(_r); _q.copy(_r); } along += _q.distanceTo(at); }
      // around the corners and through the doors, or straight through the masonry: whichever is louder
      const n = way?.length ?? 9, through = way ? Math.pow(.5, shut) * Math.pow(.82, n - 1) * fall(along, far) : 0, wall = .2 * fall(d * 1.15, far);
      if (through > wall) { gain = Math.pow(.5, shut) * Math.pow(.82, n - 1); d = along; cut = Math.max(260, 9000 * Math.pow(.7, n - 1) * Math.pow(.11, shut)); if (open > .05) { const f = way![0]; _p.lerp(_r.set(f.at[0], f.at[1] + 1.3, f.at[2]), open); } } else { gain = .2; d *= 1.15; cut = 420; }
    }
    _p.sub(ear); const flat = Math.hypot(_p.x, _p.z) || 1, yaw = g.player.yaw, side = (_p.x * Math.cos(yaw) - _p.z * Math.sin(yaw)) / flat, ahead = (-_p.x * Math.sin(yaw) - _p.z * Math.cos(yaw)) / flat; out.pan = side * .8 * clamp(flat / 1.2); if (ahead < 0) { cut *= 1 + ahead * .45; gain *= 1 + ahead * .12; } out.gain = gain * fall(d, far); out.cut = cut;
  }

  // ---- what happens
  private on(s: Sound, at: THREE.Vector3 | null, level: number, from = 0) {
    const k = .4 + .6 * level, a = this.a; if (SHOTS.has(s)) { const big = s.startsWith('blast'); for (const c of CUES[s as 'shot']) this.cue(c, null, big ? 3 : 2.6); a.deafen(big ? .55 : .4); if (this.g.time - this.rang > 1.1) { this.rang = this.g.time; a.play('weapons/ear_ring', { bus: 'self', v: big ? 1.3 : .8, wait: .05 }); } return; }
    if (s in CUES) { for (const c of this.chosen(s as keyof typeof CUES, at)) this.cue(c, at, s === 'step' ? 1.35 : k); if (s === 'cut') a.deafen(.5, 0); return; }
    if (s === 'orrin_stop') a.stop('mouth', .05); const o = SPEECH.find(([r]) => r.test(s))?.[1]; if (!o) return; a.play(s, { at: o.self ? null : at, v: o.v, far: o.far, wait: from ? 0 : o.wait, from: from ? from * a.seconds(s) : 0, bus: o.self ? 'self' : 'loud', group: o.mouth ? 'mouth' : undefined });
  }
  private cue(c: Cue, at: THREE.Vector3 | null, k: number) { this.a.play(c.s, { ...c, at, v: (c.v ?? 1) * k, bus: c.self ? 'self' : c.clear || k > 1.5 ? 'loud' : 'world' }); }
  /** Some things sound of what lies under them, or of how far away the sky is. */
  private chosen(s: keyof typeof CUES, at: THREE.Vector3 | null): readonly Cue[] {
    const g = this.g, p = g.player; if (s === 'step') return this.step(); if (s === 'case_brass' || s === 'case_shell') { const f = this.floor(at ? g.p.house.roomAt(at, g.room) : g.room), n = s === 'case_shell' ? f === 'stone' || f === 'marble' || f === 'grate' ? 'weapons/shell_drop_stone' : 'weapons/shell_drop_wood' : 'weapons/casing_' + (f === 'marble' ? 'stone' : f); return [{ s: n }]; }
    if (s === 'thunder') { const [v, cut] = SKY[g.room] ?? [.12, 300]; this.thunder(v, cut); return []; } if (s === 'land') return p.speed > .5 ? CUES.land : CUES.land.slice(0, 1); if (/^open_(heron)$/.test(s) && at) { const id = [...g.doors.all.values()].find((d) => d.handle.distanceToSquared(at) < .01)?.def.id; if (id && !this.keys.has(id)) { this.keys.add(id); return [...CUES.key, ...CUES.open_heron.map((c) => ({ ...c, wait: .35 }))]; } } return CUES[s];
  }
  private thunder(v: number, cut: number) { const x = this.a.play('thunder', { v: .7 * v, r: .9 + Math.random() * .15, bus: 'self' }); const c = this.a.ctx; if (!x || !c) return; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = .4; x.gain.disconnect(); x.gain.connect(f); this.a.join(f); }
  private floor(room: RoomId, surface = -1) { const f = floorOf(room); if (this.g.wade < .97 && room === 'well') return 'water'; if (surface === 2 || f === 'iron' || room === 'well') return 'grate'; if (f === 'water') return 'water'; if (surface === 3 || f === 'carpet' && surface !== 1) return 'carpet'; if (surface === 1 || f === 'wood') return 'wood'; return f === 'marble' || f === 'tile' || room === 'kitchen' ? 'marble' : 'stone'; }
  private step(): Cue[] {
    const g = this.g, p = g.player, gait = p.sprinting ? 'run' : p.crouched ? 'crouch' : 'walk', out: Cue[] = [{ s: `ines/step_${this.floor(g.room, p.surface)}_${gait}` }]; if (p.crouched && Math.random() < .35) out.push({ s: 'ines/cloth_mic_rub', v: .7, self: true }); else if (Math.random() < .3) out.push({ s: 'ines/cloth_move', self: true });
    if (p.sprinting && Math.random() < .6 && (g.state.has('heron_key') || g.state.has('eel_key'))) out.push({ s: 'items/keys_jingle' }); return out;
  }

  // ---- what never stops
  /** Every so many seconds, and never at the start. */
  private every(key: string, lo: number, hi: number, dt: number, ok: boolean, fn: () => void) { if (!ok) return; const t = (this.timers.get(key) ?? lo + Math.random() * (hi - lo)) - dt; if (t > 0) { this.timers.set(key, t); return; } this.timers.set(key, lo + Math.random() * (hi - lo)); fn(); }
  private round(r0: number, r1: number, up: number) { const w = Math.random() * 6.283, r = r0 + Math.random() * (r1 - r0), e = this.g.player.eye; return V(e.x + Math.sin(w) * r, e.y + up, e.z + Math.cos(w) * r); }
  update(dt: number) {
    const g = this.g, a = this.a; if (!a.ctx) return; const over = g.over && !g.ending.on, lit = g.state.is('boiler_lit'); a.room(ECHO[g.room]); this.herself(dt, over); this.rooms(dt, lit); this.machines(); this.others(dt); this.music();
    if (lit && !this.warm) { this.warm = true; [6, 8.2, 9.1, 12].forEach((t, i) => { a.play('footman/chair_rise', { at: V(-9 + i * 2, .6, 3), far: 50, wait: t }); }); } a.dull(over ? 900 : g.player.tonic > 0 ? 750 + 14000 * clamp(1 - g.player.tonic / 3) : 15000); if (this.calm > 0) this.calm -= dt; a.frame();
  }
  private herself(dt: number, over: boolean) {
    const g = this.g, p = g.player, a = this.a, self = { bus: 'self' as const }, low = p.health <= 20, hurt = p.health <= 45; a.hold('tape', 'camera/tape_noise', { ...self, v: 1.6 }); a.hold('gyro', low && !over ? 'camera/gyro_failing_loop' : 'camera/gyro_loop', self);
    for (let n = 1; n <= g.state.doses; n++) a.hold('voice' + n, `healing/salts_voice_${(n - 1) % 5 + 1}`, { ...self, v: n > 5 ? 1.2 : 1.6, r: n > 5 ? .84 : 1 }); if (over) return;
    if (p.sprinting) this.ran += dt; else { if (this.ran > 2.5 && !hurt) { this.winded = 5.6; a.play('ines/breath_recover', { ...self, v: 1.4, group: 'breath' }); } this.ran = 0; } if (p.sprinting && this.winded > 0) { this.winded = 0; a.stop('breath', .2); } this.winded = Math.max(0, this.winded - dt);
    if (!this.winded && !g.care.busy) a.hold('breath', p.sprinting ? 'ines/breath_sprint' : low && p.tonic <= 0 ? 'ines/breath_bad' : hurt && p.tonic <= 0 ? 'ines/breath_hurt' : 'ines/breath_calm', { ...self, v: 1.2 }); if (low) a.hold('heart', 'ines/heartbeat_dying_loop', self); else if (g.foes.list.some((c) => !c.dead && c.mood === 'hunting' && c.away < 6)) a.hold('heart', 'ines/heartbeat_dying_loop', { ...self, v: .28, r: .92 });
    this.aimed = p.sights > .8 ? this.aimed + dt : 0; if (this.aimed > .25 && this.aimed - dt <= .25 && this.calm <= 0 && !hurt) { this.calm = 9; a.play('ines/breath_steady_aim', { ...self, v: 1.2 }); } if (p.tonic > 0) a.hold('tonic', 'healing/tonic_muffle', { ...self, v: clamp(p.tonic / 3) }); if (g.foes.grip) a.hold('grip', 'ines/grabbed_struggle', self);
    const c = g.care; if (c.doing) a.hold('care', { bandage: 'healing/bandage', salts: 'healing/marrow_salts', tonic: 'healing/nerve_tonic' }[c.doing], { v: 1.3 }); if (c.sewing > 0) a.hold('sewing', 'healing/surgeons_case', { v: 1.3 }); if (g.guns.burning) a.hold('fire', 'impacts/phosphor_burn', { at: g.guns.burning, v: 1.5 });
  }
  private rooms(dt: number, lit: boolean) {
    const g = this.g, a = this.a, r = g.room, y = g.player.eye.y, ground = ROOM[r].plan === 'ground', upper = ROOM[r].plan === 'upper', under = y < -.5 && y > -8, high = g.household.phase === 3 || g.ending.on && r === 'well'; if (r === 'well' && high) a.hold('bed:0', 'ambience/well_high_water_loop'); else BEDS[r][lit ? 1 : 0].forEach(([n, v]) => a.hold('bed:' + n, n, { v })); if (g.lift.moving && g.lift.ride > 0) a.hold('ride', 'puzzles/lift_ride_loop', { at: g.lift.cabin, v: 1.6 });
    { const door = g.p.house.open.get('front') ?? 0, k = r === 'outside' ? 1 : r === 'conservatory' ? .55 : r === 'hall' ? .1 + door * .5 : upper ? .22 : ground && r !== 'lodge' ? .1 : 0; if (k) a.hold('rain', RAIN, { v: k * (g.ending.on ? .5 : 1) }); }
    a.hold('clock', 'ambience/clock_loop', { at: CLOCK, v: 1.4, far: 16 }); if (r !== 'boiler' && lit) a.hold('boiler', 'ambience/boiler_running_loop', { at: BOILER, far: 26, v: .8 }); if (lit) LEAKS.forEach((l, i) => a.hold('leak' + i, 'ambience/steam_leak_loop', { at: _l.set(...l.at), v: 1.3 }));
    const e = g.player.eye, near = LAMPS.filter((l) => l.room === r && g.p.house.rooms.get(r)!.data.gas > .5).map((l) => ({ l, d: l.at.distanceTo(e) })).filter((x) => x.d < 5).sort((p, q) => p.d - q.d); if (near.length) a.hold('gas', 'ambience/gas_lamp_loop', { at: near[0].l.at, v: 1.6 });
    this.every('creak', 18, 50, dt, ground || upper, () => a.play('ambience/house_creak', { at: this.round(2, 6, ground ? 2.6 : 1.8) })); this.every('pipe', 6, 20, dt, lit && r !== 'outside' && r !== 'well' && !upper, () => a.play('ambience/pipe_knock', { at: this.round(2, 8, 1.2) })); this.every('door', 70, 170, dt, ground || upper, () => a.play('ambience/distant_door', { at: this.round(12, 20, 0), v: 1.4 }));
    this.every('above', 90, 220, dt, ground && r !== 'lodge' && r !== 'conservatory', () => a.play('ambience/steps_upstairs', { at: this.round(2, 5, 3) })); this.every('empty lift', 70, 170, dt, !g.state.is('lift_down') && r !== 'outside' && r !== 'lodge', () => a.play('ambience/lift_shifts', { at: V(LIFT.at[0], LIFT.at[1] - 3, LIFT.at[2]), v: 1.5 })); this.every('strike', 170, 320, dt, r !== 'outside' && r !== 'well', () => a.play('ambience/clock_strike', { at: CLOCK, v: 1.4 }));
    this.every('drip', 1.5, 6, dt, under || r === 'well' || r === 'conservatory', () => a.play('ambience/water_drip', { at: this.round(1.5, 6, -1), v: 1.4 })); this.every('floor', 100, 240, dt, ground || under, () => a.play('ambience/water_under_floor', { v: .5 })); this.every('shaft', 140, 300, dt, under || r === 'lift' || r === 'well' && !g.household.on, () => a.play('ambience/thing_in_the_shaft', { v: r === 'well' || r === 'lift' ? 1 : .45 }));
    this.every('behind', 16, 34, dt, lit && !g.state.is('groom_out') && (under || r === 'kitchen'), () => a.play('groom/behind_wall', { at: THEATRE, v: 1.8, far: 45 }));
    const bed = g.p.house.set('sickbed'); if (bed.ready && r !== 'well' && r !== 'outside') { if (!bed.playing('Breathe') && !bed.playing('Cough')) bed.play('Breathe', { loop: true }); a.hold('sickbed', 'puzzles/sickbed_breathe_loop', { at: _l.copy(bed.root.position).setY(bed.root.position.y + .8) }); this.every('cough', 14, 34, dt, upper || r === 'hall', () => { bed.stop('Breathe'); bed.play('Cough'); a.play('puzzles/tobias_cough', { at: bed.root.position.clone().setY(bed.root.position.y + .9), v: 1.4 }); }); }
  }
  private machines() {
    const g = this.g, a = this.a, z = g.puzzles, grip = g.interact.grip?.id; if (grip === 'feed' && g.state.has('crank_handle') && z.blown <= 0) { a.hold('crank', 'puzzles/boiler_crank_loop', { at: _l.set(...SPOTS.feed.at), r: .8 }); a.hold('gauge', 'puzzles/boiler_water_loop', { at: _l.set(...SPOTS.feed.at) }); } if (z.petals === 'open') a.hold('flower', 'puzzles/flower_idle_loop', { at: _l.set(...SPOTS.flower.at), v: 1.4 }); if (g.state.is('cell_fitted')) a.hold('xray', 'puzzles/xray_hum_loop', { at: _l.set(...SPOTS.xray.at) }); if (z.playing && g.state.is('boiler_lit')) a.hold('crackle', 'puzzles/voice_crackle_loop', { at: HORN, v: 2, far: 24 });
    const door = grip?.startsWith('door:') ? g.doors.get(grip.slice(5)) : null; if (door?.def.kind === 'shutter' && door.amount > 0 && door.amount < 1) a.hold('winch', 'doors/raise_shutter', { at: door.handle, from: door.amount * 4 }); const h = g.household; if (grip === 'sluice' && h.phase === 3) a.hold('sluice', `puzzles/sluice_turn_${h.turns + 1}`, { at: _l.copy(g.interact.grip!.at), from: h.turn, v: 1.3 });
  }
  private others(dt: number) {
    const g = this.g, a = this.a; for (const c of g.foes.list) { if (c.dead || c.away > 34) continue; const at = c.body.at(c.body.centre, _c); for (const [n, v, r] of c.hum) a.hold(c.id + n, n, { at, v, r }); if (c.kind !== 'footman' || c.act) continue; const guest = c.id.startsWith('guest'), lady = LADY.test(c.id), quiet = c.mood === 'habit' || c.mood === 'returning'; if (!guest && !quiet) continue;
      this.every('says:' + c.id, quiet ? 9 : 6, quiet ? 22 : 13, dt, true, () => { for (const q of CUES[guest ? lady ? 'groan_lady' : 'groan' : 'cough']) this.cue(q, at.clone(), 1); }); }
    const h = g.household; if (h.on && h.act !== 'under') { a.hold('mass', 'household/body_loop', { at: h.at, far: 40, v: 1.3 }); if (h.act === 'crawl') a.hold('crawl', 'household/crawl_loop', { at: h.at, v: Math.min(1, .15 + h.pace / BOSS.crawl), r: Math.max(.6, Math.min(1.2, h.pace / BOSS.crawl)) }); }
  }
  /** GDD: glass harmonica and bowed metal, only in the Porter's Lodge and in the fight. */
  private music() { const g = this.g, h = g.household; if (g.room === 'lodge') this.a.hold('music', 'music_lodge', { bus: 'music', v: .13 }); else if (h.on && g.room === 'well' && !g.over) this.a.hold('music', 'music_boss', { bus: 'music', v: h.phase === 3 ? .2 : .15 }); }
}
/** GDD: half as loud at a seventh of the way, and nothing at all at the end of it. */
const fall = (d: number, far: number) => d >= far ? 0 : (1 - (d / far) ** 3) / (1 + (d * 7 / far) ** 1.4);
const _p = V(0, 0, 0), _q = V(0, 0, 0), _r = V(0, 0, 0), _l = V(0, 0, 0), _c = V(0, 0, 0); 
