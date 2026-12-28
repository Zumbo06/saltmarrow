// Frame order from the design document: shadows, a cheap pass for depth, normals and motion at 67 %, ambient occlusion,
// the lit pass, the lamp beam, temporal upscaling past screen size, and last the body camera itself.
import * as THREE from 'three/webgpu';
import { abs, atan, builtinAOContext, cameraProjectionMatrix, clamp, color, dot, exp, exp2, float, floor, Fn, fract, If, instanceIndex, int, length, Loop, max, mix, mrt, mx_noise_float, normalView, output, pass, perspectiveDepthToViewZ, pow, rtt, sample, screenCoordinate, screenUV, sin, smoothstep, sqrt, step, storage, tan, texture, time, uniform, uniformArray, uv, vec2, vec3, vec4, velocity } from 'three/tsl';
import TAAUNode from 'three/addons/tsl/display/TAAUNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { LENS } from '../data/balance.ts';
import type { Witness } from './witness.ts';

type N = any;
class Upscale extends TAAUNode { factor = 1.25; updateBefore(f: any) { const r = f.renderer, own = r.getDrawingBufferSize, k = this.factor; r.getDrawingBufferSize = function (t: THREE.Vector2) { own.call(r, t); return t.multiplyScalar(k).floor(); }; try { return super.updateBefore(f); } finally { r.getDrawingBufferSize = own; } } }
export interface Drop { x: number; y: number; r: number; kind: 0 | 1 | 2 | 3; age: number } // 1 water, 2 blood, 3 salt or dust

export class Pipeline {
  renderer: THREE.WebGPURenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; lamp: THREE.SpotLight; pipe!: THREE.RenderPipeline; scale = .67; /** everything but the drawing */ blind = false; private passes: N[] = [];
  u = { half: uniform(1), curve: uniform(.7), tx: uniform(1.6), aspect: uniform(16 / 9), rate: uniform(new THREE.Vector3()), shutter: uniform(LENS.rollingShutter), blur: uniform(.5), torn: uniform(0), flash: uniform(0), steam: uniform(0), blood: uniform(0), grain: uniform(1), blocks: uniform(1), fade: uniform(1), dust: uniform(.0011), lampPos: uniform(new THREE.Vector3()), lampDir: uniform(new THREE.Vector3()), lampOn: uniform(1), dt: uniform(.016), dot: uniform(0), exposure: uniform(1), snap: uniform(1), lampMatrix: uniform(new THREE.Matrix4()), whine: uniform(0), dead: uniform(0) };
  drops = Array.from({ length: 20 }, () => new THREE.Vector4(0, 0, 0, 0)); private dropNode = uniformArray(this.drops, 'vec4'); private meter!: N; private meterData!: N; private shadowTex: N = null; ready = false;
  constructor(r: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, lamp: THREE.SpotLight) { this.renderer = r; this.scene = scene; this.camera = camera; this.lamp = lamp; }

  build() {
    const { scene, camera, u } = this, pre = pass(scene, camera, { samples: 0 }) as N; pre.setResolutionScale(this.scale); pre.name = 'prepass'; pre.setMRT(mrt({ output: vec4(normalView.mul(.5).add(.5), 1), velocity }));
    const flat = new THREE.MeshBasicNodeMaterial(); flat.name = 'prepass'; (flat as N).colorNode = color(1); pre.overrideMaterial = flat; pre.transparent = false; pre.getTexture('output').type = THREE.UnsignedByteType; pre.getTexture('velocity').type = THREE.HalfFloatType;
    const depth = pre.getTextureNode('depth') as N, nrm = pre.getTextureNode('output') as N, vel = pre.getTextureNode('velocity') as N;
    const occ = ao(depth, sample((p: N) => nrm.sample(p).xyz.mul(2).sub(1).normalize()) as N, camera) as N; occ.resolutionScale = this.scale * .6; occ.useTemporalFiltering = true; occ.samples.value = 8; occ.radius.value = .45; occ.thickness.value = .6; occ.scale.value = 1.15;
    // every material that is built asks for this shader again, and three would compile it anew each time: a freeze of 0.2 s whenever something new comes into view
    const setup = occ.setup as (b: N) => N; let made: N = null; occ.setup = function (this: N, b: N) { return made ??= setup.call(this, b); };
    // compiling something new in the background must not run these passes: with its settings they would be compiled again as well
    for (const n of [pre, occ]) { const run = n.updateBefore as (f: N) => unknown; n.updateBefore = function (this: N, f: N) { return f.renderer._precompilationState ? false : run.call(this, f); }; }
    const lit = pass(scene, camera, { samples: 0 }) as N; lit.name = 'lit'; lit.setResolutionScale(this.scale); lit.contextNode = builtinAOContext((occ.getTextureNode() as N).sample(screenUV).r); const litColor = lit.getTextureNode() as N, litDepth = lit.getTextureNode('depth') as N;
    // light beam of the chest lamp in dusty air: a short march with the lamp's own shadow map
    const near = uniform(camera.near), far = uniform(camera.far), shadow = texture(this.lampShadow()) as N; this.shadowTex = shadow;
    const inv = uniform(new THREE.Matrix4()).onRenderUpdate(() => camera.projectionMatrixInverse as N) as N, world = uniform(new THREE.Matrix4()).onRenderUpdate(() => camera.matrixWorld as N) as N; void perspectiveDepthToViewZ; void near; void far;
    const beam = Fn(() => {
      const p = uv(), d = litDepth.sample(p).r, clip = vec4(p.x.mul(2).sub(1), p.y.oneMinus().mul(2).sub(1), d, 1), v4 = inv.mul(clip).toVar(), v = v4.xyz.div(v4.w), end = length(v).min(9), dir = world.mul(vec4(v.normalize(), 0)).xyz.toVar(), eye = world.mul(vec4(0, 0, 0, 1)).xyz.toVar();
      const seed = fract(sin(dot(screenCoordinate.xy.add(fract(time.mul(7.13)).mul(91)), vec2(12.9898, 78.233))).mul(43758.5453)), steps = 14, sum = float(0).toVar();
      Loop(steps, ({ i }: N) => { const f = float(i).add(seed).div(steps), q = eye.add(dir.mul(end.mul(f).mul(f))).toVar(), ds = end.mul(f).mul(2 / steps), L = q.sub(u.lampPos).toVar(), r = length(L).toVar(), c = dot(L.div(r), u.lampDir), cone = smoothstep(.90, .985, c); If(cone.greaterThan(.001), () => { const s4 = u.lampMatrix.mul(vec4(q, 1)).toVar(), s = s4.xyz.div(s4.w), open = step(s.z.sub(.0012), shadow.sample(vec2(s.x, s.y.oneMinus())).r), n = mx_noise_float(q.mul(2.1).add(vec3(0, time.mul(-.05), time.mul(.03))) as N).mul(.55).add(.75) as N; sum.addAssign(cone.mul(open).mul(n).mul(ds).div(r.mul(r).add(.16))); }); });
      return vec4(vec3(1, .8, .56).mul(sum.mul(u.dust).mul(u.lampOn)), 1);
    })();
    const beamTex = rtt(beam, null as N, null as N, { type: THREE.HalfFloatType, depthBuffer: false, resolutionScale: this.scale * .5 } as N) as N;
    const fog = Fn(() => { const c = litColor.sample(screenUV).rgb, b = beamTex.sample(screenUV).rgb; return vec4(c.add(b), 1); })(), beauty = rtt(fog, null as N, null as N, { type: THREE.HalfFloatType, depthBuffer: false, resolutionScale: this.scale } as N) as N;
    const up = new Upscale(beauty, litDepth, vel, camera) as N; up.currentFrameWeight = .05; const sharp = up.getTextureNode() as N;
    this.passes = [pre, lit]; this.pipe = new THREE.RenderPipeline(this.renderer); this.pipe.outputColorTransform = false; this.pipe.outputNode = this.lens(up, sharp, vel) as N; this.ready = true;
  }
  private lampShadow(): THREE.Texture { const s = this.lamp.shadow as N; return s.map?.depthTexture ?? blackDepth; }

  /** Exposure and white balance: a grid of samples, eased in time, kept in a small storage buffer. */
  private metering(src: N) {
    this.meterData = new THREE.StorageBufferAttribute(new Float32Array([1, 1, 1, 1]), 4); const s = (storage as N)(this.meterData, 'vec4', 1), u = this.u;
    this.meter = (Fn(() => { const sum = vec3(0).toVar(), logs = float(0).toVar(), lin = float(0).toVar(), W = float(0).toVar(); Loop(160, ({ i }: N) => { const x = float(int(i).mod(16)).add(.5).div(16), y = floor(float(i).div(16)).add(.5).div(10), c = min3(src.sample(vec2(x, y)).level(0).rgb, 24), w = exp(vec2(x.sub(.5), y.sub(.54)).length().mul(-2.6)), l = dot(c, vec3(.2126, .7152, .0722)); logs.addAssign(l.add(.0008).log().mul(w)); lin.addAssign(l.min(3).mul(w)); sum.addAssign(c.div(l.add(.02)).mul(w)); W.addAssign(w); });
      const avg = exp(logs.div(W)).pow(.55).mul(lin.div(W).pow(.45)), want = float(.125).div(avg.add(.004)).clamp(.5, 14), old = s.element(int(0)).toVar(), k = u.snap.max(float(1).sub(exp(u.dt.negate().div(LENS.exposure * .45)))), e = exp(mix(old.w.max(.01).log(), want.log(), k)); const m = sum.div(W), g = m.y.max(.05), wb = vec3(g.div(m.x.max(.05)), 1, g.div(m.z.max(.05))).pow(vec3(.5)).clamp(.6, 1.7), kw = u.snap.max(float(1).sub(exp(u.dt.negate().div(LENS.whiteBalance * .5)))); s.element(int(0)).assign(vec4(mix(old.xyz, wb, kw), e)); }) as N)().compute(1); return s;
  }

  private lens(up: N, src: N, vel: N) {
    const u = this.u, gain = this.metering(src), drops = this.dropNode as N;
    return Fn(() => {
      up.toVar(); // builds the upscaler before its texture is read
      const px = screenCoordinate.xy.toVar(), st = screenUV.toVar(), row = st.y.sub(.5), a = u.aspect;
      // damage to the recording: a torn frame shifts whole bands sideways
      const band = floor(st.y.mul(17).add(floor(time.mul(24)).mul(3.7))), tear = fract(sin(band.mul(91.17)).mul(4375.5)).sub(.5); st.x.addAssign(tear.mul(step(.32, abs(tear))).mul(u.torn).mul(.22));
      // things on the glass bend the picture before the lens does
      const wetBend = vec2(0).toVar(), blood = float(0).toVar(), haze = float(0).toVar(), q = vec2(st.x.sub(.5).mul(a), st.y.sub(.5));
      Loop(20, ({ i }: N) => { const d = drops.element(i); If(abs(d.w).greaterThan(.001), () => { const o = q.sub(d.xy).toVar(), kind = floor(abs(d.w)), life = fract(abs(d.w)), wob = mx_noise_float(vec3(o.mul(30), d.x.mul(40)) as N).mul(.3) as N, r = length(vec2(o.x, o.y.mul(.86))).div(d.z).add(wob), m = smoothstep(1, .72, r).mul(life.mul(1.02).min(1)); If(kind.equal(1), () => { wetBend.addAssign(o.mul(m).mul(-1.7)); }).ElseIf(kind.equal(2), () => { blood.assign(max(blood, m.mul(mix(.72, .96, smoothstep(.3, .95, r))))); }).Else(() => { haze.assign(max(haze, m.mul(.55))); }); }); });
      const runs = mx_noise_float(vec3(q.x.mul(5), q.y.mul(2.2), 3) as N) as N, edge = smoothstep(.35, 1.05, length(q)); blood.assign(max(blood, smoothstep(.62, .2, runs.add(1).mul(.5).add(u.blood.oneMinus().mul(.8)).sub(edge.mul(.32))).mul(u.blood).mul(.85)));
      // fisheye: output radius to view angle to position on the straight render
      const n = vec2(st.x.sub(.5).mul(2), st.y.sub(.5).mul(2).div(a)).add(wetBend), r = length(n).max(1e-4), bendTo = (rr: N) => { const th = mix(atan(rr.mul(tan(u.half))), rr.mul(u.half), u.curve); return tan(th.min(1.45)); };
      const dirn = n.div(r), rowT = row.mul(u.shutter), wob = rowT.mul(u.rate.x), nod = rowT.mul(u.rate.y), rol = rowT.mul(u.rate.z);
      const toUv = (rr: N) => { const t = dirn.mul(bendTo(rr)).toVar(), x = t.x, y = t.y; const s = vec2(x.add(wob.mul(x.mul(x).add(1))).add(rol.mul(y)).add(nod.mul(x.mul(y)).negate()), y.add(nod.mul(y.mul(y).add(1))).sub(rol.mul(x)).add(wob.mul(x.mul(y)))); return vec2(s.x.div(u.tx).mul(.5).add(.5), s.y.div(u.tx).mul(a).mul(.5).add(.5)); };
      const at = toUv(r).toVar(), fringe = r.mul(r).mul(.0032).add(.0006), atR = toUv(r.mul(fringe.add(1))), atB = toUv(r.mul(float(1).sub(fringe)));
      const g4 = gain.element(int(0)), expo = g4.w.mul(u.exposure).toVar(), dark = smoothstep(2.2, 11, expo);
      // shutter blur along the motion of the picture: long exposures in dark rooms
      const mv = vel.sample(at).xy.mul(vec2(-.5, .5)).toVar(), open = u.blur.mul(mix(.45, 1.15, dark)), len = length(mv.mul(vec2(a, 1))), v = mv.mul(open).mul(float(.06).div(len.max(.06)).min(1)), jit = fract(sin(dot(px.add(fract(time.mul(3.7)).mul(37)), vec2(12.9898, 78.233))).mul(43758.5453)); const c = vec3(0).toVar(), taps = 7;
      Loop(taps, ({ i }: N) => { const o = v.mul(float(i).add(jit).div(taps).sub(.5)); c.addAssign(vec3(src.sample(atR.add(o)).level(0).r, src.sample(at.add(o)).level(0).g, src.sample(atB.add(o)).level(0).b)); }); c.divAssign(taps);
      const e = vec2(1).div(vec2(src.size(int(0)))), near4 = src.sample(at.add(vec2(e.x, 0))).level(0).rgb.add(src.sample(at.sub(vec2(e.x, 0))).level(0).rgb).add(src.sample(at.add(vec2(0, e.y))).level(0).rgb).add(src.sample(at.sub(vec2(0, e.y))).level(0).rgb).mul(.25), still = smoothstep(.012, .001, len); c.assign(max(c.add(c.sub(near4).clamp(-.35, .35).mul(still).mul(.55)), 0));
      // starved bitrate: dark, fast parts fall apart into blocks
      const cell = float(12), bc = floor(px.div(cell)).add(.5).mul(cell), blk = smoothstep(.010, .045, len).mul(mix(.25, 1, dark)).mul(u.blocks).mul(.8), bl = src.sample(at.add(bc.sub(px).div(vec2(src.size(int(0)))).mul(1.1))).level(0).rgb; c.assign(mix(c, bl, blk.mul(step(.35, fract(sin(dot(floor(px.div(cell)), vec2(41.3, 289.1)).add(floor(time.mul(15)))).mul(9973))))));
      const fogged = mx_noise_float(vec3(q.mul(2.6), time.mul(.08)) as N).mul(.3).add(.8).mul(u.steam).clamp(0, 1) as N; c.assign(mix(c, vec3(dot(c, vec3(.33))).add(.03), max(fogged.mul(.8), haze))); c.mulAssign(mix(vec3(1), vec3(.42, .012, .008), blood)); c.mulAssign(blood.mul(.4).oneMinus());
      // small sensor: exposure, balance, hard white, crushed colour, noise
      const vig = float(1).sub(smoothstep(.55, 1.32, r).mul(.42)); c.mulAssign(expo.mul(vig)); c.mulAssign(g4.xyz); c.addAssign(u.flash.mul(vec3(1, .93, .8))); const l0 = dot(c, vec3(.2126, .7152, .0722)); c.assign(mix(vec3(l0), c, .9)); const t = float(1).sub(exp(c.mul(-1.55))).div(.90).toVar(), s = pow(clamp(t, 0, 1), vec3(1 / 2.2)).toVar(); s.assign(mix(s, s.mul(s).mul(float(3).sub(s.mul(2))), .32));
      const g0 = fract(sin(dot(floor(px.div(1.35)).add(fract(time.mul(1.37)).mul(113)), vec2(12.9898, 78.233))).mul(43758.5453)), g1 = fract(sin(dot(floor(px.div(2.7)).add(fract(time.mul(2.11)).mul(71)), vec2(39.346, 11.135))).mul(24634.63)); const iso = mix(.018, .085, dark).mul(u.grain), lum = dot(s, vec3(.33)); s.addAssign(vec3(g0.sub(.5), g0.mul(.6).add(g1.mul(.4)).sub(.5), g1.sub(.5)).mul(iso).mul(float(1.15).sub(lum))); s.assign(s.mul(.985).add(vec3(.010, .011, .013)));
      s.assign(mix(s, vec3(dot(s, vec3(.33))), u.dead.mul(.75))); const reticle = smoothstep(2.6, 1.6, length(px.sub(vec2(.5).mul(px.div(screenUV))))); s.assign(mix(s, vec3(.95), reticle.mul(u.dot).mul(.7))); return vec4(s.mul(u.fade), 1);
    })();
  }

  get aspect() { const s = this.renderer.domElement; return s.width / s.height; }
  /** Share of the screen resolution that is really drawn; the upscaler fills in the rest. */
  resolution(scale: number) { if (Math.abs(scale - this.scale) < .001) return; this.scale = scale; if (this.ready) { this.pipe.dispose?.(); this.ready = false; } }
  private known = new Set<string>(); private met = new WeakSet<THREE.Object3D>(); /** New things are drawn once their shaders are compiled. */ patient = false;
  /** Finds what is new in the scene and compiles its shaders in the background. Until that is done it stays out of the picture:
   *  drawing it at once would stop the game for as long as the compiling takes, up to 0.7 s on the first visit. */
  async arrivals() {
    if (!this.ready) this.build(); const fresh: THREE.Mesh[] = [];
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || this.met.has(m) || !m.material || !m.geometry.attributes.position) return; this.met.add(m); const mats = Array.isArray(m.material) ? m.material : [m.material], kind = m as N, shape = Object.entries(m.geometry.attributes).map(([n, a]) => `${n}${a.itemSize}${(a as N).array?.constructor.name}${a.normalized}`).sort().join() + [!!kind.isSkinnedMesh, !!kind.isInstancedMesh, !!kind.isBatchedMesh, Object.keys(m.geometry.morphAttributes).length, !!m.geometry.index].join(), keys = mats.map((x) => x.uuid + shape); if (keys.some((k) => !this.known.has(k))) { keys.forEach((k) => this.known.add(k)); fresh.push(m); } });
    if (!fresh.length) return; const r = this.renderer as N, was = fresh.map((m) => m.layers.mask), bag = new THREE.Object3D(); bag.children = fresh; const jobs: Promise<void>[] = [];
    for (const p of this.passes) {
      const s = this.scene, old = { over: s.overrideMaterial, see: r.transparent, to: r.getRenderTarget(), mrt: r.getMRT(), node: r.contextNode }, look = fresh.map((m) => [m.visible, m.frustumCulled] as const); p._setupRenderTarget(r); r.getDrawingBufferSize(_size); p.setSize(_size.x, _size.y);
      s.overrideMaterial = p.overrideMaterial; r.transparent = p.transparent; r.setRenderTarget(p.renderTarget); r.setMRT(p._mrt); if (p.contextNode) r.contextNode = p._getContextNode(r); for (const m of fresh) { m.visible = true; m.frustumCulled = false; }
      jobs.push(r.compileAsync(bag, this.camera, s)); // the list of what to compile is complete when this returns, so everything can go back at once
      fresh.forEach((m, i) => { [m.visible, m.frustumCulled] = look[i]; }); s.overrideMaterial = old.over; r.transparent = old.see; r.setRenderTarget(old.to); r.setMRT(old.mrt); r.contextNode = old.node;
    }
    for (const m of fresh) m.layers.mask = 0; try { await Promise.all(jobs); } finally { fresh.forEach((m, i) => { m.layers.mask = was[i]; }); }
  }
  render(w: Witness, dt: number) {
    if (!this.ready) this.build(); const u = this.u, r = this.renderer, s = r.domElement, a = s.width / s.height, L = w.lens(a), m = (this.lamp.shadow as N).map?.depthTexture; if (m && this.shadowTex.value !== m) this.shadowTex.value = m;
    u.half.value = L.h; u.curve.value = L.c; u.tx.value = L.tx; u.aspect.value = a; (u.rate.value as THREE.Vector3).copy(w.rate); u.dt.value = Math.min(dt, .1); this.lamp.updateMatrixWorld(); this.lamp.target.updateMatrixWorld(); (u.lampPos.value as THREE.Vector3).setFromMatrixPosition(this.lamp.matrixWorld); (u.lampDir.value as THREE.Vector3).setFromMatrixPosition(this.lamp.target.matrixWorld).sub(u.lampPos.value as THREE.Vector3).normalize(); u.lampOn.value = this.lamp.visible ? this.lamp.intensity : 0; (u.lampMatrix.value as THREE.Matrix4).copy(this.lamp.shadow.matrix);
    if (this.blind) return; if (this.patient) void this.arrivals(); this.pipe.render(); r.compute(this.meter); u.snap.value = 0;
  }
}
const _size = new THREE.Vector2(); const min3 = (c: N, m: number) => c.max(0).min(m); const blackDepth = new THREE.DepthTexture(1, 1); void cameraProjectionMatrix; void exp2; void instanceIndex; void output; void pow; void sqrt;
