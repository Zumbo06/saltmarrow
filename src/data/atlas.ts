// Pictures that carry meaning and belong to the walls: the flood gauge and the enamel plates. Pixel rectangles [x, y, w, h] in one square atlas.
export const ATLAS_SIZE = 1024;
const cells = [['flood', [0, 0, 128, 1024]], ['plate_lodge', [128, 0, 192, 96]], ['tag_a', [128, 96, 64, 96]], ['tag_b', [192, 96, 64, 96]], ['tag_c', [256, 96, 64, 96]]] as const;
export type Decal = (typeof cells)[number][0];
export const ATLAS = Object.fromEntries(cells) as unknown as Record<Decal, readonly [number, number, number, number]>;
