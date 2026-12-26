// Fetches a KTX2 file and unpacks its Zstandard blocks beside the game, so streaming a room never holds up a frame.
import { read } from 'three/addons/libs/ktx-parse.module.js';
import { ZSTDDecoder } from 'three/addons/libs/zstddec.module.js';

export interface Picture { format: number; w: number; h: number; layers: number; mips: Uint8Array<ArrayBuffer>[]; size: number }
const zstd = new ZSTDDecoder(), ready = zstd.init();
self.onmessage = async (e: MessageEvent<{ id: number; url: string }>) => {
  const { id, url } = e.data; try {
    const [r] = await Promise.all([fetch(url), ready]); if (!r.ok) throw new Error(`${url}: ${r.status}`); const b = new Uint8Array(await r.arrayBuffer()), k = read(b);
    const mips = (k.levels as { levelData: Uint8Array; uncompressedByteLength: number }[]).map((l) => zstd.decode(l.levelData, l.uncompressedByteLength) as Uint8Array<ArrayBuffer>), p: Picture = { format: k.vkFormat, w: k.pixelWidth, h: k.pixelHeight, layers: k.layerCount, mips, size: b.byteLength };
    self.postMessage({ id, p }, { transfer: mips.map((m) => m.buffer) });
  } catch (err) { self.postMessage({ id, error: String(err) }); }
};
