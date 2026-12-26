// Finished models that move freely: guns, hands and creatures. One file is read once; every copy shares its geometry and
// textures, keeps its own bones, and takes its light from the probes around it.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { glassMaterial, glowMaterial, SetMaterial } from './material.ts';
import { bytes, loadKTX } from './textures.ts';

export interface ActorModel { name: string; scene: THREE.Object3D; clips: Map<string, THREE.AnimationClip> }
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), cache = new Map<string, Promise<ActorModel>>(); let list: Promise<Set<string>> | null = null;
/** Names of the models that have been built from Assets/. */
export const present = () => list ??= fetch('models/built.txt').then((r) => r.ok ? r.text() : '').then((t) => new Set(t.split(/\s+/).filter(Boolean)));
/** `lights` replaces the lamp for things that are held right in front of it. */
export function loadActor(name: string, reflections: THREE.Texture, lights?: THREE.Node): Promise<ActorModel> {
  let m = cache.get(name); if (!m) cache.set(name, m = (async () => {
    const url = `models/${name}`, own = (as: string) => loadKTX(`${url}_${as}.ktx2`, { repeat: true, aniso: 8 }), [file, color, normal, orm] = await Promise.all([bytes(url + '.glb'), own('color'), own('normal'), own('orm')]), g = await loader.parseAsync(file.buffer, ''), body = new SetMaterial({ color, normal, orm }, reflections, true); body.name = name; if (lights) body.lightsNode = lights as never;
    const mats = new Map<string, THREE.Material>(); g.scene.traverse((o) => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const src = mesh.material as THREE.MeshStandardMaterial, k = src.name; let mat: THREE.Material | undefined = k === name ? body : mats.get(k); if (!mat) { mat = /glow|phosphor/.test(k) ? glowMaterial('always', src.emissive.clone().multiplyScalar(k === 'phosphor' ? .12 : .5), null) : /glass|spectacles/.test(k) ? glassMaterial(reflections) : body; mats.set(k, mat); if (lights && mat instanceof THREE.MeshStandardNodeMaterial) mat.lightsNode = lights as never; } mesh.material = mat; mesh.castShadow = mat === body && !lights; mesh.receiveShadow = mat === body && !lights; mesh.frustumCulled = false; });
    return { name, scene: g.scene, clips: new Map(g.animations.map((c) => [c.name, c])) };
  })()); return m;
}
/** Another body from the same model, with its own bones. */
export const copy = (m: ActorModel) => clone(m.scene);

/** Poses the parts of a model by hand: any clip at any moment, later ones on top. Used for guns, where time belongs to the game. */
export class Poser {
  private tracks = new Map<string, { o: THREE.Object3D; prop: 'position' | 'quaternion' | 'scale'; at: THREE.Interpolant }[]>(); private rest: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }[] = []; root: THREE.Object3D; private len = new Map<string, number>();
  constructor(root: THREE.Object3D, clips: Map<string, THREE.AnimationClip>) { this.root = root; root.traverse((o) => { this.rest.push({ o, p: o.position.clone(), q: o.quaternion.clone() }); }); for (const [n, c] of clips) { this.len.set(n, c.duration); this.tracks.set(n, c.tracks.flatMap((t) => { const i = t.name.lastIndexOf('.'), o = root.getObjectByName(t.name.slice(0, i)), prop = t.name.slice(i + 1) as 'position'; return o && (['position', 'quaternion', 'scale'] as string[]).includes(prop) ? [{ o, prop, at: (t as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant() }] : []; })); } }
  length(clip: string) { return this.len.get(clip) ?? 0; }
  /** Back to how the model was built. */
  clear() { for (const r of this.rest) { if (r.o === this.root) continue; r.o.position.copy(r.p); r.o.quaternion.copy(r.q); } }
  /** Sets a clip at `t` seconds. `only` limits it to some parts. */
  at(clip: string, t: number, only?: RegExp) { const l = this.length(clip); for (const k of this.tracks.get(clip) ?? []) if (!only || only.test(k.o.name)) k.o[k.prop].fromArray(k.at.evaluate(Math.max(0, Math.min(l, t))) as unknown as number[]); }
  node(n: string) { return this.root.getObjectByName(n) ?? this.root; }
}
