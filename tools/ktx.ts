// Writes KTX2 files with Zstandard supercompression from ready-made block data.
import { write, createDefaultContainer, KHR_DF_MODEL_RGBSDA, KHR_SUPERCOMPRESSION_ZSTD } from 'three/addons/libs/ktx-parse.module.js';
import { zstdCompressSync, constants } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const VK = { BC5: 141, BC6H: 131, BC7: 145, BC7_SRGB: 146 } as const;

/** levels[mip][layer] is the block data of one image. */
export function writeKTX2(file: string, format: keyof typeof VK, w: number, h: number, levels: Uint8Array[][]): number {
  const c = createDefaultContainer() as any, layers = levels[0].length;
  c.vkFormat = VK[format]; c.typeSize = 1; c.pixelWidth = w; c.pixelHeight = h; c.pixelDepth = 0;
  c.layerCount = layers > 1 ? layers : 0; c.faceCount = 1; c.levelCount = levels.length;
  c.supercompressionScheme = KHR_SUPERCOMPRESSION_ZSTD;
  const model = { BC5: 132, BC6H: 133, BC7: 134, BC7_SRGB: 134 }[format] ?? KHR_DF_MODEL_RGBSDA;
  c.dataFormatDescriptor = [{ vendorId: 0, descriptorType: 0, versionNumber: 2, colorModel: model, colorPrimaries: 1, transferFunction: format === 'BC7_SRGB' ? 2 : 1, flags: 0, texelBlockDimension: [3, 3, 0, 0], bytesPlane: [0, 0, 0, 0, 0, 0, 0, 0], samples: [{ bitOffset: 0, bitLength: 127, channelType: 0, samplePosition: [0, 0, 0, 0], sampleLower: 0, sampleUpper: 0xffffffff }] }];
  c.levels = levels.map((ls) => {
    const raw = ls.length === 1 ? ls[0] : new Uint8Array(ls.reduce((n, l) => n + l.byteLength, 0));
    if (ls.length > 1) { let o = 0; for (const l of ls) { raw.set(l, o); o += l.byteLength; } }
    return { levelData: new Uint8Array(zstdCompressSync(raw, { params: { [constants.ZSTD_c_compressionLevel]: 15 } })), uncompressedByteLength: raw.byteLength };
  });
  const bytes = write(c); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, bytes); return bytes.byteLength;
}
