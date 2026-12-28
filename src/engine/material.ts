// The materials of the game. Static rooms read baked light (two sets that are added: storm and gas); everything that
// moves reads the same light from probes. One material serves the whole house: per-room data is swapped per object.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cross, dot, float, Fn, If, max, mix, mx_noise_float, normalView, normalWorld, positionView, positionWorld, positionViewDirection, reflect, select, smoothstep, step, texture, time, uniform, uv, varying, vec2, vec3, vec4, cameraViewMatrix, normalWorldGeometry, atan, acos, exp2, abs, sin, fract, floor } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { DECAL, LAYER } from '../data/materials.ts';

type N = any; // TSL nodes carry their type in the graph, not in TypeScript
export interface RoomData { index: number; light: THREE.Texture; storm: number; gas: number; hot: number; min: THREE.Vector3; max: THREE.Vector3; /** 0..1 rain that falls on its floor */ wet: number; /** seen through the front door from outside: 1 shows only in the doorway, -1 only around it */ gate: number }
export interface ProbeData { r: THREE.Vector4; g: THREE.Vector4; b: THREE.Vector4 }
export interface Shared { color: THREE.Texture; normal: THREE.Texture; atlas: THREE.Texture; reflections: THREE.Texture; blank: THREE.Texture }

export const flash = uniform(0); // lightning, added to the storm set
/** The light from outside was baked for a storm by day. This much of it is left at night; lightning is as bright as ever. */
export const NIGHT = .17;
/** What the storm set is multiplied with at this moment. */
export const weather = () => NIGHT + (flash.value as number) * 14;
const roomOf = (o: any): RoomData => o.userData.room;
const perRoom = {
  storm: uniform(0).onObjectUpdate(({ object }: any) => roomOf(object).storm), gas: uniform(0).onObjectUpdate(({ object }: any) => roomOf(object).gas), hot: uniform(0).onObjectUpdate(({ object }: any) => roomOf(object).hot), index: uniform(0).onObjectUpdate(({ object }: any) => roomOf(object).index),
  min: uniform(new THREE.Vector3()).onObjectUpdate(({ object }: any) => roomOf(object).min), max: uniform(new THREE.Vector3()).onObjectUpdate(({ object }: any) => roomOf(object).max), wet: uniform(0).onObjectUpdate(({ object }: any) => roomOf(object).wet),
};
const probe = { r: uniform(new THREE.Vector4()).onObjectUpdate(({ object }: any) => object.userData.probe.r), g: uniform(new THREE.Vector4()).onObjectUpdate(({ object }: any) => object.userData.probe.g), b: uniform(new THREE.Vector4()).onObjectUpdate(({ object }: any) => object.userData.probe.b) };
const storm = perRoom.storm.mul(flash.mul(14).add(NIGHT)) as N;
/** Where the camera is. Kept apart from three's own, which is the lamp while shadows are drawn. */
export const eye = uniform(new THREE.Vector3());
/** The hall reaches further out than the front of the house as it is modelled. From the forecourt it may therefore only be seen
 *  through the doorway, and the pieces of front wall that stand in it only around the doorway. */
export const DOORWAY = { x: 7, half: 1.05, top: 3.32, z: 10.3 } as const;
export const doorway = () => { const g = uniform(0).onObjectUpdate(({ object }: any) => object.userData.room?.gate ?? 0) as N; return Fn(() => { const d = positionWorld.sub(eye).toVar() as N, p = eye.xy.add(d.xy.mul(float(DOORWAY.z).sub(eye.z).div(d.z.min(-1e-4)))) as N, hit = abs(p.x.sub(DOORWAY.x)).lessThan(DOORWAY.half).and(p.y.greaterThan(-.1)).and(p.y.lessThan(DOORWAY.top)); return select(hit, g.greaterThan(-.5), g.lessThan(.5)); })() as N; };

const luma = (c: N) => dot(c, vec3(.2126, .7152, .0722));
/** Box-projected lookup in the room's reflection panorama, blurred by roughness and scaled to the light at this spot. */
const reflection = (map: THREE.Texture, irr: N, rough: N, n: N) => Fn(() => {
  const V = positionWorld.sub(cameraPosition).normalize(), R = reflect(V, n).toVar(), inv = vec3(1).div(R.add(vec3(1e-5))), a = perRoom.max.sub(positionWorld).mul(inv), b = perRoom.min.sub(positionWorld).mul(inv), t = max(a, b), d = t.x.min(t.y).min(t.z).max(.05), c = perRoom.min.add(perRoom.max).mul(.5), D = positionWorld.add(R.mul(d)).sub(vec3(c.x, perRoom.min.y.add(1.4), c.z)).normalize();
  const st = vec2(atan(D.z, D.x).div(Math.PI * 2).add(.5), acos(D.y.clamp(-1, 1)).div(Math.PI)), lod = rough.sqrt().mul(5.4), A = (texture(map, st) as N).depth(perRoom.index.mul(2)).level(lod).rgb, B = (texture(map, st) as N).depth(perRoom.index.mul(2).add(1)).level(lod).rgb, rad = A.mul(storm).add(B.mul(perRoom.gas)).toVar();
  return rad.mul(mix(float(1), luma(irr).div(luma(rad).add(.004)).clamp(.12, 2.5), .6));
})();
class BakedLight extends THREE.LightingNode {
  static get type() { return 'BakedLight'; }
  irr: N; rad: N; constructor(irr: N, rad: N) { super(); this.irr = irr; this.rad = rad; }
  setup(b: any) { const i = this.irr.toVar(); b.context.irradiance.addAssign(i.mul(Math.PI)); if (this.rad) b.context.radiance.addAssign(this.rad); return undefined as any; }
}
/** Irradiance over pi from the probe around a moving object, for a world normal. */
const probeLight = (n: N) => vec3(dot(probe.r, vec4(n, 1)), dot(probe.g, vec4(n, 1)), dot(probe.b, vec4(n, 1))).max(vec3(probe.r.w, probe.g.w, probe.b.w).mul(.12));
/** Tangent frame from screen derivatives, so no tangents have to be stored. */
const bump = (tn: N, st: N, strength: N, green = 1) => Fn(() => { const N0 = normalView, p = positionView, dx = p.dFdx(), dy = p.dFdy(), ux = st.dFdx(), uy = st.dFdy(), px = cross(dy, N0), py = cross(N0, dx), T = px.mul(ux.x).add(py.mul(uy.x)), B = px.mul(ux.y).add(py.mul(uy.y)), s = max(dot(T, T), dot(B, B)).max(1e-12).inverseSqrt(), xy = tn.xy.mul(2).sub(1).mul(vec2(1, green)).mul(strength), z = float(1).sub(dot(xy, xy)).max(0).sqrt(); return T.mul(xy.x.mul(s)).add(B.mul(xy.y.mul(s))).add(N0.mul(z)).normalize(); })();

/** Rings where drops fall into the film of water on the ground: two sizes of them, each cell with a rhythm of its own. */
const ripples = (n: N, k: N) => Fn(() => { const out = n.toVar(); If(k.greaterThan(.05), () => { const q = positionWorld.xz, sum = vec2(0).toVar(); for (const [size, rate, o] of [[.23, 1.5, 0], [.15, 2.1, 7]]) { const p = q.div(size).add(o * .37), c = floor(p), h = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))).mul(43758.5453)), t = fract(time.mul(rate).add(h.x.mul(9.7).add(h.y.mul(3.1)))), d = fract(p).sub(vec2(.5).add(h.sub(.5).mul(.4))), r = d.length().max(.001), ring = sin(r.sub(t.mul(.42)).mul(52)).mul(smoothstep(.09, 0, abs(r.sub(t.mul(.42))))).mul(t.oneMinus()); sum.addAssign(d.div(r).mul(ring)); } out.assign(out.add(cameraViewMatrix.mul(vec4(sum.x, 0, sum.y, 0)).xyz.mul(k).mul(.3)).normalize()); }); return out; })() as N;
export class HouseMaterial extends THREE.MeshStandardNodeMaterial {
  private baked: BakedLight;
  /** `moving` objects take their light from probes instead of the baked vertices and lightmaps. */
  constructor(s: Shared, moving = false) {
    super(); this.name = moving ? 'props' : 'house'; this.maskNode = doorway();
    const maps = attribute('maps', 'vec4') as N, code = maps.z.mul(65535).add(.5).floor().toVar(), flat = (n: N) => { const v = varying(n) as N; v.setInterpolation('flat', 'either'); return v; };
    const mode = flat(code.div(1024).floor().mod(2)), emit = flat(code.div(64).floor().mod(16)), layer = flat(code.mod(64)), tint = varying(attribute('tint', 'vec4')) as N, st = uv() as N, wetness = tint.a;
    const isDecal = layer.equal(DECAL), metal = layer.equal(LAYER.brass).or(layer.equal(LAYER.silver));
    const tile = select(isDecal, float(0), layer) as N; const pick = Fn(() => { const c = (texture(s.color, st) as N).depth(tile).toVar(), d = texture(s.atlas, st).toVar() as N; return select(isDecal, vec4(d.rgb, .72), c); })().toVar() as N;
    const dirt = mx_noise_float(positionWorld.mul(.55) as N).mul(.5).add(.5) as N, flatUp = smoothstep(.7, .95, normalWorldGeometry.y) as N, pour = (moving ? float(0) : perRoom.wet) as N, wet = max(wetness.mul(smoothstep(.62, .3, dirt)), pour.mul(flatUp.mul(smoothstep(.75, .35, dirt).mul(.55).add(.4)).add(.25)).mul(isDecal.select(0, 1))).toVar() as N;
    const base = pick.rgb.mul(tint.rgb.mul(2)).mul(dirt.mul(.24).add(.86)).mul(wet.mul(.42).oneMinus()), lamp = emit.greaterThan(.5);
    this.colorNode = vec4((select as N)(lamp, base.mul(.18), base), 1) as N;
    this.opacityNode = select(isDecal, texture(s.atlas, st).a, float(1)) as N; this.alphaTest = .5;
    this.roughnessNode = mix(pick.a, float(.07), wet.mul(flatUp.mul(.35).add(.6))).max(.05); this.metalnessNode = select(metal, float(1), select(layer.equal(LAYER.iron), float(.5), float(0)));
    const nt = (texture(s.normal, st) as N).depth(tile); this.normalNode = select(isDecal, normalView, ripples(bump(nt, st, wet.mul(flatUp).mul(.8).oneMinus()), pour.mul(flatUp)));
    const lightTex = texture(s.blank, maps.xy) as N; const swap = (i: number) => { const t = texture(s.blank, varying(maps.xy)) as N; t.onObjectUpdate(function (this: any, { object }: any) { this.value = roomOf(object).light; }); return t.depth(i).rgb; }; void lightTex;
    let irr: N; if (moving) irr = probeLight(normalWorld); else { const va = lit('litA'), vb = lit('litB'); irr = mix(va, swap(0), mode).mul(storm).add(mix(vb, swap(1), mode).mul(perRoom.gas)); }
    const I = irr.toVar(); this.baked = new BakedLight(I, reflection(s.reflections, I, this.roughnessNode, normalWorld));
    const rain = Fn(() => { const p = positionWorld, u = p.x.add(p.z).mul(9), k = floor(u), h = fract(sin(k.mul(91.7)).mul(4375.5)), run = smoothstep(.35, 0, abs(fract(u).sub(.5))).mul(smoothstep(.0, .9, fract(p.y.mul(.6).add(time.mul(h.mul(.5).add(.15))).add(h.mul(9))))), fog = mx_noise_float(vec3(p.x.mul(1.4), p.y.mul(2.2), p.z.mul(1.4)) as N).mul(.35).add(.75) as N; return vec3(.36, .52, .74).mul(fog.add(run.mul(.55))).mul(.5); })();
    const glow = tint.rgb.mul(2); this.emissiveNode = (select as N)(emit.equal(1), glow.mul((moving ? vec3(7, 5.2, 2.95) : mix(vec3(7, 5.2, 2.95), vec3(.62, .34, .115), perRoom.wet /* lanterns and lit windows in the open: a dark picture would burn them out */)) as N).mul(perRoom.gas), select(emit.equal(2), rain.mul(tint.rgb.mul(2)).mul(storm).mul(.3), select(emit.equal(3), glow.mul(4), select(emit.equal(4), glow.mul(vec3(1, .55, .3)).mul(perRoom.hot).mul(.8), vec3(0))))) as N;
  }
  setupLightMap() { return this.baked as any; }
}
const own = (k: string, d: number) => uniform(d).onObjectUpdate(({ object }: any) => object.userData[k] ?? d) as N;
const lit = (a: string) => { const v = attribute(a, 'vec4') as N; return varying(v.rgb.mul(exp2(v.a.mul(16).sub(12)))) as N; };
/** A finished model with its own textures. Baked light where it stands still, probe light as far as a part has moved.
 * `true` is for what always moves, `fixed` for what never does. */
export class SetMaterial extends THREE.MeshStandardNodeMaterial {
  readonly baked: boolean; private light: BakedLight;
  constructor(m: { color: THREE.Texture; normal: THREE.Texture | null; orm: THREE.Texture | null }, reflections: THREE.Texture, moving: boolean | 'fixed' = false) {
    super(); this.name = 'set'; this.maskNode = doorway(); this.baked = moving !== true; const st = uv() as N, orm = (m.orm ? texture(m.orm, st).rgb : vec3(1, .32, 0)).toVar() as N; this.colorNode = vec4(texture(m.color, st).rgb, 1) as N; this.roughnessNode = orm.g.max(.05); this.metalnessNode = orm.b; if (m.normal) this.normalNode = bump(texture(m.normal, st), st, float(1), -1);
    const here = () => lit('litA').mul(storm).add(lit('litB').mul(perRoom.gas)), I = ((moving === true ? probeLight(normalWorld) : moving ? here() : mix(here(), probeLight(normalWorld), own('moved', 0))) as N).mul(orm.r).toVar(); this.light = new BakedLight(I, reflection(reflections, I, this.roughnessNode, normalWorld));
  }
  setupLightMap() { return this.light as any; }
}
/** Glass of dials, cases and bottles: only what it mirrors, laid over what stands behind it. */
export function glassMaterial(reflections: THREE.Texture) { const m = new ActorMaterial(reflections, { color: 0, roughness: .05, metalness: 0, transparent: true, depthWrite: false, opacity: .1 }); m.name = 'glass'; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m; }
export type Glow = 'gas' | 'always' | 'hot' | 'sky' | 'switch';
/** Parts of models that shine by themselves: lamps with the gas, embers with the fire, panes with the storm outside, and plates that are switched. */
export function glowMaterial(kind: Glow, c: THREE.Color, map: THREE.Texture | null) {
  const m = new THREE.MeshBasicNodeMaterial(), tint = uniform(c.clone()) as N, pic = map ? texture(map, uv() as N).rgb : vec3(1), flicker = mx_noise_float(vec3(positionWorld.x.mul(3), positionWorld.y.mul(3), time.mul(2.6)) as N).mul(.35).add(.9) as N;
  const k: N = kind === 'gas' ? perRoom.gas.mul(6).add(.03) : kind === 'hot' ? perRoom.hot.mul(flicker).mul(5).add(.004) : kind === 'sky' ? storm.mul(.2) : kind === 'switch' ? float(1.6) : float(2.2); m.colorNode = vec4(tint.mul(pic).mul(k).mul(own('glow', 1)), 1) as N; m.maskNode = doorway(); m.name = kind; return m;
}
/** Adds probe light and room reflections to a material that has its own textures (creatures, guns, hands). */
export class ActorMaterial extends THREE.MeshStandardNodeMaterial {
  private refl: THREE.Texture; constructor(refl: THREE.Texture, p: THREE.MeshStandardMaterialParameters = {}) { super(p as any); this.refl = refl; this.maskNode = doorway(); }
  setupLightMap() { const I = probeLight(normalWorld).toVar(); return new BakedLight(I, reflection(this.refl, I, (THREE as any).TSL.materialRoughness, normalWorld)) as any; }
}
void If; void positionViewDirection; void cameraViewMatrix; void step; export type { Node };
