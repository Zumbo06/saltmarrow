// Things lying in the house that Ines can take.
import * as THREE from 'three/webgpu';
import { PICKUPS, type Flag, type ItemId, type RoomId, type Vec3 } from '../data/house.ts';
import { NAME } from '../data/names.ts';
import type { Actors, Lit } from '../engine/prop.ts';
import type { House } from '../engine/house.ts';
import type { Things } from './things.ts';
import type { GameState } from './state.ts';
import type { Interact } from './interact.ts';

interface Lying { id: string; item: ItemId; n: number; lit: Lit; after?: Flag; fly: number; from: THREE.Vector3; /** seconds until it lands, for things that fall down the shaft */ fall: number }
/** A cylinder rests on its side: height of the origin over the surface. */
const LIFT: Partial<Record<ItemId, number>> = { cylinder1: .033, cylinder2: .033, cylinder3: .033 };
/** Lies behind the rim of the pond: how much of that does not count as cover for its outline. */
const BEHIND: Partial<Record<ItemId, number>> = { eel_key: 1.1 };
export class Supplies {
  lying = new Map<string, Lying>(); onTake: (item: ItemId, n: number, id: string) => void = () => {}; onLand: (at: THREE.Vector3) => void = () => {}; private house: House; private things: Things; private actors: Actors; private state: GameState; private interact: Interact;
  constructor(h: House, t: Things, a: Actors, s: GameState, i: Interact) { this.house = h; this.things = t; this.actors = a; this.state = s; this.interact = i; }
  /** Puts down everything that has not been taken yet; also used after loading a spool. */
  reset() { for (const l of [...this.lying.values()]) this.clear(l); for (const p of PICKUPS) if (!this.state.taken.has(p.id)) this.put(p.id, p.item, p.n, p.room, [p.at[0], this.house.index.pickups[p.id] ?? p.at[1], p.at[2]], p.turn ?? 0, p.after); }
  put(id: string, item: ItemId, n: number, room: RoomId, at: Vec3, turn = 0, after?: Flag, fall = 0) {
    const o = item.startsWith('cylinder') ? this.things.lay(item) : this.things.get(item); o.position.set(at[0], at[1] + (LIFT[item] ?? 0), at[2]); o.rotation.set(0, turn, 0, 'YXZ'); const l: Lying = { id, item, n, lit: this.actors.add(o, room, .08), after, fly: -1, from: o.position.clone(), fall }; o.position.y += 4.9 * fall * fall; this.lying.set(id, l);
    const hand = new THREE.Vector3(at[0], at[1] + .05, at[2]); this.interact.add({ id: 'take:' + id, room, at: hand, glimpse: BEHIND[item], mesh: () => [l.lit.root], text: () => NAME[item], can: () => l.fly < 0 && l.fall <= 0 && (!after || this.state.is(after)), use: () => { if (!this.state.give(item, n)) return; this.state.taken.add(id); l.fly = 0; this.onTake(item, n, id); } });
  }
  private clear(l: Lying) { this.interact.remove('take:' + l.id); this.actors.remove(l.lit); this.lying.delete(l.id); }
  /** A taken thing travels to the hand and out of the bottom of the picture. */
  update(dt: number, pocket: THREE.Vector3) { for (const l of [...this.lying.values()]) { l.lit.root.userData.hidden = !!l.after && !this.state.is(l.after); if (l.fall > 0) { l.fall = Math.max(0, l.fall - dt); l.lit.root.position.y = l.from.y + 4.9 * l.fall * l.fall; if (!l.fall) this.onLand(l.from); } if (l.fly < 0) continue; l.fly += dt / .42; if (l.fly >= 1) { this.clear(l); continue; } const e = l.fly * l.fly * (3 - 2 * l.fly); l.lit.root.position.lerpVectors(l.from, pocket, e); l.lit.root.position.y += Math.sin(l.fly * Math.PI) * .09; l.lit.root.rotation.z += dt * 2; } }
}
