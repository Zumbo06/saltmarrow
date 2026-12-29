// The big finished models: their parts keep their names, their clips are posed by hand, and what stands still reads the
// light that was baked for exactly this place. A part that moves away from where it was baked fades over to the probes.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { SET_MODELS } from '../data/models.ts';
import type { RoomId } from '../data/house.ts';
import { glassMaterial, glowMaterial, SetMaterial, type Glow, type ProbeData, type RoomData } from './material.ts';
import { loadPicture } from './pictures.ts';
import { bytes } from './textures.ts';

/** One line of house.json: where a model stands and where the light of its meshes lies in `file` (by node: count, offset, length, offset, length). */
export interface PlacedSet { name: string; rooms: RoomId[]; m: number[]; file: string; parts: Record<string, [number, number, number, number, number]> }
interface Model { scene: THREE.Object3D; node: Map<THREE.Object3D, number>; clips: THREE.AnimationClip[]; used: boolean }
const models = new Map<string, Promise<Model>>(), loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const GLOWS: Record<string, Glow> = { lamp: 'gas', glow: 'always', ember: 'hot', ember2: 'hot', stained: 'sky', XrayPlate: 'switch' };

/** Reads a model once, however often it stands in the house. */
function model(name: string, reflections: THREE.Texture): Promise<Model> {
  let m = models.get(name); if (!m) models.set(name, m = (async () => {
    const url = `models/${name}`, own = (as: string) => loadPicture(`${url}_${as}.jpg`, as === 'normal' || as === 'orm' ? as : 'color'), [file, color, normal, orm] = await Promise.all([bytes(url + '.glb'), own('color'), own('normal'), own('orm')]), g = await loader.parseAsync(file.buffer, ''), map = { color, normal, orm };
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
interface Run { clip: string; t: number; to: number; speed: number; loop: boolean; /** nodes this run leaves alone */ skip?: RegExp; done?: () => void }
const NOTHING = new THREE.Object3D();
export class SetPiece {
  def: PlacedSet; name: string; root = new THREE.Object3D(); ready = false; loading: Promise<void> | null = null; probe: ProbeData; /** the room whose light falls on it */ room: RoomId; /** where that light is read */ spot = new THREE.Vector3();
  private nodes = new Map<string, THREE.Object3D>(); private clips = new Map<string, Clip>(); private runs: Run[] = []; private wanted = new Map<string, () => void>(); /** metres below the place it was built at */ lowered = 0; private meshes: THREE.Mesh[] = []; private rest: { m: THREE.Mesh; c: THREE.Vector3; at: THREE.Vector3; q: THREE.Quaternion }[] = []; private dirty = true; private home = new THREE.Vector3();
  constructor(def: PlacedSet) {
    this.def = def; this.name = def.name; this.room = def.rooms[0]; this.probe = { r: new THREE.Vector4(), g: new THREE.Vector4(), b: new THREE.Vector4() }; this.root.name = def.name; new THREE.Matrix4().fromArray(def.m).decompose(this.root.position, this.root.quaternion, this.root.scale); this.home.copy(this.root.position); this.root.visible = false;
    const s = SET_MODELS[def.name].solids, lo = [0, 1, 2].map((k) => Math.min(...s.map((b) => b[k]))), hi = [0, 1, 2].map((k) => Math.max(...s.map((b) => b[k + 3]))); this.spot.set((lo[0] + hi[0]) / 2, Math.min(1.5, (lo[1] + hi[1]) / 2 + .3), hi[2] + .25);
  }
  load(base: string, reflections: THREE.Texture, room: RoomData): Promise<void> {
    return this.loading ??= (async () => {
      const [m, light] = await Promise.all([model(this.name, reflections), bytes(base + this.def.file)]), scene = m.used ? m.scene.clone(true) : m.scene, was: THREE.Object3D[] = [], now: THREE.Object3D[] = []; m.used = true; m.scene.traverse((o) => { was.push(o); }); scene.traverse((o) => { now.push(o); });
      now.forEach((o, i) => { if (o.name) this.nodes.set(o.name, o); const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; mesh.userData = { room, probe: this.probe, moved: 0, glow: 1 }; this.meshes.push(mesh); const at = this.def.parts[m.node.get(was[i])!]; if (!at || !(mesh.material as SetMaterial).baked) return;
        const g = new THREE.BufferGeometry(), src = mesh.geometry, [n, a, al, b, bl] = at; g.setIndex(src.index); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); if (src.attributes.position.count !== n) throw new Error(`${this.name}: light was baked for another version of ${o.name} (node ${m.node.get(was[i])}: ${src.attributes.position.count} points, not ${n})`); src.computeBoundingSphere(); src.computeBoundingBox(); g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox;
        for (const [k, o2, l] of [['litA', a, al], ['litB', b, bl]] as const) { const out = new Uint8Array(n * 4); MeshoptDecoder.decodeGltfBuffer(out, n, 4, light.subarray(o2, o2 + l), 'ATTRIBUTES'); g.setAttribute(k, new THREE.BufferAttribute(out, 4, true)); } mesh.geometry = g; });
      for (const c of m.clips) this.clips.set(c.name, { length: c.duration, tracks: c.tracks.flatMap((t): Track[] => { const i = t.name.lastIndexOf('.'), o = this.nodes.get(t.name.slice(0, i)), prop = t.name.slice(i + 1) as Track['prop']; return o && (prop === 'position' || prop === 'quaternion' || prop === 'scale') ? [{ o, prop, at: (t as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant() }] : []; }) });
      this.root.add(scene); this.ready = true; const p = SET_MODELS[this.name].pose; if (p) this.write(p, 1e9); this.root.updateMatrixWorld(true); // as it stood when the light was baked
      for (const mesh of this.meshes) if (mesh.geometry.attributes.litA) { const c = mesh.geometry.boundingSphere!.center; this.rest.push({ m: mesh, c, at: this.local(mesh, c), q: this.turn(mesh) }); } for (const fn of [...this.wanted.values()]) fn(); this.wanted.clear(); this.dirty = true;
    })();
  }
  /** A named part. Until the model has arrived this is an empty object, so callers never have to ask. */
  node(name: string): THREE.Object3D { return this.nodes.get(name) ?? NOTHING; }
  length(clip: string) { return this.clips.get(clip)?.length ?? 1; }
  /** Sets the piece as it is `t` seconds into a clip. What no clip has touched stays as it is. */
  pose(clip: string, t: number) { this.runs = this.runs.filter((r) => r.clip !== clip); this.when(clip, () => this.write(clip, t)); }
  /** Does it now, or as soon as the model has arrived. A later wish with the same key replaces an earlier one. */
  when(key: string, fn: () => void) { if (this.ready) fn(); else { this.wanted.delete(key); this.wanted.set(key, fn); } }
  /** Turns one part by any angle about the axis its clip turns it, starting from how the clip begins. */
  spin(clip: string, node: string, angle: number) {
    this.when(clip + ':' + node, () => { const key = clip + ':' + node; let a = this.axes.get(key); if (!a) { const k = this.clips.get(clip)?.tracks.find((x) => x.o.name === node && x.prop === 'quaternion'); if (!k) return; const len = this.clips.get(clip)!.length, from = new THREE.Quaternion().fromArray(k.at.evaluate(0) as unknown as number[]), q = new THREE.Quaternion(), axis = new THREE.Vector3(); for (let i = 1; i < 60 && axis.lengthSq() < .02; i++) { q.fromArray(k.at.evaluate(len * i / 60) as unknown as number[]).premultiply(from.clone().invert()); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); axis.set(q.x, q.y, q.z); } if (axis.lengthSq() < 1e-8) return; this.axes.set(key, a = { o: k.o, from, axis: axis.normalize(), angle: NaN }); } if (a.angle === angle) return; a.angle = angle; a.o.quaternion.copy(a.from).multiply(_q.setFromAxisAngle(a.axis, angle)); this.dirty = true; });
  }
  private axes = new Map<string, { o: THREE.Object3D; from: THREE.Quaternion; axis: THREE.Vector3; angle: number }>();
  stretch(node: string, y: number) { this.when('y:' + node, () => { const s = this.node(node).scale; if (s.y !== y) { s.y = y; this.dirty = true; } }); }
  play(clip: string, o: { from?: number; to?: number; speed?: number; loop?: boolean; skip?: RegExp; done?: () => void } = {}) { this.runs = this.runs.filter((r) => r.clip !== clip); this.runs.push({ clip, t: Math.min(o.from ?? 0, this.length(clip)), to: o.to ?? Infinity, speed: o.speed ?? 1, loop: !!o.loop, skip: o.skip, done: o.done }); }
  playing(clip: string) { return this.runs.some((r) => r.clip === clip); }
  stop(clip?: string) { this.runs = clip ? this.runs.filter((r) => r.clip !== clip) : []; }
  glow(material: string, k: number) { for (const m of this.meshes) if ((m.material as THREE.Material).name === material) m.userData.glow = k; }
  /** Takes the whole piece somewhere else, as the lift does. */
  shift(y: number, room: RoomId, data: RoomData) { this.root.position.copy(this.home); this.root.position.y += y; this.lowered = y; if (room !== this.room) { this.room = room; for (const m of this.meshes) m.userData.room = data; } this.dirty = true; }
  private write(clip: string, t: number, skip?: RegExp) { const c = this.clips.get(clip); if (!c) return; t = Math.max(0, Math.min(c.length, t)); for (const k of c.tracks) if (!skip?.test(k.o.name)) k.o[k.prop].fromArray(k.at.evaluate(t) as unknown as number[]); this.dirty = true; }
  private local(m: THREE.Mesh, c: THREE.Vector3) { return c.clone().applyMatrix4(m.matrixWorld); }
  private turn(m: THREE.Mesh) { return m.getWorldQuaternion(new THREE.Quaternion()); }
  update(dt: number, visible: boolean) {
    this.root.visible = visible && this.ready; if (!this.ready) return;
    for (const r of [...this.runs]) { const len = this.length(r.clip), end = Math.min(r.to, len); r.t += dt * r.speed; if (r.loop && r.t > len) r.t %= len; const over = !r.loop && (r.speed > 0 ? r.t >= end : r.t <= Math.min(end, 0)); this.write(r.clip, over ? (r.speed > 0 ? end : 0) : r.t, r.skip); if (over) { this.runs = this.runs.filter((x) => x !== r); r.done?.(); } }
    if (!this.dirty || !visible) return; this.dirty = false; this.root.updateMatrixWorld(true); for (const r of this.rest) { r.m.getWorldQuaternion(_q); const away = _p.copy(r.c).applyMatrix4(r.m.matrixWorld).distanceTo(r.at), turned = 2 * Math.acos(Math.min(1, Math.abs(_q.dot(r.q)))); r.m.userData.moved = Math.min(1, away / .22 + turned / .8); }
  }
  /** World position the probe light is read at. */
  lightAt(out: THREE.Vector3) { return out.copy(this.spot).applyQuaternion(this.root.quaternion).add(this.root.position); }
}
const _q = new THREE.Quaternion(), _p = new THREE.Vector3();
