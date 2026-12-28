// Streams the rooms, decides which of them can be seen, and answers where light, floors and walls are.
import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DOORS, ROOM, ROOMS, ROOM_INDEX, type Door, type RoomId } from '../data/house.ts';
import { bytes, loadKTX, sharpen } from './textures.ts';
import { SetPiece, type PlacedSet } from './sets.ts';
import { furnish, loose, type Furniture } from './kits.ts';
import { DOORWAY, eye as lens, HouseMaterial, NIGHT, type ProbeData, type RoomData, type Shared } from './material.ts';

interface Head { nv: number; ni: number; /** indices at the end that belong to the front wall around the door */ cover?: number; min: number[]; scale: number; at: Record<string, [number, number, number]>; ranges?: Record<string, [number, number]> }
interface RoomHead extends Head { light: number; grid: { n: number[]; o: number[]; s: number[] }; sh: string; colliders: number[][]; furniture: Furniture[] }
export interface HouseIndex { rooms: Record<RoomId, RoomHead>; props: Head; pickups: Record<string, number>; sets: PlacedSet[]; /** parts of the kits that move */ loose: Record<string, Furniture[]>; baked: boolean }
const half = (h: number) => { const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, m = h & 1023; return s * (e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15)); };

function geometry(b: Uint8Array, h: Head): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), get = (n: string, count: number, mode: string) => { const [o, l, s] = h.at[n], out = new Uint8Array(count * s); MeshoptDecoder.decodeGltfBuffer(out, count, s, b.subarray(o, o + l), mode); return out.buffer; };
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(get('index', h.ni, 'TRIANGLES')), 1)); const A = (n: string, C: any, k: number, norm = true) => new THREE.BufferAttribute(new C(get(n, h.nv, 'ATTRIBUTES')), k, norm);
  g.setAttribute('position', A('position', Uint16Array, 4)); g.setAttribute('normal', A('normal', Int8Array, 4)); g.setAttribute('uv', A('uv', Float32Array, 2, false)); g.setAttribute('tint', A('tint', Uint8Array, 4)); g.setAttribute('maps', A('maps', Uint16Array, 4)); if (h.at.litA) { g.setAttribute('litA', A('litA', Uint8Array, 4)); g.setAttribute('litB', A('litB', Uint8Array, 4)); }
  return g;
}

export class RoomView {
  id: RoomId; index: number; data: RoomData; mesh: THREE.Mesh | null = null; loading: Promise<void> | null = null; visible = false; sh: Float32Array; head: RoomHead; box: THREE.Box3; furniture: THREE.Mesh[] = []; /** front wall that stands inside the hall and is only there for the forecourt */ cover: THREE.Mesh | null = null; /** light in the middle of the room, for its glass */ probe: ProbeData = { r: new THREE.Vector4(), g: new THREE.Vector4(), b: new THREE.Vector4() };
  constructor(id: RoomId, head: RoomHead, blank: THREE.Texture) { this.id = id; this.index = ROOM_INDEX[id]; this.head = head; const b = ROOM[id].box; this.box = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])); this.data = { index: this.index, light: blank, storm: 1, gas: 0, hot: 0, wet: id === 'outside' ? 1 : 0, gate: 0, min: this.box.min, max: this.box.max }; const u = new Uint16Array(Uint8Array.from(atob(head.sh), (c) => c.charCodeAt(0)).buffer); this.sh = Float32Array.from(u, half); }
}

export class House {
  group = new THREE.Group(); rooms = new Map<RoomId, RoomView>(); index!: HouseIndex; shared!: Shared; material!: HouseMaterial; propMaterial!: HouseMaterial; props!: THREE.BufferGeometry; base = ''; /** the finished models that stand in the rooms */ sets: SetPiece[] = [];
  /** another copy of a part that moves */ loose!: (name: string) => THREE.Object3D;
  /** how far each door is open, 0..1; anything above 0 can be seen through */
  open = new Map<string, number>();
  async load(first: RoomId[], base = 'house/') {
    this.base = base; await MeshoptDecoder.ready; const json = fetch(base + 'house.json').then((r) => r.json()), [index, color, normal, atlas, reflections, propBytes, looseBytes] = await Promise.all([json as Promise<HouseIndex>, loadKTX(base + 'surface_color.ktx2', { repeat: true, aniso: 16, keep: true }), loadKTX(base + 'surface_normal.ktx2', { repeat: true, aniso: 8, keep: true }), loadKTX(base + 'atlas.ktx2', { aniso: 8 }), loadKTX(base + 'reflections.ktx2'), bytes(base + 'props.bin'), bytes(base + 'loose.bin')]);
    reflections.wrapS = THREE.RepeatWrapping; const blank = new THREE.DataArrayTexture(new Uint8Array(8).fill(20), 1, 1, 2); /* the shaders take over how this one is filtered: without it every baked light map is drawn in hard squares */ blank.minFilter = blank.magFilter = THREE.LinearFilter; blank.needsUpdate = true; this.index = index; this.shared = { color, normal, atlas, reflections, blank }; this.material = new HouseMaterial(this.shared); this.propMaterial = new HouseMaterial(this.shared, true); this.props = geometry(propBytes, index.props);
    for (const r of ROOMS) this.rooms.set(r.id, new RoomView(r.id, index.rooms[r.id], blank)); this.sets = index.sets.map((d) => new SetPiece(d)); for (const p of this.sets) this.group.add(p.root); for (const d of DOORS) this.open.set(d.id, d.kind === 'open' ? 1 : 0); [this.loose] = await Promise.all([loose(index.loose, looseBytes, reflections), ...first.map((r) => this.ensure(r))]);
  }
  /** Fetches the sharpest level of the wall and floor pictures, after the game has started. */
  sharp: Promise<void> | null = null; sharpen() { return this.sharp ??= (async () => { for (const k of ['color', 'normal'] as const) await sharpen(this.shared[k] as THREE.CompressedArrayTexture, `${this.base}surface_${k}_top.ktx2`); })(); }
  ensure(id: RoomId): Promise<void> {
    const v = this.rooms.get(id)!; return v.loading ??= (async () => {
      const list = v.head.furniture, [b, light, stuff] = await Promise.all([bytes(`${this.base}${id}.bin`), this.index.baked ? loadKTX(`${this.base}${id}_light.ktx2`) : Promise.resolve(this.shared.blank), list.length ? bytes(`${this.base}${id}_furniture.bin`).then((f) => furnish(list, f, this.shared.reflections, v.data, v.probe, v.box)) : [], ...this.sets.filter((p) => p.def.rooms.includes(id)).map((p) => p.load(this.base, this.shared.reflections, this.rooms.get(p.room)!.data))]) as [Uint8Array, THREE.Texture, THREE.Mesh[]]; v.data.light = light; v.furniture = stuff; for (const f of stuff) this.group.add(f); const m = new THREE.Mesh(geometry(b, v.head), this.material); m.name = id; m.position.fromArray(v.head.min); m.scale.setScalar(v.head.scale); m.userData.room = v.data; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
      const c = v.box.getCenter(new THREE.Vector3()).sub(m.position).divideScalar(v.head.scale); m.geometry.boundingSphere = new THREE.Sphere(c, v.box.getSize(new THREE.Vector3()).length() / 2 / v.head.scale + .2); m.geometry.boundingBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(1, 1, 1)); m.visible = false; if (id === 'outside') m.frustumCulled = false; v.mesh = m; this.group.add(m);
      const n = v.head.cover; if (n) { const src = m.geometry, g = new THREE.BufferGeometry(); g.setIndex(src.index); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox; src.setDrawRange(0, v.head.ni - n); g.setDrawRange(v.head.ni - n, n); const o = v.cover = new THREE.Mesh(g, this.material); o.name = 'front wall'; o.position.copy(m.position); o.scale.copy(m.scale); o.matrixAutoUpdate = false; o.updateMatrix(); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.visible = false; o.userData.room = Object.create(v.data, { gate: { value: 0, writable: true } }); this.group.add(o); }
    })();
  }
  roomAt(p: THREE.Vector3, last?: RoomId): RoomId { const inside = (id: RoomId, e: number) => { const b = this.rooms.get(id)!.box; return p.x > b.min.x - e && p.x < b.max.x + e && p.y > b.min.y - e && p.y < b.max.y + e && p.z > b.min.z - e && p.z < b.max.z + e; }; if (last && inside(last, .16)) return last; for (const r of ROOMS) if (inside(r.id, 0)) return r.id; for (const r of ROOMS) if (inside(r.id, .3)) return r.id; return last ?? 'hall'; }
  /** Marks the rooms that can be seen from `eye`, walking through open doors with an ever smaller window. */
  see(camera: THREE.PerspectiveCamera, from: RoomId): Set<RoomId> {
    const seen = new Set<RoomId>(), vp = _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), eye = camera.position; const visit = (id: RoomId, x0: number, y0: number, x1: number, y1: number, depth: number, via?: Door) => {
      seen.add(id); if (depth > 6) return; for (const d of DOORS) { if (d === via || !d.rooms.includes(id)) continue; const o = this.open.get(d.id) ?? 0; if (o <= 0 && d.kind !== 'cage' && d.kind !== 'barred') continue; const next = d.rooms[0] === id ? d.rooms[1] : d.rooms[0]; const near = Math.abs(eye.x - d.at[0]) < (d.along === 'x' ? d.w / 2 + .3 : .6) && Math.abs(eye.z - d.at[2]) < (d.along === 'z' ? d.w / 2 + .3 : .6) && eye.y > d.at[1] - .3 && eye.y < d.at[1] + d.h + .3; let a0 = 9, b0 = 9, a1 = -9, b1 = -9, behind = 0;
        for (let i = 0; i < 4; i++) { const s = (i & 1 ? 1 : -1) * d.w / 2, p = _v4.set(d.at[0] + (d.along === 'x' ? s : 0), d.at[1] + (i & 2 ? d.h : 0), d.at[2] + (d.along === 'z' ? s : 0), 1).applyMatrix4(vp); if (p.w < .05) { behind++; continue; } a0 = Math.min(a0, p.x / p.w); a1 = Math.max(a1, p.x / p.w); b0 = Math.min(b0, p.y / p.w); b1 = Math.max(b1, p.y / p.w); }
        if (near) { a0 = x0; a1 = x1; b0 = y0; b1 = y1; } else if (behind === 4) continue; else if (behind) { a0 = x0; a1 = x1; b0 = y0; b1 = y1; } a0 = Math.max(a0, x0); a1 = Math.min(a1, x1); b0 = Math.max(b0, y0); b1 = Math.min(b1, y1); if (a0 >= a1 || b0 >= b1) continue; visit(next, a0, b0, a1, b1, depth + 1, d); } };
    visit(from, -1.05, -1.05, 1.05, 1.05, 0); for (const v of this.rooms.values()) { v.visible = seen.has(v.id); if (v.visible) void this.ensure(v.id); if (v.mesh) v.mesh.visible = v.visible; for (const f of v.furniture) f.visible = v.visible; }
    // from the forecourt the house is seen from outside: rooms behind the open front door show through the doorway only
    lens.value.copy(eye); const out = from === 'outside' && eye.z > DOORWAY.z, open = (this.open.get('front') ?? 0) > 0; for (const v of this.rooms.values()) { v.data.gate = out && open && v.id !== 'outside' ? 1 : 0; if (v.cover) { v.cover.visible = v.visible && out; (v.cover.userData.room as RoomData).gate = open ? -1 : 0; } } return seen;
  }
  /** The model with this name; `n` counts when it stands in several places. */
  set(name: string, n = 0): SetPiece { return this.sets.filter((p) => p.name === name)[n]; }
  /** Moves the parts of all models and lights the ones that can be seen. */
  update(dt: number, storm: number) { for (const v of this.rooms.values()) if (v.visible && v.furniture.length) { v.box.getCenter(_v3).y = v.box.min.y + 1.5; this.probe(_v3, v.id, v.probe, storm); } for (const p of this.sets) { const seen = p.def.rooms.some((r) => this.rooms.get(r)!.visible); p.update(dt, seen); if (seen && p.ready) this.probe(p.lightAt(_v3), p.room, p.probe, storm); } }
  /** Light around a point: fills the three probe vectors (xyz direction, w average) of a moving object. */
  probe(p: THREE.Vector3, id: RoomId, out: ProbeData, storm = NIGHT) {
    const v = this.rooms.get(id)!, g = v.head.grid, n = g.n, f = [0, 1, 2].map((k) => Math.min(n[k] - 1.001, Math.max(0, (p.getComponent(k) - g.o[k]) / g.s[k]))), i = f.map(Math.floor), t = f.map((x, k) => x - i[k]); const S = v.data.storm * storm, G = v.data.gas, a = _acc.fill(0);
    for (let c = 0; c < 8; c++) { const q = [c & 1, c >> 1 & 1, c >> 2], w = q.reduce((m, b, k) => m * (b ? t[k] : 1 - t[k]), 1); if (w < 1e-4) continue; const o = (((i[1] + q[1]) * n[2] + i[2] + q[2]) * n[0] + i[0] + q[0]) * 24; for (let j = 0; j < 12; j++) a[j] += w * (v.sh[o + j] * S + v.sh[o + 12 + j] * G); } out.r.fromArray(a, 0); out.g.fromArray(a, 4); out.b.fromArray(a, 8);
  }
}
const _m = new THREE.Matrix4(), _v4 = new THREE.Vector4(), _v3 = new THREE.Vector3(), _acc = new Float32Array(12);
