// Furniture: everything of one kit that stands in a room is one mesh with the light that was baked for it, so a full room
// costs one draw for each kit, one for its paintings, one for its glass and one for its flames.
import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { glassMaterial, glowMaterial, SetMaterial, type ProbeData, type RoomData } from './material.ts';
import { loadPicture } from './pictures.ts';

export type Kind = 'main' | 'picture' | 'glass' | 'lamp' | 'fire' | 'ember';
/** One mesh of house.json. `at` is offset, length and bytes per vertex in the file of the room. */
export interface Furniture { kit: string; kind: Kind; nv: number; ni: number; min: number[]; scale: number; at: Record<string, [number, number, number]> }
const GLOW: Partial<Record<Kind, [number, number, number]>> = { lamp: [1, .62, .26], fire: [1, .24, .04], ember: [.16, .018, .002] };
const made = new Map<string, Promise<THREE.Material>>();
function material(f: Furniture, reflections: THREE.Texture, moving = false): Promise<THREE.Material> {
  const key = f.kind === 'main' || f.kind === 'picture' ? f.kit + f.kind + (moving ? ' moving' : '') : f.kind; let m = made.get(key); if (!m) made.set(key, m = (async () => {
    if (f.kind === 'glass') return glassMaterial(reflections); const c = GLOW[f.kind]; if (c) return glowMaterial('gas', new THREE.Color(...c), null);
    const url = `models/${f.kit}`; if (f.kind === 'picture') return new SetMaterial({ color: await loadPicture(`${url}_pictures.jpg`, 'color'), normal: null, orm: null }, reflections, 'fixed');
    const [color, normal, orm] = await Promise.all([loadPicture(`${url}_color.jpg`, 'color'), loadPicture(`${url}_normal.jpg`, 'normal'), loadPicture(`${url}_orm.jpg`, 'orm')]); return new SetMaterial({ color, normal, orm }, reflections, moving || 'fixed');
  })()); return m;
}
function geometry(f: Furniture, file: Uint8Array) {
  const g = new THREE.BufferGeometry(), get = (n: string, count: number, mode: string) => { const [o, l, s] = f.at[n], out = new Uint8Array(count * s); MeshoptDecoder.decodeGltfBuffer(out, count, s, file.subarray(o, o + l), mode); return out.buffer; };
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(get('index', f.ni, 'TRIANGLES')), 1)); g.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(get('position', f.nv, 'ATTRIBUTES')), 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(get('normal', f.nv, 'ATTRIBUTES')), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(get('uv', f.nv, 'ATTRIBUTES')), 2, true)); for (const k of ['litA', 'litB']) if (f.at[k]) g.setAttribute(k, new THREE.BufferAttribute(new Uint8Array(get(k, f.nv, 'ATTRIBUTES')), 4, true)); return g;
}
const holder = (f: Furniture, g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.name = `${f.kit || f.kind}`; o.position.fromArray(f.min); o.scale.setScalar(f.scale); o.matrixAutoUpdate = false; o.updateMatrix(); o.castShadow = o.receiveShadow = f.kind === 'main'; return o; };
/** Parts of the kits that move, such as door leaves. Every call of the function that comes back makes another copy. */
export async function loose(index: Record<string, Furniture[]>, file: Uint8Array, reflections: THREE.Texture): Promise<(name: string) => THREE.Object3D> {
  const all = new Map(await Promise.all(Object.entries(index).map(async ([name, list]) => [name, await Promise.all(list.map(async (f) => { const g = geometry(f, file); g.computeBoundingSphere(); g.computeBoundingBox(); return [f, g, await material(f, reflections, true)] as const; }))] as const)));
  return (name) => { const src = all.get(name); if (!src) throw new Error(`no loose part ${name}`); const o = new THREE.Object3D(); o.name = name; for (const [f, g, m] of src) o.add(holder(f, g, m)); return o; };
}
export async function furnish(list: Furniture[], file: Uint8Array, reflections: THREE.Texture, room: RoomData, probe: ProbeData, bounds: THREE.Box3): Promise<THREE.Mesh[]> {
  return Promise.all(list.map(async (f) => {
    const g = geometry(f, file), m = holder(f, g, await material(f, reflections)), c = bounds.getCenter(new THREE.Vector3()); g.boundingSphere = new THREE.Sphere(c.sub(m.position).divideScalar(f.scale), bounds.getSize(new THREE.Vector3()).length() / 2 / f.scale + .3); g.boundingBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
    m.userData = { room, probe, glow: 1 }; m.visible = false; return m;
  }));
}
