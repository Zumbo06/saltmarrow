// Surface layers of the two house texture arrays. `size` is how many metres one tile covers.
export type Sound = 'stone' | 'wood' | 'metal' | 'soft' | 'glass' | 'flesh' | 'soil';
const l = <T extends string>(name: T, size: number, sound: Sound, metal = 0) => ({ name, size, sound, metal });
export const LAYERS = [
  l('plaster_green', 2.4, 'stone'), l('plaster_pale', 2.4, 'stone'), l('paper_green', 1.2, 'stone'), l('paper_red', 1.2, 'stone'),
  l('mahogany', 1, 'wood'), l('parquet', 1.4, 'wood'), l('boards', 1.6, 'wood'), l('marble', 2, 'stone'),
  l('flagstone', 2.4, 'stone'), l('tiles', .9, 'glass'), l('brick', 1.8, 'stone'), l('blocks', 3, 'stone'),
  l('carpet', 1.2, 'soft'), l('brass', .6, 'metal', 1), l('iron', .8, 'metal'), l('silver', .6, 'metal', 1),
  l('enamel', .8, 'glass'), l('leather', .4, 'soft'), l('linen', .3, 'soft'), l('wool', .3, 'soft'),
  l('books', 1, 'wood'), l('soil', .8, 'soil'), l('leaf', 1, 'soil'), l('salt', .6, 'stone'),
  l('flesh', .8, 'flesh'), l('paper', .6, 'soft'), l('coal', .8, 'stone'), l('painting', 1, 'wood'),
  // from the manor model, which brings its own coordinates; plain grey until it exists
  l('m_wall', 1, 'stone'), l('m_trim', 1, 'stone'), l('m_paving', 1, 'stone'), l('m_slate', 1, 'stone'),
  l('m_copper', 1, 'metal'), l('m_iron', 1, 'metal'), l('m_wood', 1, 'wood'), l('m_ground', 1, 'soil'),
  l('m_rock', 1, 'stone'), l('m_glass', 1, 'glass'), l('m_lit', 1, 'glass'),
] as const;
/** `decal` is not a tile: it reads the picture atlas with its own coordinates. */
export type Layer = (typeof LAYERS)[number]['name'] | 'decal';
export const DECAL = LAYERS.length;
export const LAYER = { ...Object.fromEntries(LAYERS.map((x, i) => [x.name, i])), decal: DECAL } as Record<Layer, number>;
export const tileSize = (l: Layer) => l === 'decal' ? 1 : LAYERS[LAYER[l]].size;
export const soundOf = (l: Layer): Sound => l === 'decal' ? 'soft' : LAYERS[LAYER[l]].sound;
