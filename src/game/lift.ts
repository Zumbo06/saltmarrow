// The way down. The whole cabin sinks with Ines in it, and there is no way back up.
import * as THREE from 'three/webgpu';
import { LIFT, SPOTS } from '../data/house.ts';
import { NAME } from '../data/names.ts';
import { copy, loadActor } from '../engine/actor.ts';
import type { Lit } from '../engine/prop.ts';
import type { Game } from './game.ts';

const SECONDS = 26, IN = { x: 1.2, z: 1.0 };
export class Lift {
  g: Game; /** 0 in the hall, 1 at the well */ ride = 0; private state: 'top' | 'closing' | 'down' | 'bottom' = 'top'; private wait = 0;
  constructor(g: Game) { this.g = g; g.interact.add({ id: 'lift:lever', room: 'hall', at: new THREE.Vector3(...SPOTS.liftLever.at), slack: .5, can: () => this.state === 'top' && g.state.is('voices_done') && this.inside(), use: () => this.start() });
    // GDD: whoever skipped the shotgun finds Inspector Hale's own on the floor of the cabin
    g.interact.add({ id: 'lift:gun', room: ['hall', 'lift', 'well'], at: this.gunAt, mesh: () => this.gun ? [this.gun.root] : [], slack: .4, text: () => NAME.huntsman, can: () => !!this.gun && !this.gun.root.userData.hidden, use: () => { if (!g.state.give('huntsman')) return; this.gun!.root.userData.hidden = true; g.onSound('take_gun', g.player.eye, 1); void g.guns.load('huntsman'); } });
  }
  private gun: Lit | null = null; private gunAt = new THREE.Vector3(); private laying = false;
  private lay() {
    const g = this.g, want = g.state.is('voices_done') && !g.state.has('huntsman') && !g.state.is('boss_dead'); if (want && !this.laying) { this.laying = true; void loadActor('huntsman12', g.p.house.shared.reflections).then((m) => { const o = new THREE.Object3D(), c = copy(m); c.rotation.set(0, 0, Math.PI / 2); o.add(c); o.rotation.y = .5; this.gun = g.actors.add(o, 'hall', .3); }); }
    if (!this.gun) return; const o = this.gun.root; o.userData.hidden = !want; if (!want) return; o.position.set(LIFT.at[0] - .72, LIFT.at[1] + .255 - this.depth, LIFT.at[2] + .1); this.gunAt.copy(o.position); const room = this.depth < 1.8 ? 'hall' : this.ride < .96 ? 'lift' : 'well'; if (this.gun.room !== room) g.actors.enter(this.gun, room);
  }
  /** Is Ines standing in the cabin? */
  inside() { const f = this.g.player.feet; return Math.abs(f.x - LIFT.at[0]) < IN.x && Math.abs(f.z - LIFT.at[2]) < IN.z; }
  /** the cabin */ get cabin() { return this.at(); }
  get moving() { return this.state === 'closing' || this.state === 'down'; }
  private start() { const g = this.g; g.state.set('lift_down'); this.state = 'closing'; this.wait = 2.6; g.doors.set('hall_lift', false); g.onSound('lift', this.at(), 1); void g.save('lift', { room: 'lift', feet: [LIFT.at[0], LIFT.at[1] - LIFT.depth + .21, LIFT.at[2]], yaw: Math.PI, ajar: [] }); }
  private at() { return new THREE.Vector3(LIFT.at[0], LIFT.at[1] + 1.5 - this.depth, LIFT.at[2]); }
  private get depth() { const t = this.ride; return LIFT.depth * t * t * (3 - 2 * t); }
  private put(now = false) { const { house, phys } = this.g.p, y = -this.depth, room = y > -1.8 ? 'hall' : this.ride < .96 ? 'lift' : 'well', piece = house.set('voicelift'); phys.lowerCabin(y, now); piece.shift(y, room, house.rooms.get(room)!.data); piece.pose('Descend', piece.length('Descend') * this.ride); }
  update(dt: number) {
    this.lay(); if (this.state === 'closing' && (this.wait -= dt) <= 0) { if (!this.inside()) { this.state = 'top'; this.g.doors.set('hall_lift', true); this.g.state.flags.delete('lift_down'); return; } this.state = 'down'; }
    if (this.state !== 'down') return; this.ride = Math.min(1, this.ride + dt / SECONDS); this.put(); if (this.ride > .1) for (const r of ['lift', 'well'] as const) void this.g.p.house.ensure(r);
    if (this.ride === 1) { this.state = 'bottom'; this.g.onSound('lift_stop', this.at(), 1); this.g.p.witness.shake(.4); this.g.doors.set('lift_well', true); }
  }
  restore() { const down = this.g.state.is('lift_down'); this.ride = down ? 1 : 0; this.state = down ? 'bottom' : 'top'; this.put(true); if (down) this.g.doors.set('lift_well', true); }
}
