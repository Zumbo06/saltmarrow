// Everything short-lived: smoke, steam, dust, sparks, dark mist, cartridge cases and the holes shots leave behind.
// Two draw calls for all of it. Brightness is taken from the light where a puff is born.
import * as THREE from 'three/webgpu';
import { attribute, cameraViewMatrix, cameraProjectionMatrix, Fn, float, length, mix, modelWorldMatrix, mx_noise_float, positionGeometry, smoothstep, time, uv, varying, vec3, vec4 } from 'three/tsl';
import { House } from './house.ts';
import { newProbe } from './prop.ts';
import type { RoomId } from '../data/house.ts';

type N = any;
export type Puff = 'smoke' | 'steam' | 'dust' | 'spark' | 'mist' | 'salt' | 'fire' | 'splash';
interface Kind { colour: [number, number, number]; /** 1 covers what is behind it, 0 only adds light */ cover: number; size: [number, number]; life: [number, number]; speed: number; drag: number; fall: number; glow: number; alpha: number }
const KINDS: Record<Puff, Kind> = {
  smoke: { colour: [.55, .55, .55], cover: 1, size: [.03, .3], life: [.5, 1.1], speed: .7, drag: 3, fall: .25, glow: 0, alpha: .2 }, steam: { colour: [.95, .97, 1], cover: 1, size: [.05, .5], life: [.5, 1.2], speed: 2.4, drag: 3.4, fall: .7, glow: 0, alpha: .32 }, dust: { colour: [.6, .54, .45], cover: 1, size: [.02, .22], life: [.4, 1], speed: 1.1, drag: 4, fall: -.3, glow: 0, alpha: .4 },
  spark: { colour: [1, .62, .22], cover: 0, size: [.007, .003], life: [.12, .4], speed: 4.5, drag: .8, fall: -9, glow: 9, alpha: 1 }, mist: { colour: [.2, .035, .03], cover: 1, size: [.03, .26], life: [.3, .7], speed: 1.5, drag: 4.5, fall: -1.2, glow: 0, alpha: .6 }, salt: { colour: [.9, .88, .84], cover: 1, size: [.012, .02], life: [.4, 1], speed: 1.6, drag: 1.2, fall: -7, glow: 0, alpha: .9 },
  fire: { colour: [1, .45, .12], cover: 0, size: [.05, .2], life: [.25, .6], speed: .5, drag: 1.5, fall: 1.8, glow: 5, alpha: .5 }, splash: { colour: [.35, .42, .42], cover: 1, size: [.015, .05], life: [.3, .6], speed: 2, drag: 1, fall: -8, glow: 0, alpha: .5 },
};
const MAX = 320, HOLES = 90, CASES = 24;
interface Bit { k: Kind; age: number; life: number; p: THREE.Vector3; v: THREE.Vector3; light: THREE.Color; seed: number }
interface Case { o: THREE.Object3D; enter: (room: RoomId) => void; v: THREE.Vector3; spin: THREE.Vector3; floor: number; rest: boolean; said: boolean; room: RoomId }

export class Effects {
  group = new THREE.Group(); private bits: Bit[] = []; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private mesh: THREE.Mesh; private geo: THREE.InstancedBufferGeometry; private holes: THREE.InstancedMesh; private hole = 0; private house: House; private cases: Case[] = []; private nextCase = 0; private lampAt = new THREE.Vector3(); private lampDir = new THREE.Vector3(); private lampOn = false; onTinkle: (at: THREE.Vector3, shell: boolean) => void = () => {};
  constructor(house: House) {
    this.house = house; const quad = new THREE.PlaneGeometry(1, 1), g = this.geo = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.setAttribute('normal', quad.attributes.normal); this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); const c = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2); this.c = c; for (const x of [this.a, this.b, c]) x.setUsage(THREE.DynamicDrawUsage); g.setAttribute('place', this.a); g.setAttribute('look', this.b); g.setAttribute('more', c); g.instanceCount = 0;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), place = attribute('place', 'vec4') as N, look = varying(attribute('look', 'vec4')) as N, more = varying(attribute('more', 'vec2')) as N; m.name = 'puffs'; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.vertexNode = Fn(() => { const v = (cameraViewMatrix as N).mul(modelWorldMatrix).mul(vec4(place.xyz, 1)).toVar(); v.xy.addAssign((positionGeometry as N).xy.mul(place.w)); return (cameraProjectionMatrix as N).mul(v); })() as N;
    const st = uv() as N, d = length(st.sub(.5)).mul(2) as N, n = mx_noise_float(vec3(st.mul(2.6).add(more.y.mul(31)), (time as N).mul(.5).add(more.y.mul(17))) as N) as N, soft = smoothstep(1, .15, (d as N).add(n.mul(.4))).mul(look.w) as N; m.colorNode = vec3(look.rgb).mul(soft) as N; (m as N).outputNode = vec4(vec3(look.rgb).mul(soft), soft.mul(more.x)); m.opacityNode = soft; void float; void mix;
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.group.add(this.mesh);
    const disc = new THREE.CircleGeometry(1, 9), hm = new THREE.MeshBasicMaterial({ color: 0x030303, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); this.holes = new THREE.InstancedMesh(disc, hm, HOLES); this.holes.count = 0; this.holes.frustumCulled = false; this.group.add(this.holes); this.group.name = 'effects';
  }
  private c: THREE.InstancedBufferAttribute;
  /** Cartridge cases are real objects, handed over once by the caller, who also lights them. */
  stock(make: () => { o: THREE.Object3D; enter: (room: RoomId) => void }) { for (let i = 0; i < CASES; i++) { const { o, enter } = make(); o.userData.hidden = true; this.cases.push({ o, enter, v: new THREE.Vector3(), spin: new THREE.Vector3(), floor: 0, rest: true, said: true, room: 'hall' }); } }
  lamp(on: boolean, at: THREE.Vector3, dir: THREE.Vector3) { this.lampOn = on; this.lampAt.copy(at); this.lampDir.copy(dir); }
  private lightAt(p: THREE.Vector3, room: RoomId, out: THREE.Color) { this.house.probe(p, room, _probe); out.setRGB(Math.max(0, _probe.r.w), Math.max(0, _probe.g.w), Math.max(0, _probe.b.w)); if (this.lampOn) { const d = _v.copy(p).sub(this.lampAt), l = d.length(), c = d.dot(this.lampDir) / Math.max(l, .01), k = Math.max(0, (c - .9) / .08); if (k > 0) { const e = Math.min(1, k) * 1.4 / Math.max(.5, l * l); out.r += e; out.g += e * .8; out.b += e * .56; } } }
  puff(kind: Puff, at: THREE.Vector3, dir: THREE.Vector3, n: number, spread = .6, scale = 1, room: RoomId = 'hall') { const k = KINDS[kind], light = this.lightAt(at, room, new THREE.Color()); void light; const L = new THREE.Color(); this.lightAt(at, room, L); for (let i = 0; i < n; i++) { if (this.bits.length >= MAX) this.bits.shift(); const v = new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(2 * spread).add(dir).normalize().multiplyScalar(k.speed * scale * (.45 + Math.random() * .8)); this.bits.push({ k, age: 0, life: k.life[0] + Math.random() * (k.life[1] - k.life[0]), p: at.clone(), v, light: L, seed: Math.random() }); } }
  /** A dark hole that stays. Walls only: what moves takes its marks with it. */
  mark(at: THREE.Vector3, normal: THREE.Vector3, r: number) { const i = this.hole++ % HOLES; _q.setFromUnitVectors(_z, normal); _m.compose(_v.copy(at).addScaledVector(normal, .002), _q, _s.setScalar(r * (.85 + Math.random() * .3))); this.holes.setMatrixAt(i, _m); this.holes.count = Math.min(HOLES, this.hole); this.holes.instanceMatrix.needsUpdate = true; }
  eject(at: THREE.Vector3, v: THREE.Vector3, floor: number, room: RoomId, long = 1) { const c = this.cases[this.nextCase++ % Math.max(1, this.cases.length)]; if (!c) return; c.o.userData.hidden = false; c.enter(room); c.o.position.copy(at); c.o.scale.set(long > 1 ? 1.9 : 1, long, long > 1 ? 1.9 : 1); c.v.copy(v); c.spin.set(Math.random() * 30 - 15, Math.random() * 20 - 10, Math.random() * 30 - 15); c.floor = floor; c.rest = c.said = false; c.room = room; }
  clear() { this.bits.length = 0; this.hole = 0; this.holes.count = 0; for (const c of this.cases) { c.o.userData.hidden = true; c.rest = true; } }
  update(dt: number) {
    let n = 0; const A = this.a.array as Float32Array, B = this.b.array as Float32Array, C = this.c.array as Float32Array; this.bits = this.bits.filter((b) => (b.age += dt) < b.life); for (const b of this.bits) { const k = b.k, t = b.age / b.life; b.v.multiplyScalar(Math.exp(-k.drag * dt)); b.v.y += k.fall * dt; b.p.addScaledVector(b.v, dt); const size = k.size[0] + (k.size[1] - k.size[0]) * Math.sqrt(t), a = k.alpha * (1 - t) * Math.min(1, t * 12 + .25); A.set([b.p.x, b.p.y, b.p.z, size * 2], n * 4); for (let j = 0; j < 3; j++) B[n * 4 + j] = k.colour[j] * (k.glow ? k.glow : [b.light.r, b.light.g, b.light.b][j]); B[n * 4 + 3] = a; C[n * 2] = k.cover; C[n * 2 + 1] = b.seed; n++; }
    this.geo.instanceCount = n; this.mesh.visible = n > 0; if (n) { this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true; }
    for (const c of this.cases) { if (c.rest) continue; c.v.y -= 9.81 * dt; c.o.position.addScaledVector(c.v, dt); c.o.rotation.x += c.spin.x * dt; c.o.rotation.z += c.spin.z * dt; if (c.o.position.y < c.floor + .006 && c.v.y < 0) { c.o.position.y = c.floor + .006; if (!c.said) { c.said = true; this.onTinkle(c.o.position, c.o.scale.y > 1); } if (c.v.y > -.7) { c.rest = true; c.o.rotation.set(0, c.o.rotation.y, Math.PI / 2); } c.v.multiplyScalar(.45); c.v.y = Math.abs(c.v.y) * .75; c.spin.multiplyScalar(.6); } }
  }
}
const _probe = newProbe(), _v = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
