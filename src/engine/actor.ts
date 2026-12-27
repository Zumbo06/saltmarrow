// Finished models that move freely: guns, hands and creatures. One file is read once; every copy shares its geometry and
// textures, keeps its own bones, and takes its light from the probes around it.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { glassMaterial, glowMaterial, SetMaterial } from './material.ts';
import { loadPicture, type Kind } from './pictures.ts';
import { bytes } from './textures.ts';

/** One limb as bullets see it: a plain shape in the space of its bone. Made by tools/creatures.ts. */
export interface Limb { region: string; bone: string; bvh: MeshBVH }
export interface ActorModel { name: string; scene: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; limbs: Limb[] }
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), cache = new Map<string, Promise<ActorModel>>(); let list: Promise<Set<string>> | null = null;
/** Names of the models that have been built from Assets/. */
export const present = () => list ??= fetch('models/built.txt').then((r) => r.ok ? r.text() : '').then((t) => new Set(t.split(/\s+/).filter(Boolean)));
interface Source { scene: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; limbs: Limb[]; maps: { color: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture } }
const files = new Map<string, Promise<Source>>();
/** Takes the shapes for the bullets out of a model that has them. */
function limbs(scene: THREE.Object3D): Limb[] {
  const out: Limb[] = [], all: THREE.Mesh[] = []; scene.updateMatrixWorld(true); scene.traverse((o) => { if (o.name.startsWith('hit-') && (o as THREE.Mesh).isMesh) all.push(o as THREE.Mesh); });
  for (const m of all) { const [, region, bone] = m.name.split('-'), from = m.geometry.attributes.position, to = new Float32Array(from.count * 3); for (let i = 0; i < from.count; i++) _p.fromBufferAttribute(from, i).applyMatrix4(m.matrixWorld).toArray(to, i * 3); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(to, 3)); g.setIndex(m.geometry.index); out.push({ region, bone, bvh: new MeshBVH(g) }); m.removeFromParent(); }
  return out;
}
const read = (name: string) => { let f = files.get(name); if (!f) files.set(name, f = (async () => { const url = `models/${name}`, own = (as: Kind) => loadPicture(`${url}_${as}.jpg`, as), [file, color, normal, orm] = await Promise.all([bytes(url + '.glb'), own('color'), own('normal'), own('orm')]), g = await loader.parseAsync(file.buffer, ''); return { limbs: limbs(g.scene), scene: g.scene, clips: new Map(g.animations.map((c) => [c.name, c])), maps: { color, normal, orm } }; })()); return f; };
/** Starts the downloads early, before there is a room to light the models with. */
export const fetchModels = (names: string[]) => { for (const n of names) void read(n); };
/** `lights` replaces the lamp for things that are held right in front of it; both kinds share geometry and textures. */
export function loadActor(name: string, reflections: THREE.Texture, lights?: THREE.Node): Promise<ActorModel> {
  const key = name + (lights ? ' held' : ''); let m = cache.get(key); if (!m) cache.set(key, m = (async () => {
    const src = await read(name), scene = clone(src.scene), body = new SetMaterial(src.maps, reflections, true); body.name = name; if (lights) body.lightsNode = lights as never;
    const mats = new Map<string, THREE.Material>(); scene.traverse((o) => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const from = mesh.material as THREE.MeshStandardMaterial, k = from.name; let mat = mats.get(k); if (!mat) { mat = /glow|phosphor|lamp/.test(k) ? glowMaterial('always', from.emissive.clone().multiplyScalar(k === 'phosphor' ? .12 : .5), null) : /glass|spectacles/.test(k) ? glassMaterial(reflections) : body; mats.set(k, mat); if (lights && mat instanceof THREE.MeshStandardNodeMaterial) mat.lightsNode = lights as never; } mesh.castShadow = mat === body && !lights; mesh.receiveShadow = mat === body && !lights; if (mat === body && mesh.geometry.morphAttributes.position) { /* three.js bakes the shape keys of the first mesh into a shader that others would share */ mat = new SetMaterial(src.maps, reflections, true); mat.name = name; const key = `${name} ${mesh.name}`; mat.customProgramCacheKey = () => key; if (lights) (mat as SetMaterial).lightsNode = lights as never; } mesh.material = mat; if ((mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh) mesh.frustumCulled = false; });
    return { name, scene, clips: src.clips, limbs: src.limbs };
  })()); return m;
}
/** One named part of a model that holds many, standing at the origin. */
export function part(m: ActorModel, name: string): THREE.Object3D { const src = m.scene.getObjectByName(name); if (!src) throw new Error(`${m.name} has no ${name}`); const o = new THREE.Object3D(), c = clone(src), at = src.userData.at as number[] | undefined; if (at) c.position.sub(_p.fromArray(at)); else c.position.set(0, 0, 0); o.name = name; o.add(c); return o; }
/** Another body from the same model, with its own bones. */
export const copy = (m: ActorModel) => clone(m.scene);

type Prop = 'position' | 'quaternion'; type Side = 'l' | 'r' | '';
interface Track { o: THREE.Object3D; prop: Prop; side: Side; at: THREE.Interpolant; zero: number[] }
/** Poses a model by hand: any clip at any moment, later ones on top. Used where time belongs to the game: guns and hands. */
export class Poser {
  private tracks = new Map<string, Track[]>(); private rest: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }[] = []; root: THREE.Object3D; private len = new Map<string, number>();
  constructor(root: THREE.Object3D, clips: Map<string, THREE.AnimationClip>) {
    this.root = root; root.traverse((o) => { this.rest.push({ o, p: o.position.clone(), q: o.quaternion.clone() }); });
    for (const [n, c] of clips) { this.len.set(n, c.duration); this.tracks.set(n, c.tracks.flatMap((t): Track[] => { const i = t.name.lastIndexOf('.'), o = root.getObjectByName(t.name.slice(0, i)), prop = t.name.slice(i + 1); if (!o || prop !== 'position' && prop !== 'quaternion') return []; const at = (t as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant(), side = /(_l|L)$/.test(o.name) ? 'l' : /(_r|R)$/.test(o.name) ? 'r' : ''; return [{ o, prop, side, at, zero: Array.from(at.evaluate(0) as unknown as number[]) }]; })); }
  }
  has(clip: string) { return this.len.has(clip); }
  length(clip: string) { return this.len.get(clip) ?? 0; }
  /** Back to how the model was built. */
  clear() { for (const r of this.rest) { if (r.o === this.root) continue; r.o.position.copy(r.p); r.o.quaternion.copy(r.q); } }
  private value(k: Track, clip: string, t: number) { return k.at.evaluate(Math.max(0, Math.min(this.length(clip), t))) as unknown as number[]; }
  /** Sets a clip at `t` seconds. `only` limits it to some parts. */
  at(clip: string, t: number, only?: RegExp) { for (const k of this.tracks.get(clip) ?? []) if (!only || only.test(k.o.name)) k.o[k.prop].fromArray(this.value(k, clip, t)); }
  /** Moves the pose `w` of the way towards a clip; one side of the body, or `lr` for both arms and nothing else. */
  mix(clip: string, t: number, w: number, side?: 'l' | 'r' | 'lr') { if (w <= 0) return; for (const k of this.tracks.get(clip) ?? []) { if (side && (!k.side || !side.includes(k.side))) continue; const v = this.value(k, clip, t); if (k.prop === 'position') k.o.position.lerp(_p.fromArray(v), w); else k.o.quaternion.slerp(_q.fromArray(v), w); } }
  /** Lays what a clip changes since its first moment on top of the pose. */
  add(clip: string, t: number) { for (const k of this.tracks.get(clip) ?? []) { const v = this.value(k, clip, t); if (k.prop === 'position') k.o.position.add(_p.fromArray(v)).sub(_p.fromArray(k.zero)); else k.o.quaternion.multiply(_q.fromArray(k.zero).invert()).multiply(_q.fromArray(v)); } }
  node(n: string) { return this.root.getObjectByName(n) ?? this.root; }
}
const _p = new THREE.Vector3(), _q = new THREE.Quaternion();
