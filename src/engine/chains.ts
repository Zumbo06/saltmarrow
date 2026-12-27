// The chains of the shaft: links along a hanging line that sags when it is slack and draws straight when something pulls.
import * as THREE from 'three/webgpu';
import { mx_noise_float, positionWorld, vec3 } from 'three/tsl';
import { ActorMaterial } from './material.ts';

const PITCH = .137, WIRE = .015, MAX = 620, STEPS = 20;
export interface Chain { from: THREE.Vector3; to: THREE.Vector3; /** pulled straight right now */ tight: boolean; /** metres it hangs through in the middle, and how fast that changes */ sag: number; v: number; /** how much it hangs through when it is slack */ loose: number; swing: number }
function link() { const a = PITCH / 2 + WIRE * .4, b = .033, p: THREE.Vector3[] = []; for (let i = 0; i < 12; i++) { const t = i / 12 * Math.PI * 2, s = Math.sin(t), c = Math.cos(t); p.push(new THREE.Vector3(c * b, Math.sign(s) * (a - b) * Math.min(1, Math.abs(s) * 2.4) + s * b, 0)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p, true), 12, WIRE, 5, true); }
export class Chains {
  mesh: THREE.InstancedMesh; all: Chain[]; private t = 0;
  constructor(reflections: THREE.Texture, from: THREE.Vector3[]) {
    const m = new ActorMaterial(reflections, { roughness: .55, metalness: .6 }), n = mx_noise_float(positionWorld.mul(23)).mul(.5).add(.5); m.colorNode = vec3(.09, .078, .068).mul(n.oneMinus()).add(vec3(.16, .07, .03).mul(n)) as never; m.name = 'chain'; this.mesh = new THREE.InstancedMesh(link(), m, MAX); this.mesh.name = 'chains'; this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.count = 0;
    this.all = from.map((f, i) => ({ from: f, to: f.clone(), tight: false, sag: .6, v: 0, loose: .55 + (i * 37 % 10) * .035, swing: i * 1.7 }));
  }
  /** A tug: every slack chain jumps. */
  jerk(k: number) { for (const c of this.all) c.v += k * (Math.random() - .3) * 4; }
  update(dt: number) {
    let n = 0; this.t += dt; for (const c of this.all) {
      const far = c.from.distanceTo(c.to), want = c.tight ? .015 : c.loose * Math.min(1.5, far / 6); c.v += ((want - c.sag) * (c.tight ? 190 : 34) - c.v * (c.tight ? 9 : 3.4)) * dt; c.sag = Math.max(-.05, c.sag + c.v * dt); const side = (c.tight ? .006 * Math.sin(this.t * 61 + c.swing) : .05 * Math.sin(this.t * 1.1 + c.swing)) * Math.min(1, far / 5), dx = c.from.z - c.to.z, dz = c.to.x - c.from.x, l = Math.hypot(dx, dz) || 1;
      const at = (s: number, out: THREE.Vector3) => { const b = 4 * s * (1 - s); out.lerpVectors(c.to, c.from, s); out.y -= b * c.sag; out.x += dx / l * b * side; out.z += dz / l * b * side; return out; };
      at(0, _a); let left = PITCH * .5, k = 0; for (let i = 1; i <= STEPS && n < MAX; i++) { at(i / STEPS, _b); _d.subVectors(_b, _a); const d = _d.length(); _d.divideScalar(d || 1); while (left <= d && n < MAX) { _q.setFromUnitVectors(_up, _d).multiply(_r.setFromAxisAngle(_up, k++ & 1 ? Math.PI / 2 : 0)); this.mesh.setMatrixAt(n++, _m.compose(_p.copy(_a).addScaledVector(_d, left), _q, _one)); left += PITCH; } left -= d; _a.copy(_b); }
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _m = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0), _one = new THREE.Vector3(1, 1, 1);
