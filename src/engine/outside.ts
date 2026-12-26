// Storm sky and sea. Only drawn while the causeway or the glasshouse can be seen.
import * as THREE from 'three/webgpu';
import { cameraPosition, dot, float, Fn, max, mix, mx_fractal_noise_float, mx_noise_float, normalize, positionWorld, pow, reflect, smoothstep, time, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { flash } from './material.ts';
type N = any;
const sky = (d: N) => { const p = d.xz.div(d.y.max(.0).add(.22)).mul(1.1), n = mx_fractal_noise_float(vec3(p.x.add(time.mul(.02)), p.y.add(time.mul(.045)), time.mul(.012)) as N, 4, 2.1, .55) as N, c = n.mul(.5).add(.5), h = smoothstep(-.05, .45, d.y); const base = mix(vec3(.085, .125, .16), vec3(.022, .034, .05), h), lit = mix(base, base.mul(2.3), smoothstep(.45, .85, c)); return lit.mul(mix(float(1), c.add(.4), .7)).add(vec3(.55, .66, .9).mul(flash).mul(smoothstep(.3, .9, c)).mul(.9)); };
export class Outside {
  group = new THREE.Group(); sea: THREE.Mesh; /** water level of the tide; the causeway lies at -0.48 */ level = uniform(-1.5);
  constructor() {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }); m.colorNode = Fn(() => vec4(sky(normalize(positionWorld.sub(cameraPosition)) as N), 1))() as N; const dome = new THREE.Mesh(new THREE.SphereGeometry(70, 24, 16), m); dome.renderOrder = -1; dome.onBeforeRender = (_r, _s, c) => { dome.position.setFromMatrixPosition(c.matrixWorld); dome.updateMatrixWorld(); }; dome.frustumCulled = false;
    const w = new THREE.MeshBasicNodeMaterial(); const wave = (q: N) => { const a = mx_noise_float(vec3(q.x.mul(.32), q.y.mul(.5).add(time.mul(.55)), time.mul(.22)) as N) as N, b = mx_noise_float(vec3(q.x.mul(1.1).add(time.mul(.3)), q.y.mul(1.6), time.mul(.4)) as N) as N; return a.mul(.42).add(b.mul(.12)); };
    w.colorNode = Fn(() => { const q = positionWorld.xz, e = .22, h = wave(q), hx = wave(q.add(vec2(e, 0))), hz = wave(q.add(vec2(0, e))), n = normalize(vec3(h.sub(hx).div(e), 1, h.sub(hz).div(e))) as N, V = normalize(positionWorld.sub(cameraPosition)) as N, R = reflect(V, n) as N, f = pow(float(1).sub(max(dot(V.negate(), n), 0)), 5).mul(.95).add(.04), foam = smoothstep(.2, .34, h.add(mx_noise_float(vec3(q.mul(3.1), time.mul(.5)) as N).mul(.12))), edge = smoothstep(1.4, 0, positionWorld.x.sub(7).abs().sub(5.4).max(0)).mul(smoothstep(9, 13, positionWorld.z)); return vec4(mix(vec3(.004, .009, .011), sky(vec3(R.x, R.y.abs(), R.z)), f).add(vec3(.11, .14, .16).mul(foam.mul(.35).add(edge.mul(smoothstep(-.1, .25, h)).mul(.7)))), 1); })() as N;
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(150, 150, 1, 1).rotateX(-Math.PI / 2), w); this.sea.position.set(7, -1.5, 40); this.group.add(dome, this.sea);
  }
  update(outside: boolean, glass: boolean) { this.group.visible = outside || glass; this.sea.visible = outside; this.sea.position.y = this.level.value as number; }
}
