// Storm sky and sea. Only drawn while the causeway or the glasshouse can be seen.
import * as THREE from 'three/webgpu';
import { cameraPosition, dot, float, Fn, max, mix, mx_fractal_noise_float, mx_noise_float, normalize, positionWorld, pow, reflect, smoothstep, time, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { flash } from './material.ts';
type N = any;
/** what the horizon fades into, where cloud and water meet */
export const HAZE = [.0125, .018, .0255] as const; const haze = vec3(...HAZE);
/** Towards the moon, as it stands in the light bake (tools/bake.py). It never quite comes out from behind the clouds. */
export const MOON = [-.495, .607, .622] as const;
const sky = (d: N) => { const p = d.xz.div(d.y.max(.0).add(.22)).mul(1.1), n = mx_fractal_noise_float(vec3(p.x.add(time.mul(.02)), p.y.add(time.mul(.045)), time.mul(.012)) as N, 4, 2.1, .55) as N, c = n.mul(.5).add(.5), h = smoothstep(-.05, .45, d.y); const m = max(dot(d, vec3(...MOON)), 0), thin = smoothstep(.72, .3, c), glow = vec3(.5, .64, .86).mul(pow(m, 5).mul(.022).add(pow(m, 40).mul(.085)).mul(thin.mul(.8).add(.35)).add(smoothstep(.9986, .9993, m).mul(thin).mul(.5))), base = mix(vec3(.0085, .0125, .0175), vec3(.0028, .0046, .0075), h), lit = mix(base, base.mul(2.1), smoothstep(.45, .85, c)); return mix(haze, lit.mul(mix(float(1), c.add(.4), .7)).add(glow), smoothstep(-.01, .15, d.y)).add(vec3(.55, .66, .9).mul(flash).mul(smoothstep(.3, .9, c)).mul(.9)); };
export class Outside {
  group = new THREE.Group(); sea: THREE.Mesh; /** water level of the tide; the causeway lies at -7.3 to -7.6 */ level = uniform(-8.2);
  constructor() {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }); m.colorNode = Fn(() => vec4(sky(normalize(positionWorld.sub(cameraPosition)) as N), 1))() as N; const dome = new THREE.Mesh(new THREE.SphereGeometry(360, 24, 16), m); dome.renderOrder = -1; dome.onBeforeRender = (_r, _s, c) => { dome.position.setFromMatrixPosition(c.matrixWorld); dome.updateMatrixWorld(); }; dome.frustumCulled = false;
    const w = new THREE.MeshBasicNodeMaterial(); const wave = (q: N) => { const a = mx_noise_float(vec3(q.x.mul(.32), q.y.mul(.5).add(time.mul(.55)), time.mul(.22)) as N) as N, b = mx_noise_float(vec3(q.x.mul(1.1).add(time.mul(.3)), q.y.mul(1.6), time.mul(.4)) as N) as N; return a.mul(.42).add(b.mul(.12)); };
    w.colorNode = Fn(() => { const q = positionWorld.xz, e = .22, h = wave(q), hx = wave(q.add(vec2(e, 0))), hz = wave(q.add(vec2(0, e))), n = normalize(vec3(h.sub(hx).div(e), 1, h.sub(hz).div(e))) as N, V = normalize(positionWorld.sub(cameraPosition)) as N, R = reflect(V, n) as N, f = pow(float(1).sub(max(dot(V.negate(), n), 0)), 5).mul(.95).add(.04), foam = smoothstep(.2, .34, h.add(mx_noise_float(vec3(q.mul(3.1), time.mul(.5)) as N).mul(.12))), along = positionWorld.z.sub(60).div(30), edge = smoothstep(1.6, 0, positionWorld.x.sub(along.mul(along).min(1).mul(1.3).add(5.7)).abs().sub(3.1).max(0)).mul(smoothstep(38, 46, positionWorld.z)), dist = q.sub(cameraPosition.xz).length(), far = smoothstep(90, 330, dist); const near = mix(vec3(.0011, .0025, .0032), sky(vec3(R.x, R.y.abs(), R.z)), f).add(vec3(.024, .031, .038).mul(foam.mul(.35).add(edge.mul(smoothstep(-.1, .25, h)).mul(.7)))); return vec4(mix(near, haze.add(vec3(.55, .66, .9).mul(flash).mul(.3)), far), 1); })() as N;
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(700, 700, 1, 1).rotateX(-Math.PI / 2), w); this.sea.position.set(7, -8.2, 40); this.group.add(dome, this.sea);
  }
  update(outside: boolean, glass: boolean) { this.group.visible = outside || glass; this.sea.visible = outside; this.sea.position.y = this.level.value as number; }
}
