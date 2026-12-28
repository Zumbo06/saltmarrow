// What a bullet leaves behind on something that lives: mist, salt, sparks or steam, a sound, and a hole that moves with the limb.
import * as THREE from 'three/webgpu';
import { AMMO, HUNTSMAN, PROVOST, type Ammo, type Region } from '../data/balance.ts';
import type { RoomId } from '../data/house.ts';
import type { Body } from '../engine/body.ts';
import type { Game } from './game.ts';

/** One bullet or pellet that found a limb this frame. */
export interface Wound { region: string; bone: string; ammo: Ammo; dir: THREE.Vector3; at: THREE.Vector3; far: number; harm: number }
/** Distance takes the force out of a shot. Inside the useful range nothing is lost. */
export const carry = (a: Ammo, far: number) => AMMO[a].pellets > 1 || a === 'phosphor' ? far <= HUNTSMAN.range ? 1 : Math.max(.12, 1 - (far - HUNTSMAN.range) / (HUNTSMAN.farRange - HUNTSMAN.range) * .5) : far <= PROVOST.range ? 1 : .6;
/** `soft` parts are heads, and bleed through; `of` is how many pellets landed together. */
export function splatter(g: Game, r: Region, w: Wound, soft: boolean, loud: boolean, of: number, room: RoomId) {
  const fx = g.effects, back = _b.copy(w.dir).negate(), k = of > 1 ? 1 : 3; if (r.brass) { fx.puff('spark', w.at, back, k + 2, .9, 1, room); if (r.weak) fx.puff('steam', w.at, back, 3, .3, .8, room); } else if (r.weak) { fx.puff('steam', w.at, back, k + 3, .35, 1, room); fx.puff('spark', w.at, back, k, .9, .8, room); } else { fx.puff('mist', w.at, soft ? w.dir : back, k + (soft ? 4 : 1), .5, soft ? 1.3 : .9, room); fx.puff(soft ? 'mist' : 'dust', w.at, back, k, .6, .8, room); fx.puff('salt', w.at, back, k + 1, .8, 1, room); }
  if (loud) g.onSound(r.brass ? 'ring' : r.weak ? 'whistle_short' : soft ? 'bone' : /leg|arm|hind|hands/i.test(w.region) ? 'snap' : 'thud', w.at, of > 1 ? .4 : .8); if (loud && w.far < 2) g.onSound('spatter', null, .8);
}
const HOLE = new THREE.CircleGeometry(.0085, 8);
export function hole(b: Body, w: Wound, m: THREE.Material, size = 1) { const o = b.bone(w.bone), d = new THREE.Mesh(HOLE, m); o.add(d); d.scale.setScalar(size); d.position.copy(w.at).addScaledVector(w.dir, -.004); o.worldToLocal(d.position); d.quaternion.setFromUnitVectors(_f.set(0, 0, 1), _b.copy(w.dir).negate()).premultiply(o.getWorldQuaternion(_q).invert()); return d; }
const _b = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion();
