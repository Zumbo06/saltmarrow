// The weight of both arms: where they go while they work on a gun, how they give when metal meets metal, and how they come
// after her when she turns, stops or lands. None of it moves the line on which the gun shoots.
import * as THREE from 'three/webgpu';
import { curve, Spring, type Keys } from '../engine/motion.ts';

/** Where the arms carry the gun, so that she can see what she does: second; to the right, up and back in centimetres; up, left and over to the left in degrees. */
const STAGE: Record<string, Keys> = {
  Pistol_Reload: [[0, 0, 0, 0, 0, 0, 0], [.24, -2.5, 3, -4, 2, 0, -5], [.38, -3, 5, -5, 9, 2, -10], [.66, -3.5, 3.6, -6, 3, 5, -16], [1.02, -4.5, 7.4, -6, 8, 2, -11], [1.4, -4.5, 6, -5.5, 4, 1, -8], [1.56, -4, 8.4, -5, 10, 0, -5], [1.78, -3, 6, -4, 5, -3, 3], [1.96, -2, 3.6, -3, 2, -1, 3], [2.4, 0, 0, 0, 0, 0, 0]],
  Shotgun_Reload: [[0, 0, 0, 0, 0, 0, 0], [.24, -1, 3, -2, -3, 0, 5], [.46, -2, 6, -4, -9, 3, 9], [.7, -2, 7, -4, -4, 3, 8], [.84, -2, 9, -3, 8, 2, 5], [1.12, -2.5, 6, -5, -4, 4, 11], [1.55, -3, 5, -8.5, -6, 5, 13], [1.95, -2, 4.5, -10, -4, 3, 10], [2.25, -2, 4, -8, -8, 2, 9], [2.48, -1.5, 5, -4, -6, 1, 6], [2.68, -1, 8, -2, 6, 0, -3], [2.86, 0, 3.5, -1, 1, 0, -2], [3.1, 0, 0, 0, 0, 0, 0]],
  Shotgun_ReloadLoops: [[0, 0, 0, 0, 0, 0, 0], [.1, -1, 2.5, -2, -2, 0, 4], [.3, -2, 5.5, -4, -8, 2, 8], [.5, -2, 6.5, -4, -4, 3, 7], [.66, -2, 8.5, -3, 7, 2, 5], [.9, -2, 6, -4, -4, 2, 9], [1.3, -2, 6, -5, -7, 3, 11], [1.62, -2, 5, -5, -10, 2, 9], [1.72, -1.5, 5, -4, -6, 1, 6], [1.9, -1, 7.5, -2, 6, 0, -3], [2.04, 0, 3, -1, 1, 0, -2], [2.2, 0, 0, 0, 0, 0, 0]],
};
/** Which moment of a clip is shown when: the free hand hurries to the pouch and back, and takes its time over what is difficult. The moments at which rounds move stay where they are. */
const PACE: Record<string, Keys> = {
  Pistol_Reload: [[0, 0], [.3, .3], [.44, .5], [.78, .78], [.98, 1.15], [1.28, 1.36], [1.5, 1.5], [1.78, 1.78], [2.4, 2.4]],
  Shotgun_Reload: [[0, 0], [.3, .3], [.8, .8], [1.02, 1.12], [1.22, 1.38], [1.48, 1.7], [1.72, 1.86], [1.95, 1.95], [2.25, 2.25], [2.55, 2.55], [3.1, 3.1]],
};
/** The point the gun turns about, in front of her eye. */
const GRIP: Record<string, THREE.Vector3> = { Pistol: new THREE.Vector3(.07, -.11, -.2), Shotgun: new THREE.Vector3(.05, -.12, -.26) };
/** What goes through her hands: to the right, up and back in metres a second, up and over to the left in degrees a second. */
const BLOWS = {
  mag_out: [.02, .16, .05, 65, -45], pouch: [-.1, -.16, .04, -30, -55], mag_in: [0, .5, .06, 150, 40], slide: [.04, .06, .3, 85, 70],
  break: [0, -.34, .05, -120, 40], eject: [0, .3, .3, 150, -20], shells: [0, -.16, -.24, -75, 25], close: [0, .5, .1, 170, -75],
  shot: [.02, .05, .7, 90, 30], blast: [.05, .2, 1.7, 260, 60],
} as const;
export type Blow = keyof typeof BLOWS;
const rad = Math.PI / 180, clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v)), smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

export const pace = (clip: string, t: number) => { const k = PACE[clip]; return k && t < k[k.length - 1][0] ? curve(k, t, _k)[0] : t; };
export class Arms {
  /** where the arms are, seen from her eye, and how they are turned about it */ offset = new THREE.Vector3(); turn = new THREE.Quaternion(); /** 0..1: how much the work on the gun has hold of them */ hold = 0;
  private x = new Spring(15, .5); private y = new Spring(17, .42); private z = new Spring(19, .5); private pitch = new Spring(18, .4); private roll = new Spring(15, .38); private lag = [new Spring(13, .75), new Spring(13, .75), new Spring(10, .6)]; private at = [0, 0, 0, 0, 0, 0]; private yaw0 = 0; private pitch0 = 0; private rise = 0; private t = 0;
  reset() { for (const s of [this.x, this.y, this.z, this.pitch, this.roll, ...this.lag]) s.stop(); this.hold = 0; this.at.fill(0); }
  blow(n: Blow, k = 1) { const b = BLOWS[n], side = n === 'shot' || n === 'blast' ? Math.random() * 2 - 1 : 1; this.x.v += b[0] * k * side; this.y.v += b[1] * k; this.z.v += b[2] * k; this.pitch.v += b[3] * rad * k; this.roll.v += b[4] * rad * k * side; }
  /** `act`: the clip that has her hands, the moment on the clock of the work, and how long it takes. `sights`: 1 while she looks along the barrel: then nothing may be in the way. */
  update(dt: number, grip: 'Pistol' | 'Shotgun', act: { clip: string; t: number; long: number } | null, sights: number, yaw: number, pitch: number, up: number, stride: number, speed: number, calm: number) {
    this.t += dt; const want = act ? smooth(act.t / .28) * smooth((act.long - act.t) / .36) : 0, k = 1 - Math.exp(-(act ? 26 : 13) * dt); this.hold += (want - this.hold) * k; const keys = act && STAGE[act.clip], to = keys ? curve(keys, act.t, _k) : ZERO; for (let i = 0; i < 6; i++) this.at[i] += (to[i] - this.at[i]) * k;
    // the hands come after the eyes, and sink when she lands
    const dy = clamp(Math.atan2(Math.sin(yaw - this.yaw0), Math.cos(yaw - this.yaw0)) / Math.max(dt, .004), 5), dp = clamp((pitch - this.pitch0) / Math.max(dt, .004), 4), v = clamp((up - this.rise) / Math.max(dt, .004), 2.5); this.yaw0 = yaw; this.pitch0 = pitch; this.rise = up; const free = (1 - sights * .85) * calm;
    const lx = this.lag[0].step(dt, dy * .0075), ly = this.lag[1].step(dt, -dp * .007 - v * .012), lr = this.lag[2].step(dt, dy * .022);
    // hands that work are never still: a slow drift, and a tremble in the fingers
    const T = this.t, h = this.hold, n = (f: number, o: number) => Math.sin(T * f + o) * .6 + Math.sin(T * f * 2.17 + o * 1.7) * .4, a = stride * Math.PI, w = Math.min(1, speed / 2) * (1 - sights * .8) * calm;
    this.offset.set(this.at[0] * .01 + this.x.step(dt) + lx * free + n(2.1, 0) * .003 * h + Math.cos(a) * .003 * w, this.at[1] * .01 + this.y.step(dt) + ly * free + n(2.7, 2) * .0035 * h, this.at[2] * .01 + this.z.step(dt) * (1 - sights * .45) + n(1.7, 4) * .002 * h);
    const s = 1 - sights * .8, p = this.at[3] * rad + this.pitch.step(dt) * s + n(2.3, 1) * .012 * h, y = this.at[4] * rad + n(1.9, 3) * .012 * h, r = this.at[5] * rad + this.roll.step(dt) * s + lr * free + n(2.9, 5) * .016 * h + Math.sin(a) * .012 * w;
    const g = GRIP[grip]; this.turn.setFromEuler(_e.set(p, y, r, 'YXZ')); this.offset.add(g).sub(_v.copy(g).applyQuaternion(this.turn));
  }
}
const _v = new THREE.Vector3(), _e = new THREE.Euler(), _k: number[] = [], ZERO = [0, 0, 0, 0, 0, 0];
