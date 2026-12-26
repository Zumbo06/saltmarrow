// Pictures that carry meaning: birds, dials, labels and papers. Pixel rectangles [x, y, w, h] in one square atlas.
export const ATLAS_SIZE = 2048;
const row = <T extends string>(names: readonly T[], x: number, y: number, w: number, h = w) => names.map((n, i) => [n, [x + i * w, y, w, h]] as const);
const cells = [
  ...row(['bird_heron', 'bird_crow', 'bird_owl', 'bird_gull', 'bird_wren', 'bird_swan'] as const, 0, 0, 256),
  ...row(['clock', 'watch'] as const, 1536, 0, 256),
  ...row(['ring_moon', 'ring_hour', 'ring_water'] as const, 0, 256, 512),
  ...row(['dial_arm', 'dial_door'] as const, 1536, 256, 256), ...row(['dial_pressure', 'dial_water'] as const, 1536, 512, 256),
  ...row(['service', 'almanac', 'notes'] as const, 0, 768, 512, 640),
  ...row(['tag_a', 'tag_b', 'tag_c', 'tag_i', 'tag_ii', 'tag_iii', 'tag_iv', 'inspect'] as const, 1536, 768, 64, 96),
  ...row(['label1', 'label2', 'label3'] as const, 1536, 864, 170, 128),
  ...row(['flood'] as const, 1536, 992, 128, 1056), ...row(['plate_lift', 'plate_lodge'] as const, 1664, 992, 192, 96), ...row(['box_lead', 'box_steel'] as const, 1664, 1088, 192, 128),
  ...row(['box_buck', 'box_phos'] as const, 1664, 1216, 192, 128), ...row(['salts', 'tonic'] as const, 1664, 1344, 192, 160), ...row(['voices', 'board'] as const, 1664, 1504, 192, 160),
  ...row(['closure'] as const, 0, 1408, 512, 640), ...row(['xray'] as const, 512, 1408, 640, 640), ...row(['keys', 'ledger'] as const, 1152, 1408, 192, 320), ...row(['portrait'] as const, 1152, 1728, 256, 320),
] as const;
export type Decal = (typeof cells)[number][0];
export const ATLAS = Object.fromEntries(cells) as unknown as Record<Decal, readonly [number, number, number, number]>;
