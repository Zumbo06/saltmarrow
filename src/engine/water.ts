// The water of the shaft: green-black, never quite still, and only as clear as the lamp makes it. One surface serves the
// shaft, the channel under the grating and, when the sea comes in, the walkway.
import * as THREE from 'three/webgpu';
import { cameraPosition, float, mix, mx_noise_float, normalize, positionLocal, positionWorld, smoothstep, time, transformNormalToView, uniform, vec2, vec3 } from 'three/tsl';
import { ActorMaterial } from './material.ts';
type N = any;
/** Skin seen through the water: pale where it nearly touches the surface, gone a metre and a half further down. */
export function drownedSkin(reflections: THREE.Texture, level: THREE.UniformNode<'float', number>) {
  const m = new ActorMaterial(reflections, { roughness: .42, metalness: 0 }), p = positionLocal as N, down = (level as N).sub(positionWorld.y).max(0), blotch = mx_noise_float(p.mul(vec3(34, 34, 9)) as N).mul(.5).add(.5) as N, fine = mx_noise_float(p.mul(vec3(160, 160, 60)) as N).mul(.5).add(.5) as N, scar = smoothstep(.62, .7, mx_noise_float(p.mul(vec3(60, 20, 14)) as N).abs().add(.12)) as N;
  m.colorNode = vec3(.4, .4, .34).mul(blotch.mul(.5).add(.55)).mul(fine.mul(.35).add(.75)).mul(scar.mul(.4).oneMinus()).mul(down.mul(vec3(-1.75, -1.35, -1.6)).exp()) as N; m.name = 'drowned'; return m;
}
export class Water {
  mesh: THREE.Mesh; /** world height of the surface */ level = uniform(0); /** how rough the surface is, 0..1 */ stir = uniform(.25); /** where something moves below it: x, z, reach, strength */ swell = uniform(new THREE.Vector4(0, 0, 1, 0));
  /** `floor` is the walkway round a shaft of `inner` metres; `murk` how far down anything in the shaft can be seen. */
  constructor(reflections: THREE.Texture, radius: number, inner: number, floor: number) {
    const m = new ActorMaterial(reflections, { roughness: .09, metalness: 0, transparent: true, depthWrite: false }), sw = this.swell as N;
    const height = (q: N) => { const a = mx_noise_float(vec3(q.x.mul(.9), q.y.mul(.9), time.mul(.35)) as N) as N, b = mx_noise_float(vec3(q.x.mul(3.1).add(time.mul(.25)), q.y.mul(3.1), time.mul(.8)) as N) as N, d = q.sub(sw.xy).length(), ring = d.mul(5).sub(time.mul(5.5)).sin().mul(d.div(sw.z).negate().exp()).mul(sw.w); return a.mul(.045).add(b.mul(.012)).mul(this.stir.add(.15)).add(ring.mul(.02)); };
    const q = positionWorld.xz as N, e = .05, h = height(q), n = normalize(vec3(h.sub(height(q.add(vec2(e, 0)))).div(e), 1, h.sub(height(q.add(vec2(0, e)))).div(e))) as N, V = normalize(cameraPosition.sub(positionWorld)) as N, f = float(1).sub(V.dot(n).max(0)).pow(5) as N;
    // over the walkway the floor shows through a hand's depth of it and is gone a few metres on; salt scum drifts on top
    const over = (this.level as N).sub(floor), flooded = smoothstep(.0, .05, over) as N, ringed = smoothstep(inner - .1, inner + .1, (positionLocal as N).xz.length()) as N, down = V.y.max(.08) as N, shallow = float(1).sub(over.max(0).mul(3.4).div(down).negate().exp()) as N, body = mix(float(.58), mix(float(.93), shallow, ringed), flooded) as N;
    const scum = smoothstep(.16, .34, mx_noise_float(vec3(q.x.mul(1.3).add(time.mul(.1)), q.y.mul(1.3).sub(time.mul(.07)), time.mul(.1)) as N).add(mx_noise_float(vec3(q.x.mul(9).add(time.mul(.2)), q.y.mul(9), time.mul(.25)) as N).mul(.5))).mul(flooded).mul(this.stir.sub(.3).max(0).mul(1.3).min(1)) as N;
    m.colorNode = mix(mix(vec3(.005, .016, .013), vec3(.028, .05, .043), flooded), vec3(.36, .38, .34), scum.mul(.75)) as N; m.roughnessNode = mix(float(.09), float(.7), scum) as N; m.normalNode = transformNormalToView(n) as N; m.opacityNode = mix(body, float(1), f).max(scum.mul(.8)) as N; m.name = 'water';
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 64).rotateX(-Math.PI / 2), m); this.mesh.receiveShadow = false; this.mesh.renderOrder = 2;
  }
}
