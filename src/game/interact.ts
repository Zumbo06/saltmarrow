// Finds the one thing Ines would touch. Her free hand reaches for it; src/game/hints.ts shows what else there is.
import * as THREE from 'three/webgpu';
import { PLAYER } from '../data/balance.ts';
import type { Physics } from '../engine/physics.ts';
import type { RoomId } from '../data/house.ts';

export interface Usable {
  id: string; room: RoomId | RoomId[]; /** where the hand goes */ at: THREE.Vector3; can?: () => boolean; use: () => void; /** called every frame while the key is held, after `use` */ held?: (dt: number) => void; letGo?: () => void;
  /** thing sits inside a solid, so walls right behind or around it do not count as cover */ slack?: number; /** the same for its outline from further off, when that has to be stricter */ glimpse?: number; /** what gets an outline; without it a small light marks the place */ mesh?: () => THREE.Object3D[]; /** where to stand for it, when the nearest floor is the wrong side */ stand?: THREE.Vector3;
  /** how close she has to be, when that is not an arm's length */ reach?: number; /** for things bigger than a hand: moves `at` to the part of it she looks at */ aim?: (eye: THREE.Vector3, look: THREE.Vector3) => void;
  /** said beside the key: its name, or what it stands at */ text?: () => string; /** a small line under that */ how?: string | (() => string); /** where the hand takes hold, when that is not where she looks */ hold?: THREE.Vector3; /** the point of it to look at so that nothing else can be meant */ centre?: THREE.Vector3; /** middle of that label, when it is not to be beside `at` */ tag?: () => THREE.Vector3; /** a notch of the mouse wheel while she looks at it: 1 up, -1 down */ wheel?: (way: number) => void;
}
export class Interact {
  list = new Map<string, Usable>(); near: Usable | null = null; /** the one being held */ grip: Usable | null = null; /** 0..1, how far the hand is out */ reach = 0; hand = new THREE.Vector3(); onUse: (u: Usable) => void = () => {}; private phys: Physics;
  constructor(p: Physics) { this.phys = p; }
  add(u: Usable) { this.list.set(u.id, u); return u; }
  remove(id: string) { this.list.delete(id); if (this.near?.id === id) this.near = null; if (this.grip?.id === id) this.drop(); }
  drop() { const g = this.grip; this.grip = null; g?.letGo?.(); }
  /** Distance is measured along the floor, because things lie anywhere between ankle and forehead. */
  find(eye: THREE.Vector3, yaw: number, pitch: number, room: RoomId): Usable | null {
    let best: Usable | null = null, score = 1e9; const fx = -Math.sin(yaw), fz = -Math.cos(yaw), look = _l.set(fx * Math.cos(pitch), Math.sin(pitch), fz * Math.cos(pitch));
    for (const u of this.list.values()) {
      if (Array.isArray(u.room) ? !u.room.includes(room) : u.room !== room) continue; u.aim?.(eye, look); const d = _d.copy(u.at).sub(eye), flat = Math.hypot(d.x, d.z); if (flat > (u.reach ?? PLAYER.reach) || d.y > PLAYER.up || d.y < -PLAYER.down) continue; if (flat > .35 && (d.x * fx + d.z * fz) / flat < .3) continue; if (u.can && !u.can()) continue;
      const len = d.length(), off = Math.acos(Math.min(1, Math.max(-1, d.dot(look) / len))), s = flat * .3 + off * 2 + (u === this.near ? u.aim ? -.1 : -.04 : 0); if (s >= score) continue; const hit = this.phys.cast(eye, d.divideScalar(len), len, 1 | 2); if (hit && hit.t < len - (u.slack ?? .22)) continue; best = u; score = s;
    }
    return best;
  }
  update(dt: number, eye: THREE.Vector3, yaw: number, pitch: number, room: RoomId, free: boolean, pressed: boolean, down: boolean) {
    this.near = free ? this.grip ?? this.find(eye, yaw, pitch, room) : null; if (this.grip && (!down || !free || this.grip.can && !this.grip.can() || Math.hypot(this.grip.at.x - eye.x, this.grip.at.z - eye.z) > (this.grip.reach ?? PLAYER.reach) + .35)) this.drop();
    if (pressed && this.near && !this.grip) { const u = this.near; if (u.held) this.grip = u; this.onUse(u); u.use(); } if (this.grip) this.grip.held!(dt);
    this.reach += ((this.near ? 1 : 0) - this.reach) * (1 - Math.exp(-(this.near ? 9 : 6) * dt)); if (this.near) { const to = this.near.hold ?? this.near.at; if (this.reach < .05) this.hand.copy(to); else this.hand.lerp(to, 1 - Math.exp(-12 * dt)); }
  }
}
const _d = new THREE.Vector3(), _l = new THREE.Vector3();
