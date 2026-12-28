// The Witness: the camera beside her eyes and the gyroscope in it. The raw mount shakes with the body; the picture is a smoothed
// copy that lags, overshoots, and gives up when Ines is badly hurt.
import * as THREE from 'three/webgpu';
import { LENS, STABILISER } from '../data/balance.ts';

const rad = Math.PI / 180;
class Spring { x = 0; v = 0; step(target: number, w: number, z: number, dt: number) { const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (w * w * (target - this.x) - 2 * z * w * this.v) * h; this.x += this.v * h; } return this.x; } }
export interface WitnessInput { yaw: number; pitch: number; eye: THREE.Vector3; speed: number; sprint: boolean; crouch: boolean; stride: number; health: number; steady: boolean; onStairs: number }

export class Witness {
  camera: THREE.PerspectiveCamera; strength = 1; fov = LENS.fov; curve: number = LENS.fisheye; reduced = false;
  /** angular speed of the picture, for the rolling shutter: yaw, pitch, roll in radians a second */
  rate = new THREE.Vector3(); position = new THREE.Vector3(); yaw = 0; pitch = 0; roll = 0; failing = 0;
  private sy = new Spring(); private sp = new Spring(); private sr = new Spring(); private kick = new THREE.Vector3(); private kv = new THREE.Vector3(); private t = 0; private first = true; private shakeAmp = 0; private last = new THREE.Vector3(); private stepJolt = 0; private tilt = 0; private lastStride = 0; private off = new THREE.Vector3(); private ov = new THREE.Vector3();
  constructor(camera: THREE.PerspectiveCamera) { this.camera = camera; }
  /** A blow to the camera: degrees of pitch, yaw and roll. */
  hit(pitch: number, yaw = 0, roll = 0) { const k = this.reduced ? .4 : 1; this.kv.x += pitch * rad * 34 * k; this.kv.y += yaw * rad * 34 * k; this.kv.z += roll * rad * 16 * k; }
  shake(a: number) { this.shakeAmp = Math.max(this.shakeAmp, a); }
  push(v: THREE.Vector3) { this.ov.add(v); }
  snap() { this.first = true; this.down = null; }
  /** GDD: the camera tears off, lands on its side and keeps recording. */
  drop(floor: number) { this.down ??= { floor: floor + .11, y: this.position.y, v: .6, k: 0 }; }
  private down: { floor: number; y: number; v: number; k: number } | null = null;
  update(dt: number, i: WitnessInput) {
    this.t += dt; const S = STABILISER, t = this.t, calm = i.steady ? 1 : 0, hurt = Math.max(0, 1 - i.health / 30) * (1 - calm), fail = this.failing = this.reduced ? 0 : Math.min(1, hurt * 1.3), str = this.strength * (1 - fail * .75);
    // the chest itself
    const amp = i.sprint ? 1 : i.crouch ? .12 : .35, move = Math.min(1, i.speed / 1.9), a = i.stride * Math.PI, breath = Math.sin(t * (1.4 + hurt * 2.4)) * (1 + hurt * 2.6);
    let ry = Math.sin(a) * 2.2 * amp * move, rp = Math.abs(Math.cos(a)) * 2.6 * amp * move + breath * .5, rr = Math.sin(a) * (i.sprint ? 7.5 : 2) * move * (i.crouch ? .2 : 1);
    if (Math.floor(i.stride) !== Math.floor(this.lastStride)) this.stepJolt = i.onStairs ? 1 : .35; this.lastStride = i.stride; this.stepJolt *= Math.exp(-dt * 11); rp -= this.stepJolt * (i.onStairs ? 2.4 : .7);
    this.shakeAmp *= Math.exp(-dt * 5); const n = (f: number, o: number) => Math.sin(t * f + o) * .6 + Math.sin(t * f * 2.31 + o * 1.7) * .4; ry += n(31, 1) * this.shakeAmp * 5; rp += n(37, 4) * this.shakeAmp * 5; rr += n(27, 2) * this.shakeAmp * 6;
    // it swallows the first six degrees and passes on what is left
    const pass = (d: number, keep: number) => { const lim = S.absorb * str, over = Math.sign(d) * Math.max(0, Math.abs(d) - lim), rest = Math.min(Math.abs(d), lim) * Math.sign(d); return over + rest * (keep + (1 - keep) * (1 - str)); };
    const k = this.reduced ? .35 : 1; ry = pass(ry, .06) * k; rp = pass(rp, .1) * k + breath * S.breath * .5; rr = this.reduced ? 0 : pass(rr, i.sprint ? .5 : .06);
    for (const c of ['x', 'y', 'z'] as const) { const w = c === 'z' ? 7 : 17, z = c === 'z' ? .55 : .42; this.kv[c] += (-w * w * this.kick[c] - 2 * z * w * this.kv[c]) * dt; this.kick[c] += this.kv[c] * dt; this.ov[c] += (-120 * this.off[c] - 15 * this.ov[c]) * dt; this.off[c] += this.ov[c] * dt; }
    this.tilt += ((fail * 9 * Math.sin(t * .37 + 1) + fail * 5) * rad - this.tilt) * Math.min(1, dt * 1.6);
    if (this.first) { this.sy.x = i.yaw; this.sp.x = i.pitch; this.sy.v = this.sp.v = 0; }
    const lag = S.lag, z = .62, w = 2 * z / (lag * (this.reduced ? .5 : .35 + .65 * str)); const y = this.sy.step(i.yaw, w, z, dt), p = this.sp.step(i.pitch, w, z, dt); this.sr.step((this.sy.v * -.035) * k, 9, .7, dt);
    const lim = 6 * rad * 1.6; const yy = i.yaw + Math.max(-lim, Math.min(lim, y - i.yaw)), pp = i.pitch + Math.max(-lim, Math.min(lim, p - i.pitch)); const Y = yy + ry * rad + this.kick.y, P = Math.max(-1.45, Math.min(1.45, pp + rp * rad + this.kick.x)), R = (this.reduced ? 0 : this.sr.x) + rr * rad + this.kick.z * (this.reduced ? 0 : 1) + this.tilt;
    if (!this.first && dt > 0) { const f = Math.min(1, dt * 30); this.rate.x += ((Y - this.yaw) / dt - this.rate.x) * f; this.rate.y += ((P - this.pitch) / dt - this.rate.y) * f; this.rate.z += ((R - this.roll) / dt - this.rate.z) * f; } this.yaw = Y; this.pitch = P; this.roll = R;
    const bob = (Math.abs(Math.sin(a)) - .5) * (i.sprint ? .035 : i.crouch ? .004 : S.bob) * move * k - this.stepJolt * (i.onStairs ? .022 : .004) * k; this.position.copy(i.eye); if (this.first) this.last.copy(i.eye); const q = 1 - Math.exp(-dt / .045); this.last.x = i.eye.x; this.last.z = i.eye.z; this.last.y += (i.eye.y - this.last.y) * q; if (Math.abs(this.last.y - i.eye.y) > .25) this.last.y = i.eye.y - Math.sign(i.eye.y - this.last.y) * .25; this.position.copy(this.last).add(this.off); this.position.y += bob; this.position.x += Math.cos(Y) * Math.sin(a) * .007 * move * k; this.position.z -= Math.sin(Y) * Math.sin(a) * .007 * move * k;
    this.camera.position.copy(this.position); this.camera.rotation.set(P, Y, R, 'YXZ'); const f = this.down; if (f) { f.v -= 9.81 * dt; f.y += f.v * dt; if (f.y < f.floor) { f.y = f.floor; f.v = f.v < -1 ? f.v * -.22 : 0; } f.k = Math.min(1, f.k + dt * 1.9); const k = f.k * f.k * (3 - 2 * f.k); this.position.y = f.y; this.camera.position.y = f.y; this.camera.rotation.set(P * (1 - k) + .03 * k, Y + .45 * k, R * (1 - k) + 1.43 * k, 'YXZ'); } this.camera.updateMatrixWorld(); this.first = false;
  }
  /** Horizontal half-angle tangent the straight render needs so that the bent picture has no empty corners. */
  private glass = { h: 1, c: 0, tx: 1, a: 1 };
  /** Where a point of the world ends up in the finished picture, 0..1 from the top left; false when it is behind her. */
  screen(p: THREE.Vector3, out: THREE.Vector2): boolean {
    const { h, c, tx, a } = this.glass, v = _s.copy(p).applyMatrix4(this.camera.matrixWorldInverse); if (v.z > -.05) return false; const x = v.x / -v.z, y = -v.y / -v.z, R = Math.hypot(x, y), th = Math.atan(R), T = Math.tan(h); let r = R / T; for (let i = 0; i < 5; i++) r -= ((1 - c) * Math.atan(r * T) + c * r * h - th) / ((1 - c) * T / (1 + r * r * T * T) + c * h); void tx;
    const k = R > 1e-5 ? r / R : 0; out.set(x * k * .5 + .5, y * k * a * .5 + .5); return out.x > 0 && out.x < 1 && out.y > 0 && out.y < 1;
  }
  lens(aspect: number) { const h = this.fov / 2 * rad, c = this.curve * (this.reduced ? .5 : 1), r = Math.hypot(1, 1 / aspect), th = Math.atan(r * Math.tan(h)) * (1 - c) + r * h * c, tx = Math.tan(th) / r * 1.004; this.camera.fov = 2 * Math.atan(tx / aspect) / rad; this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); this.glass = { h, c, tx, a: aspect }; return { h, c, tx }; }
}
const _s = new THREE.Vector3();
