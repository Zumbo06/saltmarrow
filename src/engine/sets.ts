// The big finished models: their parts keep their names, their clips are posed by hand, and what stands still reads the
// light that was baked for exactly this place. A part that moves away from where it was baked fades over to the probes.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { SET_MODELS } from '../data/models.ts';
import type { RoomId } from '../data/house.ts';
import { glassMaterial, glowMaterial, SetMaterial, type Glow, type ProbeData, type RoomData } from './material.ts';
import { bytes, loadKTX } from './textures.ts';

/** One line of house.json: where a model stands and where the light of its meshes lies in `file` (by node: count, offset, length, offset, length). */
export interface PlacedSet { name: string; rooms: RoomId[]; m: number[]; file: string; parts: Record<string, [number, number, number, number, number]> }
interface Model { scene: THREE.Object3D; node: Map<THREE.Object3D, number>; clips: THREE.AnimationClip[]; used: boolean }
const models = new Map<string, Promise<Model>>(), loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const GLOWS: Record<string, Glow> = { lamp: 'gas', glow: 'always', ember: 'hot', ember2: 'hot', stained: 'sky', XrayPlate: 'switch' };

/** Reads a model once, however often it stands in the house. */
function model(name: string, reflections: THREE.Texture): Promise<Model> {
  let m = models.get(name); if (!m) models.set(name, m = (async () => {
    const url = `models/${name}`, own = (as: string) => loadKTX(`${url}_${as}.ktx2`, { repeat: true, aniso: 8 }), [file, color, normal, orm] = await Promise.all([bytes(url + '.glb'), own('color'), own('normal'), own('orm')]), g = await loader.parseAsync(file.buffer, ''), map = { color, normal, orm };
    const mats = new Map<string, THREE.Material>(), get = async (key: string, make: () => THREE.Material | Promise<THREE.Material>) => mats.get(key) ?? mats.set(key, await make()).get(key)!, node = new Map<THREE.Object3D, number>(), meshes: THREE.Mesh[] = []; g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    for (const o of meshes) {
      const src = o.material as THREE.MeshStandardMaterial, kind = src.name, glow = GLOWS[kind], skin = !!(o as unknown as THREE.SkinnedMesh).isSkinnedMesh; for (let p: THREE.Object3D | null = o; p; p = p.parent) { const n = g.parser.associations.get(p)?.nodes; if (n !== undefined) { node.set(o, n); break; } }
      o.material = kind === name ? await get(skin ? 'skin' : 'own', () => new SetMaterial(map, reflections, skin)) : kind.startsWith('glass') ? await get('glass', () => glassMaterial(reflections)) : glow ? await get(kind, async () => glowMaterial(glow, src.emissive, glow === 'sky' || glow === 'switch' ? await own(kind.toLowerCase()) : null)) : src;
      o.castShadow = !kind.startsWith('glass'); o.receiveShadow = kind === name; if (skin) o.frustumCulled = false;
    }
    return { scene: g.scene, node, clips: g.animations, used: false };
  })()); return m;
}

interface Track { o: THREE.Object3D; prop: 'position' | 'quaternion' | 'scale'; at: THREE.Interpolant }
interface Clip { tracks: Track[]; length: number }
interface Run { clip: string; t: number; to: number; speed: number; loop: boolean; done?: () => void }
const NOTHING = new THREE.Object3D();
export class SetPiece {
  def: PlacedSet; name: string; root = new THREE.Object3D(); ready = false; loading: Promise<void> | null = null; probe: ProbeData; /** the room whose light falls on it */ room: RoomId; /** where that light is read */ spot = new THREE.Vector3();
  private nodes = new Map<string, THREE.Object3D>(); private clips = new Map<string, Clip>(); private runs: Run[] = []; private wanted = new Map<string, number>(); private meshes: THREE.Mesh[] = []; private rest: { m: THREE.Mesh; c: THREE.Vector3; at: THREE.Vector3; q: THREE.Quaternion }[] = []; private dirty = true; private home = new THREE.Vector3();
  constructor(def: PlacedSet) {
    this.def = def; this.name = def.name; this.room = def.rooms[0]; this.probe = { r: new THREE.Vector4(), g: new THREE.Vector4(), b: new THREE.Vector4() }; this.root.name = def.name; new THREE.Matrix4().fromArray(def.m).decompose(this.root.position, this.root.quaternion, this.root.scale); this.home.copy(this.root.position); this.root.visible = false;
    const s = SET_MODELS[def.name].solids, lo = [0, 1, 2].map((k) => Math.min(...s.map((b) => b[k]))), hi = [0, 1, 2].map((k) => Math.max(...s.map((b) => b[k + 3]))); this.spot.set((lo[0] + hi[0]) / 2, Math.min(1.5, (lo[1] + hi[1]) / 2 + .3), hi[2] + .25);
  }
  load(base: string, reflections: THREE.Texture, room: RoomData): Promise<void> {
    return this.loading ??= (async () => {
      const [m, light] = await Promise.all([model(this.name, reflections), bytes(base + this.def.file)]), scene = m.used ? m.scene.clone(true) : m.scene, was: THREE.Object3D[] = [], now: THREE.Object3D[] = []; m.used = true; m.scene.traverse((o) => { was.push(o); }); scene.traverse((o) => { now.push(o); });
      now.forEach((o, i) => { if (o.name) this.nodes.set(o.name, o); const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; mesh.userData = { room, probe: this.probe, moved: 0, glow: 1 }; this.meshes.push(mesh); const at = this.def.parts[m.node.get(was[i])!]; if (!at || !(mesh.material as SetMaterial).baked) return;
        const g = new THREE.BufferGeometry(), src = mesh.geometry, [n, a, al, b, bl] = at; g.setIndex(src.index); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); if (src.attributes.position.count !== n) throw new Error(`${this.name}: light was baked for another version of ${o.name}`); src.computeBoundingSphere(); src.computeBoundingBox(); g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox;
        for (const [k, o2, l] of [['litA', a, al], ['litB', b, bl]] as const) { const out = new Uint8Array(n * 4); MeshoptDecoder.decodeGltfBuffer(out, n, 4, light.subarray(o2, o2 + l), 'ATTRIBUTES'); g.setAttribute(k, new THREE.BufferAttribute(out, 4, true)); } mesh.geometry = g; });
      for (const c of m.clips) this.clips.set(c.name, { length: c.duration, tracks: c.tracks.flatMap((t): Track[] => { const i = t.name.lastIndexOf('.'), o = this.nodes.get(t.name.slice(0, i)), prop = t.name.slice(i + 1) as Track['prop']; return o && (prop === 'position' || prop === 'quaternion' || prop === 'scale') ? [{ o, prop, at: (t as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant() }] : []; }) });
      this.root.add(scene); this.ready = true; const p = SET_MODELS[this.name].pose; if (p) this.write(p, 1e9); this.root.updateMatrixWorld(true); // as it stood when the light was baked
      for (const mesh of this.meshes) if (mesh.geometry.attributes.litA) { const c = mesh.geometry.boundingSphere!.center; this.rest.push({ m: mesh, c, at: this.local(mesh, c), q: this.turn(mesh) }); } for (const [clip, t] of this.wanted) this.write(clip, t); this.wanted.clear(); this.dirty = true;
    })();
  }
  /** A named part. Until the model has arrived this is an empty object, so callers never have to ask. */
  node(name: string): THREE.Object3D { return this.nodes.get(name) ?? NOTHING; }
  length(clip: string) { return this.clips.get(clip)?.length ?? 1; }
  /** Sets the piece as it is `t` seconds into a clip. What no clip has touched stays as it is. */
  pose(clip: string, t: number) { this.runs = this.runs.filter((r) => r.clip !== clip); if (this.ready) this.write(clip, t); else { this.wanted.delete(clip); this.wanted.set(clip, t); } }
  play(clip: string, o: { from?: number; to?: number; speed?: number; loop?: boolean; done?: () => void } = {}) { this.runs = this.runs.filter((r) => r.clip !== clip); this.runs.push({ clip, t: o.from ?? 0, to: o.to ?? Infinity, speed: o.speed ?? 1, loop: !!o.loop, done: o.done }); }
  playing(clip: string) { return this.runs.some((r) => r.clip === clip); }
  stop(clip?: string) { this.runs = clip ? this.runs.filter((r) => r.clip !== clip) : []; }
  glow(material: string, k: number) { for (const m of this.meshes) if ((m.material as THREE.Material).name === material) m.userData.glow = k; }
  /** Takes the whole piece somewhere else, as the lift does. */
  shift(y: number, room: RoomId, data: RoomData) { this.root.position.copy(this.home); this.root.position.y += y; if (room !== this.room) { this.room = room; for (const m of this.meshes) m.userData.room = data; } this.dirty = true; }
  private write(clip: string, t: number) { const c = this.clips.get(clip); if (!c) return; t = Math.max(0, Math.min(c.length, t)); for (const k of c.tracks) k.o[k.prop].fromArray(k.at.evaluate(t) as unknown as number[]); this.dirty = true; }
  private local(m: THREE.Mesh, c: THREE.Vector3) { return c.clone().applyMatrix4(m.matrixWorld); }
  private turn(m: THREE.Mesh) { return m.getWorldQuaternion(new THREE.Quaternion()); }
  update(dt: number, visible: boolean) {
    this.root.visible = visible && this.ready; if (!this.ready) return;
    for (const r of [...this.runs]) { const len = this.length(r.clip), end = Math.min(r.to, len); r.t += dt * r.speed; if (r.loop && r.t > len) r.t %= len; const over = !r.loop && (r.speed > 0 ? r.t >= end : r.t <= Math.min(end, 0)); this.write(r.clip, over ? (r.speed > 0 ? end : 0) : r.t); if (over) { this.runs = this.runs.filter((x) => x !== r); r.done?.(); } }
    if (!this.dirty || !visible) return; this.dirty = false; this.root.updateMatrixWorld(true); for (const r of this.rest) { r.m.getWorldQuaternion(_q); const away = _p.copy(r.c).applyMatrix4(r.m.matrixWorld).distanceTo(r.at), turned = 2 * Math.acos(Math.min(1, Math.abs(_q.dot(r.q)))); r.m.userData.moved = Math.min(1, away / .22 + turned / .8); }
  }
  /** World position the probe light is read at. */
  lightAt(out: THREE.Vector3) { return out.copy(this.spot).applyQuaternion(this.root.quaternion).add(this.root.position); }
}
const _q = new THREE.Quaternion(), _p = new THREE.Vector3();
