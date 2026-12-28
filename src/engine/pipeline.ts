// Frame order from the design document: shadows, a cheap pass for depth, normals and motion, ambient occlusion, the lit pass,
// the lamp beam, temporal upscaling past screen size, and last the camera itself with the rain in front of it.
import * as THREE from 'three/webgpu';
import { abs, atan, builtinAOContext, cameraProjectionMatrix, clamp, color, cos, dot, exp, exp2, float, floor, Fn, fract, If, instanceIndex, int, length, Loop, max, mix, mrt, mx_noise_float, normalView, output, pass, perspectiveDepthToViewZ, positionView, pow, rtt, sample, screenCoordinate, screenUV, sin, smoothstep, sqrt, step, storage, tan, texture, time, uniform, uniformArray, uv, vec2, vec3, vec4, velocity } from 'three/tsl';
import TAAUNode from 'three/addons/tsl/display/TAAUNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { LENS } from '../data/balance.ts';
import { HAZE } from './outside.ts';
import type { Witness } from './witness.ts';

type N = any;
/** 0..1..0 across every line of the tape. */ const cosLine = (y: N, line: N): N => cos(y.div(line).mul(Math.PI * 2)).mul(.5).add(.5);
/** The lens stretches the middle of the picture, so more points than the screen has are worked out there. */
class Upscale extends TAAUNode { factor = 1.45; updateBefore(f: any) { const r = f.renderer, own = r.getDrawingBufferSize, k = this.factor; r.getDrawingBufferSize = function (t: THREE.Vector2) { own.call(r, t); return t.multiplyScalar(k).floor(); }; try { return super.updateBefore(f); } finally { r.getDrawingBufferSize = own; } } }
export interface Drop { x: number; y: number; r: number; kind: 0 | 1 | 2 | 3; age: number } // 1 water, 2 blood, 3 salt or dust

export class Pipeline {
  renderer: THREE.WebGPURenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; lamp: THREE.SpotLight; pipe!: THREE.RenderPipeline; scale = 1; /** everything but the drawing */ blind = false; private passes: N[] = []; private sized: ((scale: number) => void)[] = [];
  u = { half: uniform(1), curve: uniform(.7), tx: uniform(1.6), aspect: uniform(16 / 9), rate: uniform(new THREE.Vector3()), shutter: uniform(LENS.rollingShutter), torn: uniform(0), flash: uniform(0), steam: uniform(0), blood: uniform(0), /** 0..1 what the small camera itself does: noise, colour fringes, smeared motion */ wear: uniform(.25), /** 0..1 old video cassette: soft colour that runs to the side, lines, streaks */ tape: uniform(.5), /** 1 lets the tape slip now and then */ jumps: uniform(1), /** 0..1 how dark the corners of a round lens are */ rim: uniform(0), /** height of one line of the tape in points of the screen */ line: uniform(3), /** 0..1 */ rain: uniform(0), /** 0..1 how much darker than usual the camera leaves the picture */ night: uniform(0), /** what lights the drops besides lamp and lanterns */ sky: uniform(new THREE.Vector3()), /** 0..1 strength of the outlines around things that can be used */ hints: uniform(0), fade: uniform(1), dust: uniform(.0011), lampPos: uniform(new THREE.Vector3()), lampDir: uniform(new THREE.Vector3()), lampOn: uniform(1), dt: uniform(.016), dot: uniform(0), exposure: uniform(1), snap: uniform(1), lampMatrix: uniform(new THREE.Matrix4()), whine: uniform(0), dead: uniform(0) };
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
    const inv = uniform(new THREE.Matrix4()).onRenderUpdate(() => camera.projectionMatrixInverse as N) as N, world = uniform(new THREE.Matrix4()).onRenderUpdate(() => camera.matrixWorld as N) as N; 
    const beam = Fn(() => {
      const p = uv(), d = litDepth.sample(p).r, clip = vec4(p.x.mul(2).sub(1), p.y.oneMinus().mul(2).sub(1), d, 1), v4 = inv.mul(clip).toVar(), v = v4.xyz.div(v4.w), end = length(v).min(9), dir = world.mul(vec4(v.normalize(), 0)).xyz.toVar(), eye = world.mul(vec4(0, 0, 0, 1)).xyz.toVar();
      const seed = fract(sin(dot(screenCoordinate.xy.add(fract(time.mul(7.13)).mul(91)), vec2(12.9898, 78.233))).mul(43758.5453)), steps = 14, sum = float(0).toVar();
      Loop(steps, ({ i }: N) => { const f = float(i).add(seed).div(steps), q = eye.add(dir.mul(end.mul(f).mul(f))).toVar(), ds = end.mul(f).mul(2 / steps), L = q.sub(u.lampPos).toVar(), r = length(L).toVar(), c = dot(L.div(r), u.lampDir), cone = smoothstep(.90, .985, c); If(cone.greaterThan(.001), () => { const s4 = u.lampMatrix.mul(vec4(q, 1)).toVar(), s = s4.xyz.div(s4.w), open = step(s.z.sub(.0012), shadow.sample(vec2(s.x, s.y.oneMinus())).r), n = mx_noise_float(q.mul(2.1).add(vec3(0, time.mul(-.05), time.mul(.03))) as N).mul(.55).add(.75) as N; sum.addAssign(cone.mul(open).mul(n).mul(ds).div(r.mul(r).add(.16))); }); });
      return vec4(vec3(1, .8, .56).mul(sum.mul(u.dust).mul(u.lampOn)), 1);
    })();
    // things that can be used, drawn flat into a small picture of their own; the lens draws a line around them
    const mark = pass(scene, camera, { samples: 0 }) as N, only = new THREE.Layers(), flag = new THREE.MeshBasicNodeMaterial(), behind = texture(lit.renderTarget.depthTexture) as N; only.set(HINT); mark.name = 'hints'; mark.setLayers(only); mark.setResolutionScale(this.scale); mark.transparent = false; mark.getTexture('output').type = THREE.UnsignedByteType; flag.name = 'hints'; mark.overrideMaterial = flag;
    { const z = perspectiveDepthToViewZ(behind.sample(screenUV).r, near, far) as N, own = uniform(0).onObjectUpdate(({ object }: N) => object.userData.hint ?? 0) as N; (flag as N).colorNode = vec4(own, 0, 0, 1); (flag as N).maskNode = positionView.z.greaterThan(z.sub(z.abs().mul(.012).add(.012))).or(z.greaterThan(-.8)) /* her own arms and gun do not cut into the outline */; }
    { const run = mark.updateBefore as (f: N) => unknown; mark.updateBefore = function (this: N, f: N) { return f.renderer._precompilationState || (u.hints.value as number) < .001 ? false : run.call(this, f); }; }
    const beamTex = rtt(beam, null as N, null as N, { type: THREE.HalfFloatType, depthBuffer: false, resolutionScale: this.scale * .5 } as N) as N;
    const fog = Fn(() => { const c = litColor.sample(screenUV).rgb, b = beamTex.sample(screenUV).rgb; return vec4(c.add(b), 1); })(), beauty = rtt(fog, null as N, null as N, { type: THREE.HalfFloatType, depthBuffer: false, resolutionScale: this.scale } as N) as N;
    const up = new Upscale(beauty, litDepth, vel, camera) as N; up.currentFrameWeight = .05; const sharp = up.getTextureNode() as N;
    this.sized = [(s) => pre.setResolutionScale(s), (s) => lit.setResolutionScale(s), (s) => mark.setResolutionScale(s), (s) => { occ.resolutionScale = s * .6; }, (s) => beamTex.setResolutionScale(s * .5), (s) => beauty.setResolutionScale(s)];
    this.passes = [pre, lit]; this.pipe = new THREE.RenderPipeline(this.renderer); this.pipe.outputColorTransform = false; this.pipe.outputNode = this.lens(up, sharp, vel, { depth: litDepth, normal: nrm, inv, world, mark: mark.getTextureNode() }) as N; this.ready = true;
  }
  private lampShadow(): THREE.Texture { const s = this.lamp.shadow as N; return s.map?.depthTexture ?? blackDepth; }

  /** Exposure and white balance: a grid of samples, eased in time, kept in a small storage buffer. */
  private metering(src: N) {
    this.meterData = new THREE.StorageBufferAttribute(new Float32Array([1, 1, 1, 1]), 4); const s = (storage as N)(this.meterData, 'vec4', 1), u = this.u;
    this.meter = (Fn(() => { const sum = vec3(0).toVar(), logs = float(0).toVar(), lin = float(0).toVar(), W = float(0).toVar(); Loop(160, ({ i }: N) => { const x = float(int(i).mod(16)).add(.5).div(16), y = floor(float(i).div(16)).add(.5).div(10), c = min3(src.sample(vec2(x, y)).level(0).rgb, 24), w = exp(vec2(x.sub(.5), y.sub(.54)).length().mul(-2.6)), l = dot(c, vec3(.2126, .7152, .0722)); logs.addAssign(l.add(.0008).log().mul(w)); lin.addAssign(l.min(3).mul(w)); sum.addAssign(c.div(l.add(.02)).mul(w)); W.addAssign(w); });
      const avg = exp(logs.div(W)).pow(.55).mul(lin.div(W).pow(.45)), want = float(.125).mul(u.night.oneMinus()).div(avg.add(.004)).clamp(.5, 14), old = s.element(int(0)).toVar(), k = u.snap.max(float(1).sub(exp(u.dt.negate().div(LENS.exposure * .45)))), e = exp(mix(old.w.max(.01).log(), want.log(), k)); const m = sum.div(W), g = m.y.max(.05), wb = vec3(g.div(m.x.max(.05)), 1, g.div(m.z.max(.05))).pow(vec3(.5)).clamp(.6, 1.7), kw = u.snap.max(float(1).sub(exp(u.dt.negate().div(LENS.whiteBalance * .5)))); s.element(int(0)).assign(vec4(mix(old.xyz, wb, kw), e)); }) as N)().compute(1); return s;
  }

  private lens(up: N, src: N, vel: N, s3: { depth: N; normal: N; inv: N; world: N; mark: N }) {
    const u = this.u, gain = this.metering(src), drops = this.dropNode as N;
    return Fn(() => {
      up.toVar(); // builds the upscaler before its texture is read
      const px = screenCoordinate.xy.toVar(), st = screenUV.toVar(), row = st.y.sub(.5), a = u.aspect;
      // damage to the recording: a torn frame shifts whole bands sideways
      const band = floor(st.y.mul(17).add(floor(time.mul(24)).mul(3.7))), tear = fract(sin(band.mul(91.17)).mul(4375.5)).sub(.5); st.x.addAssign(tear.mul(step(.32, abs(tear))).mul(u.torn).mul(.22));
      // the tape: every line sits a little beside the one above, the head jumps at the lower edge, and now and then a band of lines slips
      const T = u.tape, tick = floor(time.mul(30)), hash = (v: N) => fract(sin(dot(v, vec2(12.9898, 78.233))).mul(43758.5453)) as N, lineNo = floor(px.y.div(u.line)).toVar(), turn = time.mul(.14), slip = smoothstep(.028, 0, abs(st.y.sub(fract(turn).mul(1.3).sub(.15)))).mul(step(.78, hash(vec2(floor(turn), 3.1)))).mul(u.jumps).toVar(), head = smoothstep(.986, 1, st.y).toVar(), wild = hash(vec2(lineNo, tick)).sub(.5).toVar();
      st.x.addAssign(wild.mul(.0011).add(sin(st.y.mul(11).add(time.mul(1.7))).mul(.0007)).add(wild.mul(slip).mul(.012)).add(slip.mul(.004)).add(head.mul(wild.mul(.03).add(.018))).mul(T));
      // things on the glass bend the picture before the lens does
      const wetBend = vec2(0).toVar(), blood = float(0).toVar(), haze = float(0).toVar(), q = vec2(st.x.sub(.5).mul(a), st.y.sub(.5));
      Loop(20, ({ i }: N) => { const d = drops.element(i); If(abs(d.w).greaterThan(.001), () => { const o = q.sub(d.xy).toVar(), kind = floor(abs(d.w)), life = fract(abs(d.w)), wob = mx_noise_float(vec3(o.mul(30), d.x.mul(40)) as N).mul(.3) as N, r = length(vec2(o.x, o.y.mul(.86))).div(d.z).add(wob), m = smoothstep(1, .72, r).mul(life.mul(1.02).min(1)); If(kind.equal(1), () => { wetBend.addAssign(o.mul(m).mul(-1.7)); }).ElseIf(kind.equal(2), () => { blood.assign(max(blood, m.mul(mix(.72, .96, smoothstep(.3, .95, r))))); }).Else(() => { haze.assign(max(haze, m.mul(.55))); }); }); });
      const runs = mx_noise_float(vec3(q.x.mul(5), q.y.mul(2.2), 3) as N) as N, edge = smoothstep(.35, 1.05, length(q)); blood.assign(max(blood, smoothstep(.62, .2, runs.add(1).mul(.5).add(u.blood.oneMinus().mul(.8)).sub(edge.mul(.32))).mul(u.blood).mul(.85)));
      // fisheye: output radius to view angle to position on the straight render
      const n = vec2(st.x.sub(.5).mul(2), st.y.sub(.5).mul(2).div(a)).add(wetBend), r = length(n).max(1e-4), bendTo = (rr: N) => { const th = mix(atan(rr.mul(tan(u.half))), rr.mul(u.half), u.curve); return tan(th.min(1.45)); };
      const dirn = n.div(r), rowT = row.mul(u.shutter), wob = rowT.mul(u.rate.x), nod = rowT.mul(u.rate.y), rol = rowT.mul(u.rate.z);
      const toUv = (rr: N) => { const t = dirn.mul(bendTo(rr)).toVar(), x = t.x, y = t.y; const s = vec2(x.add(wob.mul(x.mul(x).add(1))).add(rol.mul(y)).add(nod.mul(x.mul(y)).negate()), y.add(nod.mul(y.mul(y).add(1))).sub(rol.mul(x)).add(wob.mul(x.mul(y)))); return vec2(s.x.div(u.tx).mul(.5).add(.5), s.y.div(u.tx).mul(a).mul(.5).add(.5)); };
      const at = toUv(r).toVar(), fringe = r.mul(r).mul(.0032).add(.0006).mul(u.wear), atR = toUv(r.mul(fringe.add(1))), atB = toUv(r.mul(float(1).sub(fringe)));
      const g4 = gain.element(int(0)), expo = g4.w.mul(u.exposure).toVar(), dark = smoothstep(2.2, 11, expo);
      // shutter blur along the motion of the picture: long exposures in dark rooms
      const mv = vel.sample(at).xy.mul(vec2(-.5, .5)).toVar(), open = u.wear.mul(mix(.22, .58, dark)), len = length(mv.mul(vec2(a, 1))), v = mv.mul(open).mul(float(.06).div(len.max(.06)).min(1)), jit = fract(sin(dot(px.add(fract(time.mul(3.7)).mul(37)), vec2(12.9898, 78.233))).mul(43758.5453)); const c = vec3(0).toVar(), taps = 7;
      Loop(taps, ({ i }: N) => { const o = v.mul(float(i).add(jit).div(taps).sub(.5)); c.addAssign(vec3(src.sample(atR.add(o)).level(0).r, src.sample(at.add(o)).level(0).g, src.sample(atB.add(o)).level(0).b)); }); c.divAssign(taps);
      const e = vec2(1).div(vec2(src.size(int(0)))), near4 = src.sample(at.add(vec2(e.x, 0))).level(0).rgb.add(src.sample(at.sub(vec2(e.x, 0))).level(0).rgb).add(src.sample(at.add(vec2(0, e.y))).level(0).rgb).add(src.sample(at.sub(vec2(0, e.y))).level(0).rgb).mul(.25), still = smoothstep(.012, .001, len); c.assign(max(c.add(c.sub(near4).clamp(-.35, .35).mul(still).mul(.55)), 0));
      // the tape keeps the light of a point but only a wide, late average of its colour
      If(T.greaterThan(.001), () => { const run = vec3(0).toVar(), wide = float(.0042).mul(T.mul(.6).add(.5)); for (let i = 0; i < 5; i++) run.addAssign(min3(src.sample(at.add(vec2(wide.mul(i - 3.2), 0))).level(0).rgb, 24)); const w = vec3(.2126, .7152, .0722), l = dot(c, w), lr = dot(run, w).max(1e-4); c.assign(mix(c, run.mul(l.div(lr)), T.mul(1.5).min(.9))); });
      this.weather(c, at, s3);
      const fogged = mx_noise_float(vec3(q.mul(2.6), time.mul(.08)) as N).mul(.3).add(.8).mul(u.steam).clamp(0, 1) as N; c.assign(mix(c, vec3(dot(c, vec3(.33))).add(.03), max(fogged.mul(.8), haze))); c.mulAssign(mix(vec3(1), vec3(.42, .012, .008), blood)); c.mulAssign(blood.mul(.4).oneMinus());
      // small sensor: exposure, balance, hard white, crushed colour, noise
      const vig = float(1).sub(smoothstep(.55, 1.32, r).mul(.34)).mul(smoothstep(.96, 1.2, r).mul(u.rim).mul(1.1).min(.97).oneMinus()); c.mulAssign(expo.mul(vig)); c.mulAssign(g4.xyz); c.addAssign(u.flash.mul(vec3(1, .93, .8))); const l0 = dot(c, vec3(.2126, .7152, .0722)); c.assign(mix(vec3(l0), c, .9)); const t = float(1).sub(exp(c.mul(-1.55))).div(.90).toVar(), s = pow(clamp(t, 0, 1), vec3(1 / 2.2)).toVar(); s.assign(mix(s, s.mul(s).mul(float(3).sub(s.mul(2))), .32));
      const g0 = fract(sin(dot(floor(px.div(1.35)).add(fract(time.mul(1.37)).mul(113)), vec2(12.9898, 78.233))).mul(43758.5453)), g1 = fract(sin(dot(floor(px.div(2.7)).add(fract(time.mul(2.11)).mul(71)), vec2(39.346, 11.135))).mul(24634.63)); const iso = mix(.02, .085, dark).mul(u.wear), lum = dot(s, vec3(.33)); s.addAssign(vec3(g0.sub(.5), g0.mul(.6).add(g1.mul(.4)).sub(.5), g1.sub(.5)).mul(iso).mul(float(1.15).sub(lum))); s.assign(s.mul(.985).add(vec3(.010, .011, .013)));
      If(T.greaterThan(.001), () => { // pale blacks, lines, streaks of noise and short white dropouts
        const l = dot(s, vec3(.3, .59, .11)), row1 = floor(px.y.div(u.line.mul(.5))), cx = px.x.div(u.line.mul(4)).add(hash(vec2(row1, tick.mod(89))).mul(40)), cell = floor(cx), at0 = hash(vec2(cell, row1.add(tick.mod(97).mul(13)))), at1 = hash(vec2(cell.add(1), row1.add(tick.mod(97).mul(13)))), grain = mix(at0, at1, fract(cx)).sub(.5), grey = mix(s, vec3(l), T.mul(.16)); s.assign(grey.mul(T.mul(.05).add(1)).add(vec3(.02, .018, .03).mul(T)));
        s.addAssign(grain.mul(T).mul(float(.06).add(slip.mul(.26)).add(head.mul(.3)))); s.mulAssign(float(1).sub(cosLine(px.y, u.line).sub(.5).mul(T).mul(.16)));
        const row2 = vec2(lineNo, tick.mod(211).add(.5)), from = hash(row2.add(5)), run = st.x.sub(from).mul(hash(row2.add(9)).mul(14).add(8)), streak = step(.9988, hash(row2)).mul(step(0, run)).mul(run.oneMinus().max(0)).mul(u.jumps); s.addAssign(streak.mul(T).mul(.7));
      });
      If(u.hints.greaterThan(.001), () => { // a fine warm line around what can be used, and a soft one outside of it
        const m = s3.mark, k = vec2(1).div(vec2(m.size(int(0)))), here = m.sample(at).r, line = float(0).toVar() as N, soft = float(0).toVar() as N; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, o = vec2(Math.cos(a), Math.sin(a)); line.assign(max(line, m.sample(at.add(k.mul(o).mul(1.5))).r)); soft.addAssign(m.sample(at.add(k.mul(vec2(Math.cos(a + .39), Math.sin(a + .39))).mul(5.5))).r.div(8)); }
        const edge = line.sub(here).max(0).mul(.8).add(soft.mul(here.oneMinus()).mul(.4)).add(here.mul(.05)).mul(u.hints); s.assign(mix(s, vec3(1, .83, .5), edge.clamp(0, .85))); });
      s.assign(mix(s, vec3(dot(s, vec3(.33))), u.dead.mul(.75))); const reticle = smoothstep(2.6, 1.6, length(px.sub(vec2(.5).mul(px.div(screenUV))))); s.assign(mix(s, vec3(.95), reticle.mul(u.dot).mul(.7))); return vec4(s.mul(u.fade), 1);
    })();
  }

  /** Rain, drawn after the picture has been put together from many frames, which would wipe thin fast streaks away. The streaks
   *  hang on five sheets around the camera, each only where that sheet is in front of the scene and under open sky. */
  private weather(c: N, at: N, g: { depth: N; normal: N; inv: N; world: N }) {
    const u = this.u; If(u.rain.greaterThan(.001), () => {
      const v4 = g.inv.mul(vec4(at.x.mul(2).sub(1), at.y.oneMinus().mul(2).sub(1), g.depth.sample(at).r, 1)).toVar(), v = v4.xyz.div(v4.w), far = length(v).toVar(), dir = g.world.mul(vec4(v.normalize(), 0)).xyz.toVar(), eye = g.world.mul(vec4(0, 0, 0, 1)).xyz.toVar(), end = eye.add(dir.mul(far)).toVar();
      // in front of the house, and not under the glass roof of the conservatory
      const open = (p: N) => step(10.75, p.z).mul(step(-.2, p.x).max(step(15.4, p.z)).max(step(float(5.85).sub(abs(p.z.sub(10.8)).mul(.23) as N), p.y)));
      const lit = (p: N) => { const L = p.sub(u.lampPos).toVar(), r = length(L).max(.05), cone = smoothstep(.9, .985, dot(L.div(r), u.lampDir as N) as N).mul(u.lampOn).mul(.05).div(r.mul(r).add(.35)), near = (x: number) => { const o = p.sub(vec3(x, 2.6, 13.1)); return float(.09).div(dot(o, o).add(.5)); }; return u.sky.add(vec3(1, .8, .56).mul(cone)).add(vec3(1, .62, .3).mul(near(3.3).add(near(10.7)))); };
      const hash = (x: N) => fract(sin(x).mul(43758.5453)), flat = length(dir.xz).max(.06).toVar(), turn = atan(dir.x, dir.z).div(Math.PI * 2).toVar(), sum = vec3(0).toVar();
      [.85, 1.6, 3.1, 6, 11].forEach((R, i) => { const s = float(R).div(flat), p = eye.add(dir.mul(s)).toVar(); If(s.lessThan(far).and(s.lessThan(26)), () => {
        const n = Math.round(R * 2 * Math.PI / (.075 + R * .014)), w = 2 * Math.PI * R / n, lane = turn.mul(n).add(p.y.mul(.07 / w)).add(i * 17.3).toVar(), k = floor(lane), h = hash(k.mod(n).mul(12.9898).add(i * 78.2)).toVar(), L = 1.5 + R * .12, y = p.y.add(time.mul(h.mul(2.4).add(8.2))).div(L).add(h.mul(31)).toVar(), q = floor(y), h2 = hash(q.mul(7.13).add(k.mod(n).mul(3.77)).add(i * 5.1)), x = fract(lane).sub(.5).sub(h2.sub(.5).mul(.6)).abs().mul(w), foot = s.mul(.0011), wide = foot.max(.0009 + i * .0002), t = fract(y), len = .16 + R * .012, body = smoothstep(0, len * .8, t).mul(smoothstep(len, len * .85, t));
        sum.addAssign(lit(p).mul(smoothstep(wide.mul(1.6), wide.mul(.4), x)).mul(body).mul(step(h2, u.rain.mul(.72))).mul(float(.0016).div(wide).min(1)).mul(open(p)).mul(1.5 + i * .5)); }); });
      // where the drops land: short bright crowns on everything that faces the sky
      If(far.lessThan(16), () => { const up = g.world.mul(vec4(g.normal.sample(at).xyz.mul(2).sub(1), 0)).y, cell = end.xz.div(.19) as N, id = floor(cell) as N, h = hash(dot(id, vec2(127.1, 311.7))).toVar(), h2 = hash(dot(id, vec2(269.5, 183.3))), t = fract(time.mul(1.9).add(h.mul(23))), d = fract(cell).sub(vec2(h, h2).mul(.6).add(.2)).length().mul(.19), rad = t.mul(.05).add(.006), crown = smoothstep(.011, .002, abs(d.sub(rad))).mul(smoothstep(.32, 0, t)); sum.addAssign(lit(end).mul(crown).mul(smoothstep(.7, .9, up)).mul(open(end)).mul(step(hash(h.add(floor(time.mul(1.9).add(h.mul(23))))), u.rain)).mul(1.1).mul(smoothstep(16, 5, far))); });
      // the two lanterns light up the rain around them, more the closer the eye's way passes by
      for (const x of [3.3, 10.7]) { const o = vec3(x, 2.75, 13.1).sub(eye), b = dot(o, dir), near = dot(o, o).sub(b.mul(b)).max(.02).sqrt(); sum.addAssign(vec3(1, .58, .26).mul(atan(far.sub(b).div(near)).add(atan(b.div(near))).div(near).mul(.0065 / Math.PI))); }
      const mist = float(1).sub(exp(far.min(70).negate().mul(.012))).mul(open(end)).mul(u.rain); c.assign(mix(c, vec3(...HAZE).add(u.sky.mul(.25)), mist)); c.addAssign(sum);
    });
  }

  get aspect() { const s = this.renderer.domElement; return s.width / s.height; }
  /** Share of the screen resolution that is really drawn; the upscaler fills in the rest. */
  resolution(scale: number) { if (Math.abs(scale - this.scale) < .001) return; this.scale = scale; for (const f of this.sized) f(scale); }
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
    u.line.value = Math.max(2, s.height / 300); u.half.value = L.h; u.curve.value = L.c; u.tx.value = L.tx; u.aspect.value = a; (u.rate.value as THREE.Vector3).copy(w.rate); u.dt.value = Math.min(dt, .1); this.lamp.updateMatrixWorld(); this.lamp.target.updateMatrixWorld(); (u.lampPos.value as THREE.Vector3).setFromMatrixPosition(this.lamp.matrixWorld); (u.lampDir.value as THREE.Vector3).setFromMatrixPosition(this.lamp.target.matrixWorld).sub(u.lampPos.value as THREE.Vector3).normalize(); u.lampOn.value = this.lamp.visible ? this.lamp.intensity : 0; (u.lampMatrix.value as THREE.Matrix4).copy(this.lamp.shadow.matrix);
    if (this.blind) return; if (this.patient) void this.arrivals(); this.pipe.render(); r.compute(this.meter); u.snap.value = 0;
  }
}
/** The layer that things with an outline are on, besides the one that everything is on. */
export const HINT = 5;
const _size = new THREE.Vector2(); const min3 = (c: N, m: number) => c.max(0).min(m); const blackDepth = new THREE.DepthTexture(1, 1); void cameraProjectionMatrix; void exp2; void instanceIndex; void output; void pow; void sqrt;
