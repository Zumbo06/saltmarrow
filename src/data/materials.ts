// Surface layers of the two house texture arrays. `size` is how many metres one tile covers; `kit` names the material of the building kit a layer is taken from.
export type Sound = 'stone' | 'wood' | 'metal' | 'soft' | 'glass' | 'flesh' | 'soil';
const l = <T extends string>(name: T, size: number, sound: Sound, kit?: string) => ({ name, size, sound, kit });
export const LAYERS = [
  l('plaster_green', 2.4, 'stone'), l('plaster_pale', 2, 'stone', 'm_plaster'), l('paper_green', .5, 'stone', 'm_paperG'), l('paper_red', .5, 'stone', 'm_paperR'),
  l('mahogany', 1, 'wood', 'm_mahog'), l('parquet', 1, 'wood', 'm_parquet'), l('boards', 2, 'wood', 'm_oak'), l('marble', 2, 'stone', 'm_checker'),
  l('flagstone', 2, 'stone', 'm_paving'), l('tiles', 1, 'glass', 'm_tileW'), l('tiles_green', 1, 'glass', 'm_tileG'), l('brick', 2, 'stone', 'm_brick'), l('blocks', 2, 'stone', 'm_cellar'), l('tin', 1, 'metal', 'm_tin'),
  l('carpet', 1, 'soft', 'm_carpet'), l('brass', 1, 'metal', 'm_brass'), l('iron', 1, 'metal', 'm_iron'), l('silver', .6, 'metal'),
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
/** Layer of a building kit material. */
export const FROM_KIT = Object.fromEntries(LAYERS.filter((x) => x.kit).map((x) => [x.kit, x.name])) as Record<string, Layer>;
export const tileSize = (l: Layer) => l === 'decal' ? 1 : LAYERS[LAYER[l]].size;
export const soundOf = (l: Layer): Sound => l === 'decal' ? 'soft' : LAYERS[LAYER[l]].sound;
