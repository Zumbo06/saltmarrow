// Small tools that make movement look like weight: springs that overshoot and settle, smooth curves through a few points,
// and a fade that takes the jump out of a change of pose.
import * as THREE from 'three/webgpu';

/** Something on a spring: `w` is how fast it swings, `z` how soon it stops. */
export class Spring {
  x = 0; v = 0; private w: number; private z: number;
  constructor(w: number, z: number) { this.w = w; this.z = z; }
  step(dt: number, to = 0) { const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (this.w * this.w * (to - this.x) - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; } return this.x; }
  stop() { this.x = this.v = 0; }
}

/** Rows of [time, value, value, …]. */
export type Keys = readonly (readonly number[])[];
/** The smooth line through the rows at `t`. It starts and ends at rest and never swings past a row. */
export function curve(keys: Keys, t: number, out: number[] = []): number[] {
  const n = keys.length, w = keys[0].length - 1; let i = 0; while (i < n - 2 && t >= keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1], h = b[0] - a[0], u = Math.max(0, Math.min(1, (t - a[0]) / h));
  const slope = (j: number, k: number) => { if (j <= 0 || j >= n - 1) return 0; const l = (keys[j][k] - keys[j - 1][k]) / (keys[j][0] - keys[j - 1][0]), r = (keys[j + 1][k] - keys[j][k]) / (keys[j + 1][0] - keys[j][0]); return l * r <= 0 ? 0 : 2 * l * r / (l + r); };
  for (let k = 1; k <= w; k++) { const u2 = u * u, u3 = u2 * u; out[k - 1] = (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * h * slope(i, k) + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * h * slope(i + 1, k); }
  return out;
}

interface Kept { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; dp: THREE.Vector3; dq: THREE.Quaternion }
/** Whatever was shown last moves over to what should be shown now, instead of jumping there. */
export class Fade {
  private kept: Kept[]; private t = 0; private long = 0; private next = 0; private seen = false;
  constructor(list: THREE.Object3D[]) { this.kept = list.map((o) => ({ o, p: new THREE.Vector3(), q: new THREE.Quaternion(), dp: new THREE.Vector3(), dq: new THREE.Quaternion() })); }
  /** From the next pose on: another movement has begun, and this long both of them can be seen. */
  start(seconds: number) { if (this.seen) this.next = seconds; }
  forget() { this.seen = false; this.long = this.next = 0; }
  /** Call this after the pose is complete and before it is put into the world. */
  step(dt: number) {
    if (this.next > 0) { for (const k of this.kept) { k.dp.copy(k.p).sub(k.o.position); k.dq.copy(k.q).multiply(_q.copy(k.o.quaternion).invert()); if (k.dq.w < 0) k.dq.set(-k.dq.x, -k.dq.y, -k.dq.z, -k.dq.w); } this.t = 0; this.long = this.next; this.next = 0; }
    if (this.t < this.long) { this.t += dt; const u = Math.min(1, this.t / this.long), w = 1 - u * u * (3 - 2 * u); for (const k of this.kept) { k.o.position.addScaledVector(k.dp, w); k.o.quaternion.premultiply(_q.identity().slerp(k.dq, w)); } }
    for (const k of this.kept) { k.p.copy(k.o.position); k.q.copy(k.o.quaternion); } this.seen = true;
  }
}
const _q = new THREE.Quaternion();
