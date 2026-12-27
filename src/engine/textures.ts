// Loads the block-compressed KTX2 files made by tools/ktx.ts straight to the GPU format, without a transcoder.
import * as THREE from 'three/webgpu';
import type { Picture } from './unpack.worker.ts';

const FORMAT: Record<number, [THREE.CompressedPixelFormat, THREE.TextureDataType, boolean]> = { 141: [THREE.RED_GREEN_RGTC2_Format, THREE.UnsignedByteType, false], 131: [THREE.RGB_BPTC_UNSIGNED_Format, THREE.HalfFloatType, false], 145: [THREE.RGBA_BPTC_Format, THREE.UnsignedByteType, false], 146: [THREE.RGBA_BPTC_Format, THREE.UnsignedByteType, true] };
export let downloaded = 0;
export async function bytes(url: string): Promise<Uint8Array<ArrayBuffer>> { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const b = new Uint8Array(await r.arrayBuffer()); downloaded += b.byteLength; return b; }

const waiting = new Map<number, { ok: (p: Picture & { bitmap?: ImageBitmap }) => void; no: (e: Error) => void }>(); let next = 0;
const crew = Array.from({ length: 3 }, () => { const w = new Worker(new URL('./unpack.worker.ts', import.meta.url), { type: 'module' }); w.onmessage = ({ data }: MessageEvent<{ id: number; p?: Picture & { bitmap?: ImageBitmap }; error?: string }>) => { const j = waiting.get(data.id)!; waiting.delete(data.id); if (data.p) { downloaded += data.p.size; j.ok(data.p); } else j.no(new Error(data.error)); }; return w; });
/** Paths are relative to the page, but a worker resolves them from its own address. */
const unpack = (url: string) => new Promise<Picture & { bitmap?: ImageBitmap }>((ok, no) => { const id = next++; waiting.set(id, { ok, no }); crew[id % crew.length].postMessage({ id, url: new URL(url, document.baseURI).href }); });
/** An ordinary picture, unpacked beside the game. */
export const decoded = async (url: string) => (await unpack(url)).bitmap!;
type Mip = { data: Uint8Array<ArrayBuffer>; width: number; height: number };
const levels = (p: Picture): Mip[] => p.mips.map((data, i) => ({ data, width: Math.max(1, p.w >> i), height: Math.max(1, p.h >> i) }));
/** Once the graphics card has a picture, the copy in memory is let go. */
const release = (t: THREE.Texture) => { t.onUpdate = () => { for (const m of t.mipmaps as unknown as Mip[]) m.data = new Uint8Array(0); t.onUpdate = null; }; };

export async function loadKTX(url: string, o: { repeat?: boolean; aniso?: number; /** a sharper level will be added later */ keep?: boolean } = {}): Promise<THREE.CompressedTexture | THREE.CompressedArrayTexture> {
  const p = await unpack(url), mips = levels(p), [format, type, srgb] = FORMAT[p.format];
  const t = p.layers > 0 ? new THREE.CompressedArrayTexture(mips as never, p.w, p.h, p.layers, format, type) : new THREE.CompressedTexture(mips as never, p.w, p.h, format, type);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.minFilter = mips.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = o.aniso ?? 1; t.generateMipmaps = false; t.flipY = false; t.needsUpdate = true; if (!o.keep) release(t); return t;
}
/** Adds the sharpest level, which comes in a file of its own, to a picture that is already in use. */
export async function sharpen(t: THREE.CompressedTexture | THREE.CompressedArrayTexture, url: string) { const p = await unpack(url), i = t.image as { width: number; height: number }; t.dispose(); i.width = p.w; i.height = p.h; t.mipmaps = [...levels(p), ...t.mipmaps as unknown as Mip[]] as never; release(t); t.needsUpdate = true; }
