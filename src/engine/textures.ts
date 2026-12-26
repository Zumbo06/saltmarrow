// Loads the block-compressed KTX2 files made by tools/ktx.ts straight to the GPU format, without a transcoder.
import * as THREE from 'three/webgpu';
import { read } from 'three/addons/libs/ktx-parse.module.js';
import { ZSTDDecoder } from 'three/addons/libs/zstddec.module.js';

const zstd = new ZSTDDecoder(), ready = zstd.init();
const FORMAT: Record<number, [THREE.CompressedPixelFormat, THREE.TextureDataType, boolean]> = { 141: [THREE.RED_GREEN_RGTC2_Format, THREE.UnsignedByteType, false], 131: [THREE.RGB_BPTC_UNSIGNED_Format, THREE.HalfFloatType, false], 145: [THREE.RGBA_BPTC_Format, THREE.UnsignedByteType, false], 146: [THREE.RGBA_BPTC_Format, THREE.UnsignedByteType, true] };
export let downloaded = 0;
export async function bytes(url: string): Promise<Uint8Array<ArrayBuffer>> { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const b = new Uint8Array(await r.arrayBuffer()); downloaded += b.byteLength; return b; }

export async function loadKTX(url: string, o: { repeat?: boolean; aniso?: number } = {}): Promise<THREE.CompressedTexture | THREE.CompressedArrayTexture> {
  const [b] = await Promise.all([bytes(url), ready]), k = read(b), [format, type, srgb] = FORMAT[k.vkFormat], layers = Math.max(1, k.layerCount);
  const mips = (k.levels as { levelData: Uint8Array; uncompressedByteLength: number }[]).map((l, i) => ({ data: zstd.decode(l.levelData, l.uncompressedByteLength), width: Math.max(1, k.pixelWidth >> i), height: Math.max(1, k.pixelHeight >> i) }));
  const t = k.layerCount > 0 ? new THREE.CompressedArrayTexture(mips as never, k.pixelWidth, k.pixelHeight, layers, format, type) : new THREE.CompressedTexture(mips as never, k.pixelWidth, k.pixelHeight, format, type);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.minFilter = mips.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = o.aniso ?? 1; t.generateMipmaps = false; t.flipY = false; t.needsUpdate = true; return t;
}
