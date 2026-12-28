// The house is data, not code. The geometry builder, the light baker, the game, the paper plan and the lock test
// all read this file. Metres; x east, y up, z south. Every number that the design document fixes is marked GDD.

export type Vec3 = [number, number, number];
export type RoomId =
  | 'outside' | 'hall' | 'lodge' | 'dining' | 'kitchen' | 'trophy' | 'conservatory' | 'landing' | 'library' | 'tobias'
  | 'hiddenstair' | 'cellarstair' | 'cellar' | 'boiler' | 'theatre' | 'barstair' | 'barlobby' | 'lift' | 'well';

export interface Window { wall: 'n' | 's' | 'e' | 'w'; at: number; sill: number; w: number; h: number; /** only an opening: a storm window from Assets/ stands in it, baked with its shutters closed */ shutter?: boolean }
export interface Lamp { at: Vec3; kind: 'sconce' | 'gasolier' | 'table' | 'fire' | 'pipe' | 'bulkhead' | 'xray' | 'post'; power: number; dir?: 'n' | 's' | 'e' | 'w' }
export interface Room {
  id: RoomId; name: string;
  /** Sheet of the paper plan: ground, upper, basement, or none. */
  plan: 'ground' | 'upper' | 'basement' | null;
  /** x0, y0, z0, x1, y1, z1 of the inner volume. */
  box: [number, number, number, number, number, number];
  /** One of the 13 spaces of the GDD, or a passage between them. */
  space: boolean;
  reverb: { seconds: number; damp: number; wet: number };
  floor: 'marble' | 'wood' | 'stone' | 'carpet' | 'water' | 'iron' | 'tile';
  windows: Window[]; lamps: Lamp[];
}

const room = (id: RoomId, name: string, plan: Room['plan'], box: Room['box'], space: boolean, floor: Room['floor'], reverb: [number, number, number], lamps: Lamp[] = [], windows: Window[] = []): Room =>
  ({ id, name, plan, box, space, floor, reverb: { seconds: reverb[0], damp: reverb[1], wet: reverb[2] }, lamps, windows });
const G = 0, U = 4, B = -3.6, W = -18;

export const ROOMS: Room[] = [
  room('outside', 'Causeway', null, [0, -9, 10.3, 14, 9, 96], false, 'stone', [.4, .9, .06], [{ at: [3.3, 2.6, 13.1], kind: 'sconce', power: 30 }, { at: [10.7, 2.6, 13.1], kind: 'sconce', power: 30 }]),
  room('hall', 'Entrance Hall', 'ground', [0, G, 0, 14, 7.6, 10], true, 'marble', [2.1, .35, .34], [
    { at: [7, 4.7, 7.7], kind: 'gasolier', power: 95 }, { at: [.22, 2.15, 1.35], kind: 'sconce', power: 26, dir: 'e' }, { at: [.22, 2.15, 5.9], kind: 'sconce', power: 26, dir: 'e' },
    { at: [13.78, 2.15, 4.2], kind: 'sconce', power: 26, dir: 'w' }, { at: [13.78, 2.15, 9.2], kind: 'sconce', power: 20, dir: 'w' }],
    [{ wall: 's', at: 3.05, sill: .98, w: 2, h: 3, shutter: true }, { wall: 's', at: 10.95, sill: .98, w: 2, h: 3, shutter: true }, { wall: 's', at: 3.05, sill: 4.7, w: 1.3, h: 2.1 }, { wall: 's', at: 7, sill: 4.3, w: 1.7, h: 2.6 }, { wall: 's', at: 10.95, sill: 4.7, w: 1.3, h: 2.1 }]),
  room('lodge', "Porter's Lodge", 'ground', [14.3, G, 6.5, 18.3, 2.7, 9.5], true, 'wood', [.35, .8, .12], [{ at: [17.3, 1.045, 6.9], kind: 'table', power: 30 }], [{ wall: 's', at: 16.9, sill: 1.05, w: .9, h: 1.05 }]),
  room('dining', 'Dining Room', 'ground', [-11.3, G, 0, -.3, 3.6, 6], true, 'carpet', [.7, .7, .18], [
    { at: [-5.8, 2.35, 3], kind: 'gasolier', power: 46 }, { at: [-9.9, 2, 5.78], kind: 'sconce', power: 18, dir: 'n' }, { at: [-1.7, 2, 5.78], kind: 'sconce', power: 18, dir: 'n' }],
    [{ wall: 'n', at: -9.1, sill: .8, w: 1.25, h: 2.1 }, { wall: 'n', at: -5.8, sill: .8, w: 1.25, h: 2.1 }, { wall: 'n', at: -2.5, sill: .8, w: 1.25, h: 2.1 }]),
  room('kitchen', 'Kitchen', 'ground', [-20.6, G, 0, -11.6, 3.4, 6], true, 'stone', [1, .4, .24], [
    { at: [-16.1, 2.4, 3.1], kind: 'gasolier', power: 34 }, { at: [-17, .46, .66], kind: 'fire', power: 16 }, { at: [-12.1, 2, 4], kind: 'sconce', power: 16, dir: 'w' }],
    [{ wall: 'w', at: 1.9, sill: 1.25, w: 1.1, h: 1.45 }, { wall: 'w', at: 4.1, sill: 1.25, w: 1.1, h: 1.45 }]),
  room('trophy', 'Trophy Room', 'ground', [14.3, G, 0, 21.3, 3.6, 6], true, 'wood', [.6, .75, .16], [
    { at: [16, 2.05, .22], kind: 'sconce', power: 20, dir: 's' }, { at: [19.6, 2.05, 5.78], kind: 'sconce', power: 20, dir: 'n' }],
    [{ wall: 'e', at: 1.7, sill: .85, w: 1.2, h: 2 }, { wall: 'e', at: 4.5, sill: .85, w: 1.2, h: 2 }]),
  room('conservatory', 'Conservatory', 'ground', [-14.3, G, 6.3, -.3, 4.7, 15.3], true, 'stone', [.9, .3, .2], [
    { at: [-1, 2.2, 6.47], kind: 'bulkhead', power: 18, dir: 's' }, { at: [-9.6, 2.35, 6.47], kind: 'bulkhead', power: 18, dir: 's' }]),
  room('landing', 'Upper Landing', 'upper', [2, U, -3.3, 12, U + 3.2, -.3], true, 'carpet', [1.2, .5, .24], [
    { at: [5.7, U + 2, -3.08], kind: 'sconce', power: 18, dir: 's' }, { at: [10.9, U + 2, -3.08], kind: 'sconce', power: 18, dir: 's' }],
    [{ wall: 'n', at: 4.4, sill: .9, w: 1, h: 1.9 }, { wall: 'n', at: 8.3, sill: .9, w: 1, h: 1.9 }]),
  room('library', 'Library', 'upper', [12.3, U, -8.9, 22.3, U + 5.2, -1.9], true, 'wood', [.8, .8, .17], [
    { at: [17.3, U + 3.4, -5.4], kind: 'gasolier', power: 60 }, { at: [15.48, U + 1.045, -6.95], kind: 'table', power: 16 }],
    [{ wall: 'n', at: 15, sill: .9, w: 1.2, h: 1.6 }, { wall: 'n', at: 19.4, sill: .9, w: 1.2, h: 1.6 }, { wall: 'n', at: 15, sill: 3.1, w: 1.2, h: 1.6 }, { wall: 'n', at: 19.4, sill: 3.1, w: 1.2, h: 1.6 }]),
  room('tobias', "Tobias's Room", 'upper', [-3.3, U, -5.3, 1.7, U + 3, -.3], true, 'wood', [.4, .85, .12], [{ at: [1.12, U + .79, -5.06], kind: 'table', power: 13 }], [{ wall: 'w', at: -2.8, sill: .9, w: 1.1, h: 1.6 }]),
  room('hiddenstair', 'Hidden stair', null, [12.6, G, -1.6, 21.3, 6.5, -.3], false, 'stone', [.8, .4, .24], [{ at: [16.6, 4.4, -1.42], kind: 'bulkhead', power: 14, dir: 's' }]),
  room('cellarstair', 'Cellar stair', null, [-19.6, B, -1.6, -12.2, 2.4, -.3], false, 'stone', [1.1, .35, .3], [{ at: [-16, .6, -1.42], kind: 'bulkhead', power: 16, dir: 's' }]),
  room('cellar', 'Cellar Passage', 'basement', [-20.6, B, -4.4, 1.4, B + 2.8, -1.9], true, 'water', [1.8, .3, .4], [
    { at: [-17.5, B + 1.95, -4.22], kind: 'bulkhead', power: 11, dir: 's' }, { at: [-8.5, B + 1.95, -4.22], kind: 'bulkhead', power: 11, dir: 's' }, { at: [-.4, B + 1.95, -4.22], kind: 'bulkhead', power: 11, dir: 's' }]),
  room('boiler', 'Boiler Room', 'basement', [-19, B, -12.7, -9, B + 4.2, -4.7], true, 'stone', [1.6, .4, .32], [
    { at: [-14, B + 1.02, -8.62], kind: 'fire', power: 85 }, { at: [-18.82, B + 2.1, -8], kind: 'bulkhead', power: 14, dir: 'e' }, { at: [-9.18, B + 2.1, -8.6], kind: 'bulkhead', power: 14, dir: 'w' }]),
  room('theatre', 'Operating Theatre', 'basement', [-7.5, B, -13.7, 1.5, B + 3.4, -4.7], true, 'tile', [1.5, .25, .32], [
    { at: [-7.32, B + 2.1, -7.6], kind: 'bulkhead', power: 13, dir: 'e' }, { at: [1.32, B + 2.1, -11.4], kind: 'bulkhead', power: 13, dir: 'w' }, { at: [-2.82, B + 2.02, -9.7], kind: 'xray', power: 26 }]),
  room('barstair', 'Barred stair', null, [1.7, B, -3.9, 9.1, 2.4, -2.6], false, 'stone', [1.1, .35, .3], [{ at: [6, .4, -3.72], kind: 'bulkhead', power: 16, dir: 's' }]),
  room('barlobby', 'Barred lobby', null, [9.4, G, -3.9, 11, 2.4, -.3], false, 'stone', [.6, .4, .24]),
  room('lift', 'Lift shaft', null, [1.25, W, 0, 5.35, -.05, 2.85], false, 'iron', [1.4, .3, .32]),
  room('well', 'The Well', null, [-8.15, W, 3, 13.85, W + 9, 25], true, 'water', [4.2, .3, .5], [
    ...[-1, 1].flatMap((x) => [-1, 1].map((z): Lamp => ({ at: [2.85 + x * 9.2, W + 2.4, 14 + z * 5.1], kind: 'pipe', power: 60 }))), ...[90, 150, 270].map((d): Lamp => ({ at: wellAt(d, 10, 2.365), kind: 'post', power: 24 }))]),
];
export const ROOM = Object.fromEntries(ROOMS.map((r) => [r.id, r])) as Record<RoomId, Room>;
export const ROOM_INDEX = Object.fromEntries(ROOMS.map((r, i) => [r.id, i])) as Record<RoomId, number>;

/** GDD: once the boiler is lit, steam leaks across two corridors. Where, and which way it blows. */
export const LEAKS: { room: RoomId; at: [number, number, number]; dir: [number, number, number] }[] = [{ room: 'cellar', at: [-10.6, -2.35, -4.3], dir: [.12, .1, 1] }, { room: 'cellarstair', at: [-14.6, .75, -1.5], dir: [0, .15, 1] }];
export type ItemId =
  | 'heron_key' | 'eel_key' | 'crank_handle' | 'galvanic_cell' | 'cylinder1' | 'cylinder2' | 'cylinder3' | 'shell_loops' | 'huntsman'
  | 'bandage' | 'salts' | 'tonic' | 'lead' | 'steel' | 'buckshot' | 'phosphor';
export type Flag =
  | 'bells_done' | 'globe_done' | 'grip_done' | 'grip_failed' | 'flower_open' | 'room_cold' | 'boiler_lit' | 'cell_fitted' | 'clamp_done'
  | 'voices_done' | 'groom_out' | 'case_used' | 'shutters_down' | 'lift_down' | 'boss_dead';
export type Lock = { type: 'item'; item: ItemId; consumed: false } | { type: 'flag'; flag: Flag };

export interface Door {
  id: string; rooms: [RoomId, RoomId];
  /** Middle of the threshold. */
  at: Vec3; along: 'x' | 'z'; w: number; h: number;
  kind: 'open' | 'panel' | 'double' | 'iron' | 'shutter' | 'bookcase' | 'barred' | 'cage' | 'front';
  lock?: Lock;
  /** Side of the hinge along the wall: -1 (default) towards smaller x or z. A leaf must never swing across a narrow stair. */
  hinge?: 1;
  /** The leaf is part of a model from src/data/models.ts. */ set?: string;
  /** Loose part that swings here, and the frame around it, from the kits. Double doors add Left and Right to the name if they have two different leaves. */ leaf?: string; frame?: string; /** height of the opening where a window sits above the door */ top?: number;
  /** The side a shortcut can be opened from the first time. GDD: every shortcut opens from its far side. */
  opensFrom?: RoomId; shortcut?: true; onOpen?: string[];
}

/** The bookcase in front of the hidden stair: its width and depth, how far its back lies behind its origin, how far its middle stands before the hinge line, and how far it swings. */
export const CASE = { w: 1.52, back: .43, deep: .49, off: .405, swing: 1.2 } as const;
export const DOORS: Door[] = [
  { id: 'front', rooms: ['outside', 'hall'], at: [7, G, 10.15], along: 'x', w: 2, h: 2.62, top: 3.27, kind: 'front', leaf: 'FrontDoor', frame: 'FrontDoorFrame' },
  { id: 'hall_lodge', rooms: ['hall', 'lodge'], at: [14.15, G, 8], along: 'z', w: .98, h: 2.17, kind: 'panel', leaf: 'DoorHouse', frame: 'DoorFrame' },
  { id: 'hall_dining', rooms: ['hall', 'dining'], at: [-.15, G, 3], along: 'z', w: 1.96, h: 2.17, kind: 'double', leaf: 'DoorHouse', frame: 'DoorFrameWide' },
  { id: 'dining_kitchen', rooms: ['dining', 'kitchen'], at: [-11.45, G, 1.5], along: 'z', w: .98, h: 2.17, kind: 'panel', leaf: 'DoorService', frame: 'DoorFrame' },
  { id: 'hall_trophy', rooms: ['hall', 'trophy'], at: [14.15, G, 2.4], along: 'z', w: .98, h: 2.17, kind: 'panel', leaf: 'DoorHeronLock', frame: 'DoorFrame', lock: { type: 'item', item: 'heron_key', consumed: false } },
  { id: 'hall_conservatory', rooms: ['hall', 'conservatory'], at: [-.15, G, 8.2], along: 'z', w: 2, h: 2.45, kind: 'shutter', leaf: 'ShutterCurtain', lock: { type: 'item', item: 'crank_handle', consumed: false }, opensFrom: 'hall', onOpen: ['play:shutter_steam', 'wake:none'] },
  { id: 'garden', rooms: ['kitchen', 'conservatory'], at: [-12.95, G, 6.15], along: 'x', w: .98, h: 2.17, kind: 'barred', leaf: 'DoorConservatory', frame: 'ConservatoryDoorFrame', opensFrom: 'conservatory', shortcut: true },
  { id: 'kitchen_cellar', rooms: ['kitchen', 'cellarstair'], at: [-13.2, G, -.15], along: 'x', w: 1.4, h: 2.1, kind: 'iron', set: 'cellardoor', lock: { type: 'item', item: 'eel_key', consumed: false } },
  { id: 'cellarstair_cellar', rooms: ['cellarstair', 'cellar'], at: [-19, B, -1.75], along: 'x', w: 1.1, h: 2.05, kind: 'open' },
  { id: 'cellar_boiler', rooms: ['cellar', 'boiler'], at: [-14, B, -4.55], along: 'x', w: 1.25, h: 2.15, kind: 'iron' },
  { id: 'cellar_theatre', rooms: ['cellar', 'theatre'], at: [-3, B, -4.55], along: 'x', w: 1.8, h: 2.24, kind: 'double', leaf: 'TheatreDoor', frame: 'TheatreDoorFrame' },
  { id: 'cellar_barstair', rooms: ['cellar', 'barstair'], at: [1.55, B, -3.25], along: 'z', w: 1.2, h: 2.05, kind: 'open' },
  { id: 'barstair_barlobby', rooms: ['barstair', 'barlobby'], at: [9.25, G, -3.25], along: 'z', w: 1.2, h: 2.1, kind: 'open' },
  { id: 'barred', rooms: ['barlobby', 'hall'], at: [10.2, G, -.15], along: 'x', w: .98, h: 2.17, kind: 'barred', leaf: 'DoorBarred', frame: 'DoorFrameDark', opensFrom: 'barlobby', shortcut: true },
  { id: 'main_stairs', rooms: ['hall', 'landing'], at: [7, U, -.15], along: 'x', w: 9.4, h: 2.9, kind: 'open' },
  { id: 'landing_library', rooms: ['landing', 'library'], at: [12.15, U, -2.6], along: 'z', w: .98, h: 2.17, kind: 'panel', leaf: 'DoorHeronLock', frame: 'DoorFrame', lock: { type: 'item', item: 'heron_key', consumed: false } },
  { id: 'landing_tobias', rooms: ['landing', 'tobias'], at: [1.85, U, -1.8], along: 'z', w: .98, h: 2.17, hinge: 1, kind: 'panel', leaf: 'DoorEelLock', frame: 'DoorFrame', lock: { type: 'item', item: 'eel_key', consumed: false } },
  { id: 'library_hidden', rooms: ['library', 'hiddenstair'], at: [13.5, U, -1.75], along: 'x', w: 1, h: 2.1, hinge: 1, kind: 'bookcase', leaf: 'BookcaseTall', lock: { type: 'flag', flag: 'globe_done' }, opensFrom: 'library', shortcut: true },
  { id: 'hidden_trophy', rooms: ['hiddenstair', 'trophy'], at: [20.5, G, -.15], along: 'x', w: .98, h: 2.17, hinge: 1, kind: 'panel', leaf: 'DoorHouse', frame: 'DoorFrame', opensFrom: 'hiddenstair', shortcut: true },
  { id: 'hall_lift', rooms: ['hall', 'lift'], at: [2.85, G + .2, 2.24], along: 'x', w: 2, h: 2.35, kind: 'cage', set: 'voicelift', lock: { type: 'flag', flag: 'voices_done' } },
  { id: 'lift_well', rooms: ['lift', 'well'], at: [2.85, W + .2, 2.24], along: 'x', w: 2, h: 2.35, kind: 'cage', set: 'voicelift', lock: { type: 'flag', flag: 'lift_down' } },
];

/** Everything that can be picked up. Counts follow the ammunition budget of the GDD, room by room. */
export interface Pickup { id: string; item: ItemId; n: number; room: RoomId; at: Vec3; turn?: number; after?: Flag }
export const PICKUPS: Pickup[] = [
  { id: 'lodge_lead', item: 'lead', n: 4, room: 'lodge', at: [16.38, .77, 7.06], turn: .4 },
  { id: 'lodge_salts', item: 'salts', n: 1, room: 'lodge', at: [16.47, 1.62, 6.7] },
  { id: 'lodge_bandage', item: 'bandage', n: 1, room: 'lodge', at: [18.04, .5, 7.35], turn: .7 },
  { id: 'dining_lead', item: 'lead', n: 4, room: 'dining', at: [-9.3, .94, 5.52], turn: -.3 },
  { id: 'dining_bandage', item: 'bandage', n: 1, room: 'dining', at: [-8.85, .94, 5.5], turn: .2 },
  { id: 'kitchen_salts', item: 'salts', n: 1, room: 'kitchen', at: [-18.9, .76, 2.62] },
  { id: 'landing_lead', item: 'lead', n: 4, room: 'landing', at: [2.62, U + .02, -2.35], turn: 1.2 },
  { id: 'landing_bandage', item: 'bandage', n: 1, room: 'landing', at: [10.28, U + .92, -2.98], turn: .4 },
  { id: 'library_steel', item: 'steel', n: 4, room: 'library', at: [14.5, U + .77, -6.62], turn: .8 },
  { id: 'library_tonic', item: 'tonic', n: 1, room: 'library', at: [22.12, U + 3.8, -3.55] },
  { id: 'trophy_shells', item: 'buckshot', n: 4, room: 'trophy', at: [15.35, .43, 5.4], turn: .5 },
  { id: 'cons_lead', item: 'lead', n: 4, room: 'conservatory', at: [-10.35, .9, 6.86], turn: .2 },
  { id: 'cons_salts', item: 'salts', n: 1, room: 'conservatory', at: [-1.1, .48, 14.5] },
  { id: 'eel_key', item: 'eel_key', n: 1, room: 'conservatory', at: [-7.23, .5, 11.98], turn: .9 },
  { id: 'tobias_shells', item: 'phosphor', n: 2, room: 'tobias', at: [1.27, U + .5, -3.86], turn: .3 },
  { id: 'tobias_loops', item: 'shell_loops', n: 1, room: 'tobias', at: [-2.9, U + .92, -.6], turn: .5 },
  { id: 'cellar_lead', item: 'lead', n: 4, room: 'cellar', at: [-11.2, B + .56, -2.3], turn: .4 },
  { id: 'cellar_bandage', item: 'bandage', n: 1, room: 'cellar', at: [-5.9, B + .56, -4.0], turn: -.5 },
  { id: 'boiler_steel', item: 'steel', n: 4, room: 'boiler', at: [-9.42, B + .89, -5.98], turn: .2 },
  { id: 'boiler_shells', item: 'buckshot', n: 2, room: 'boiler', at: [-9.42, B + .89, -6.32], turn: -.3 },
  { id: 'boiler_salts', item: 'salts', n: 1, room: 'boiler', at: [-18.66, B + 1.38, -11.42] },
  { id: 'boiler_tonic', item: 'tonic', n: 1, room: 'boiler', at: [-9.5, B + .89, -6.62] },
  // more ammunition than the GDD has, all over the house: 60 more rounds and 24 more shells before the boss
  { id: 'hall_lead', item: 'lead', n: 6, room: 'hall', at: [11.75, .92, .2], turn: .3 },
  { id: 'hall_shells', item: 'buckshot', n: 2, room: 'hall', at: [12.95, .52, 8.95], turn: -.4 },
  { id: 'lodge_lead2', item: 'lead', n: 6, room: 'lodge', at: [17.42, .79, 7.1], turn: 1.1 },
  { id: 'dining_shells', item: 'buckshot', n: 2, room: 'dining', at: [-2.82, .92, 5.72], turn: .5 },
  { id: 'kitchen_lead', item: 'lead', n: 6, room: 'kitchen', at: [-17.25, .86, 2.95], turn: -.6 },
  { id: 'kitchen_shells', item: 'buckshot', n: 2, room: 'kitchen', at: [-12.05, .92, 5.55], turn: .2 },
  { id: 'landing_shells', item: 'buckshot', n: 2, room: 'landing', at: [6.35, U + .92, -3.15], turn: .3 },
  { id: 'library_lead', item: 'lead', n: 4, room: 'library', at: [14.45, U + .79, -7.15], turn: -.2 },
  { id: 'library_shells', item: 'buckshot', n: 2, room: 'library', at: [19.93, U + .74, -8.02], turn: .7 },
  { id: 'trophy_lead', item: 'lead', n: 4, room: 'trophy', at: [17.45, .74, 1.95], turn: 1.3 },
  { id: 'trophy_shells2', item: 'buckshot', n: 4, room: 'trophy', at: [18.7, .03, 5.45], turn: -.3 },
  { id: 'cons_lead2', item: 'lead', n: 4, room: 'conservatory', at: [-10.05, .92, 6.5], turn: .6 },
  { id: 'cons_steel', item: 'steel', n: 4, room: 'conservatory', at: [-.95, .5, 8.85], turn: -.8 },
  { id: 'cons_shells', item: 'buckshot', n: 2, room: 'conservatory', at: [-3.15, .54, 13.05], turn: .3 },
  { id: 'tobias_lead', item: 'lead', n: 4, room: 'tobias', at: [-1.55, U + .82, -.75], turn: .9 },
  { id: 'cellar_lead2', item: 'lead', n: 4, room: 'cellar', at: [-1, B + .03, -2.3], turn: -.4 },
  { id: 'cellar_shells', item: 'buckshot', n: 2, room: 'cellar', at: [-19.3, B + .92, -4.08], turn: .2 },
  { id: 'boiler_lead', item: 'lead', n: 4, room: 'boiler', at: [-18.4, B + .92, -5.55], turn: .5 },
  { id: 'theatre_lead', item: 'lead', n: 6, room: 'theatre', at: [-1.35, B + .5, -4.95], turn: -.3 },
  { id: 'theatre_shells', item: 'buckshot', n: 4, room: 'theatre', at: [-1.95, B + .62, -12.15], turn: .4 },
  { id: 'theatre_steel', item: 'steel', n: 4, room: 'theatre', at: [-6.15, B + .5, -4.95], turn: .8 },
  { id: 'theatre_phosphor', item: 'phosphor', n: 2, room: 'theatre', at: [.25, B + .5, -4.95], turn: -.6 },
  { id: 'barlobby_lead', item: 'lead', n: 4, room: 'barlobby', at: [10.66, .92, -2.75], turn: .3 },
  // GDD: The Well holds 24 rounds (8 steel-core), 12 shells (4 phosphor), 1 salts, 1 bandage; the last three are more than that
  ...([['lead', 8, -58], ['lead', 8, 62], ['steel', 8, 158], ['buckshot', 4, -28], ['buckshot', 4, 118], ['phosphor', 4, -118], ['salts', 1, 30], ['bandage', 1, -150], ['lead', 8, 140], ['steel', 4, 90], ['buckshot', 4, 200]] as [ItemId, number, number][])
    .map(([item, n, deg], i): Pickup => ({ id: `well_${i}`, item, n, room: 'well', at: wellAt(deg, 10.25, .52), turn: i * .7 })),
];

/** The lift stands free in the hall; its whole platform sinks to the Well, and the same gate opens there. */
export const LIFT = { at: [2.85, 0, 1.3] as Vec3, depth: 18 };
/** Where the player starts, at the seaward end of the causeway. */
export const START = { at: [5.75, -7.36, 58] as Vec3, yaw: -.03 };
/** Point on the ring of the Well. 0 degrees is the lift (north), angles grow towards the west. */
export const WELL = { centre: [2.85, W, 14] as Vec3, inner: 7, outer: 11, pillars: [60, 180, 300], pillarRadius: 9.1, valves: [32, 108, 212, 288], wheel: 225, /** what the Household hangs from */ anchors: [30, 90, 150, 210, 270, 330], anchorRadius: 6.3, engine: 258 }; // GDD: 22 m across, 4 m walkway, three pillars, four valves
/** The grating in the walkway in front of the lift: metres from the middle of the shaft, and half its opening. */
export const GRATE = { r: 8.9, half: 1.17 };
/** GDD: one pale shape that takes nine seconds to pass under a grating. Metres long and thick, and how deep its middle lies. */
export const DEEP = { long: 28, thick: 1.2, deep: 2.6, seconds: 9 };
/** How far the water stands below the walkway. */
export const WATER = 1.25;
export function wellAt(deg: number, r: number, y = 0): Vec3 { const a = deg * Math.PI / 180; return [2.85 - Math.sin(a) * r, W + y, 14 - Math.cos(a) * r]; }

export type EnemyKind = 'footman' | 'hound' | 'groom';
export interface Spawn { id: string; kind: EnemyKind; room: RoomId; at: Vec3; face: number; habit: 'tray' | 'lamp' | 'dust' | 'stand' | 'sleep' | 'mounted' | 'pace' | 'fold'; to?: Vec3; when?: Flag; /** another body on the same bones */ model?: string; /** share of the usual health */ health?: number }
/** The Groom's stall behind the north wall of the theatre: middle of its doors, their width and height, and how deep it goes. */
export const STALL = { at: [-5.4, B, -13.7] as Vec3, w: 2.36, h: 2.92, deep: 3.1 };
/** The plinth of the mounted Hound in the trophy room, and which way the Hound looks. */
export const PLINTH = { at: [20.2, G, 4.7] as Vec3, face: -2.3, long: 1.5, wide: .85, top: .32 };
/** GDD: 10 Footmen, 5 Hounds and 1 Groom before the boss. `when` marks those that arrive later. */
export const SPAWNS: Spawn[] = [
  { id: 'k1', kind: 'footman', room: 'kitchen', at: [-17.9, G, 1.75], face: Math.PI, habit: 'tray', to: [-15.2, G, 4.35] },
  { id: 'l1', kind: 'footman', room: 'landing', at: [9.3, U, -1.6], face: -1.2, habit: 'lamp', to: [5.4, U, -1.7] },
  { id: 'b1', kind: 'footman', room: 'library', at: [20.5, U, -6.9], face: 1.9, habit: 'dust', to: [20.6, U, -3.2] },
  { id: 't1', kind: 'hound', room: 'trophy', at: [PLINTH.at[0], PLINTH.top, PLINTH.at[2]], face: PLINTH.face, habit: 'mounted', when: 'grip_failed' },
  { id: 'c1', kind: 'hound', room: 'conservatory', at: [-12.95, G, 10.9], face: 1.4, habit: 'sleep' },
  { id: 'c2', kind: 'hound', room: 'conservatory', at: [-3.4, G, 14.2], face: 2.8, habit: 'sleep' },
  { id: 'c3', kind: 'hound', room: 'conservatory', at: [-3.45, G, 9.35], face: -1.7, habit: 'sleep' },
  { id: 'o1', kind: 'hound', room: 'tobias', at: [-1.1, U, -2.05], face: 1.1, habit: 'sleep' },
  { id: 'p1', kind: 'footman', room: 'cellar', at: [-10.2, B, -3.3], face: -1.57, habit: 'pace', to: [-16.8, B, -3.1] },
  { id: 'p2', kind: 'footman', room: 'cellar', at: [-4.6, B, -2.9], face: 1.57, habit: 'pace', to: [.2, B, -3.1] },
  { id: 'r1', kind: 'footman', room: 'cellar', at: [-15.6, B, -3.4], face: 0, habit: 'stand', when: 'boiler_lit' },
  { id: 'g1', kind: 'groom', room: 'theatre', at: [-5.4, B, -15.05], face: 0, habit: 'fold', when: 'groom_out' },
  { id: 'h1', kind: 'footman', room: 'hall', at: [2.4, G, 6.9], face: 1.2, habit: 'pace', to: [4.4, G, 8.9], when: 'boiler_lit', model: 'guest_thole' },
  { id: 'h2', kind: 'footman', room: 'hall', at: [11.8, G, 6.6], face: -1.4, habit: 'pace', to: [10.6, G, 3], when: 'boiler_lit', model: 'guest_merrow' },
  { id: 'h3', kind: 'footman', room: 'hall', at: [4.4, G, 5.1], face: 0, habit: 'tray', to: [1.7, G, 4.3], when: 'boiler_lit', model: 'guest_vane' },
  { id: 'd1', kind: 'footman', room: 'dining', at: [-3.2, G, 1.2], face: 1.57, habit: 'tray', to: [-8, G, 1.2], when: 'boiler_lit', model: 'guest_pryce' },
];

/** Fixed interactive places. `face` is the direction the object looks. */
export const SPOTS = {
  recorder: { room: 'lodge', at: [15.36, 1.12, 7.05] as Vec3 },
  serviceCard: { room: 'dining', at: [-3.9, .774, 3.42] as Vec3 },
  bellBoard: { room: 'kitchen', at: [-17, 1.6, 5.35] as Vec3 },
  hatch: { room: 'kitchen', at: [-17, .5, 5.6] as Vec3 },
  saltLine: { room: 'hall', at: [.03, 1.42, 6.75] as Vec3 },
  watch: { room: 'landing', at: [4.45, U + .12, -2.83] as Vec3 },
  almanac: { room: 'library', at: [14.96, U + .8, -6.86] as Vec3 },
  globe: { room: 'library', at: [18.6, U, -5.6] as Vec3 },
  grip: { room: 'trophy', at: [17.55, 1.4, 5.43] as Vec3 },
  manifold: { room: 'conservatory', at: [-6.7, 1.15, 6.4] as Vec3 },
  notes: { room: 'conservatory', at: [-9.72, .885, 6.62] as Vec3 },
  flower: { room: 'conservatory', at: [-11.7, .42, 13.2] as Vec3 },
  /** Where cylinder 2 is taken once the petals are open: held out towards the path. */
  flowerMouth: { room: 'conservatory', at: [-11.35, 1.42, 13.2] as Vec3 },
  boiler: { room: 'boiler', at: [-14, B, -9.3] as Vec3 },
  cellRack: { room: 'boiler', at: [-15.36, B + 1.0, -9] as Vec3 },
  table: { room: 'theatre', at: [-3, B + .92, -9.4] as Vec3 },
  xray: { room: 'theatre', at: [-1.58, B + 1.32, -9.58] as Vec3 },
  surgeonCase: { room: 'theatre', at: [1.44, B + 1.35, -7.6] as Vec3 },
  voiceLock: { room: 'hall', at: [4.65, 1.4, 1.75] as Vec3 },
  liftLever: { room: 'hall', at: [2.85, 1.3, .3] as Vec3 },
} satisfies Record<string, { room: RoomId; at: Vec3 }>;

// ---------------------------------------------------------------- puzzles (answers are fixed in the demo, GDD)

export const BIRDS = ['heron', 'owl', 'swan', 'crow', 'gull', 'cormorant'] as const;
export type Bird = (typeof BIRDS)[number];
/** Seats of the dinner in the order of the chairs in the model: south side west to east, then north side. The seventh chair is empty and its medal blank. */
export const GUESTS: { name: string; bird: Bird; seat: Vec3; face: number; /** middle of the place card, x and z */ card: [number, number] }[] = [
  { name: 'Mrs Pryce', bird: 'heron', seat: [-7.05, 0, 3.86], face: Math.PI, card: [-7.05, 3.236] },
  { name: 'Captain Thole', bird: 'owl', seat: [-5.8, 0, 3.88], face: Math.PI, card: [-5.831, 3.256] },
  { name: 'Lady Ashcombe', bird: 'swan', seat: [-4.55, 0, 3.86], face: Math.PI, card: [-4.525, 3.236] },
  { name: 'Judge Merrow', bird: 'crow', seat: [-7.05, 0, 2.14], face: 0, card: [-7.031, 2.764] },
  { name: 'Dr Lisle', bird: 'gull', seat: [-5.8, 0, 2.13], face: 0, card: [-5.8, 2.754] },
  { name: 'Miss Vane', bird: 'cormorant', seat: [-4.55, 0, 2.14], face: 0, card: [-4.587, 2.763] },
];
export const BELL_ORDER: Bird[] = ['swan', 'crow', 'cormorant', 'owl'];
export const MOONS = ['new', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full', 'waning gibbous', 'last quarter', 'waning crescent'] as const;
/** The night the shaft rose: waning gibbous moon, four o'clock, water at seven feet. */
export const TIDE = { moon: 5, hour: 4, water: 7 };
/** The almanac's page for that October: day, moon (its place in MOONS), high and low water in whole feet. The water stood at seven
 *  on one night only, two days after the full moon, as spring tides do. tools/papers.ts prints the page from this. */
export const ALMANAC: [day: number, moon: number, high: number, low: number][] = [
  [17, 0, 5, 1], [18, 0, 6, 1], [19, 1, 6, 1], [20, 1, 5, 1], [21, 2, 4, 2], [22, 2, 4, 2], [23, 3, 4, 2], [24, 3, 5, 1],
  [25, 4, 5, 1], [26, 4, 6, 1], [27, 5, 7, 0], [28, 5, 6, 1], [29, 6, 5, 1], [30, 6, 4, 2], [31, 7, 4, 2], [1, 7, 5, 1],
];
export const NIGHT_IT_ROSE = 27;
/** GDD: arm and door start at 50; the arm must reach 0 while the door stays above 25. */
export const GRIP = { start: 50, floor: 25, valves: { A: { arm: -30, door: -10 }, B: { arm: -20, door: -30 }, C: { arm: 0, door: 20 } } } as const;
/** Valve to bed, as the gardener drew it. Cooling the flower's bed wakes only the hound that sleeps on it. */
export const PIPES: { n: string; bed: string; hound?: string }[] = [{ n: 'A', bed: 'ferns', hound: 'c2' }, { n: 'B', bed: 'the flower', hound: 'c1' }, { n: 'C', bed: 'orchids', hound: 'c3' }];
export const FLOWER_PIPE = 1;
/** The clamps over Tobias's chest, numbered as on the model, in its own metres: his head lies at -x. The plate stands upright,
 * head up, and says that it shows the patient reversed: what it shows on the right is on the +z side of the table. */
export const CLAMPS = [{ x: -.26, z: .12, holds: 'cylinder 3' }, { x: .06, z: .12, holds: 'a cog' }, { x: -.26, z: -.12, holds: 'a ring' }, { x: .06, z: -.12, holds: 'a hook' }] as const;
export const CLAMP_ANSWER = 0;
export const VOICE_ORDER: ItemId[] = ['cylinder1', 'cylinder3', 'cylinder2'];

/** GDD: the sea carvings upstairs. Each looks like something ordinary; all are the same shape from a different side. */
export const CARVED: { side: 'fern' | 'shell' | 'whale' | 'wave'; room: 'landing' | 'library' | 'tobias'; wall: 'n' | 's' | 'e' | 'w'; at: number; /** above the floor */ y: number; w: number; h: number }[] = [
  { side: 'wave', room: 'landing', wall: 'n', at: 10, y: 1.82, w: 1.16, h: .8 }, { side: 'shell', room: 'tobias', wall: 'n', at: -1.45, y: 1.85, w: .92, h: .92 }, { side: 'whale', room: 'library', wall: 'n', at: 17.2, y: 3.58, w: 1.4, h: .9 }, { side: 'fern', room: 'library', wall: 'w', at: -5.3, y: 3.7, w: .8, h: 1.15 },
];
export type Clue = 'carvings' | 'service' | 'chairs' | 'almanac' | 'watch' | 'salt_line' | 'gardener';
export const CLUES: { id: Clue; room: RoomId }[] = [{ id: 'service', room: 'dining' }, { id: 'chairs', room: 'dining' }, { id: 'almanac', room: 'library' }, { id: 'watch', room: 'landing' }, { id: 'salt_line', room: 'hall' }, { id: 'gardener', room: 'conservatory' }];
export interface Puzzle { id: string; room: RoomId; items: ItemId[]; flags: Flag[]; clues: Clue[]; gives: ItemId[]; sets: Flag[]; optional?: true }
export const PUZZLES: Puzzle[] = [
  { id: 'bell_board', room: 'kitchen', items: [], flags: [], clues: ['service', 'chairs'], gives: ['heron_key'], sets: ['bells_done'] },
  { id: 'tide_globe', room: 'library', items: [], flags: [], clues: ['almanac', 'watch', 'salt_line'], gives: ['cylinder1', 'crank_handle'], sets: ['globe_done'] },
  { id: 'huntsmans_grip', room: 'trophy', items: [], flags: [], clues: [], gives: ['huntsman'], sets: ['grip_done'], optional: true },
  { id: 'hothouse', room: 'conservatory', items: [], flags: [], clues: ['gardener'], gives: ['cylinder2'], sets: ['flower_open'] },
  { id: 'boiler', room: 'boiler', items: [], flags: [], clues: [], gives: ['galvanic_cell'], sets: ['boiler_lit'] },
  { id: 'operating_table', room: 'theatre', items: ['galvanic_cell'], flags: ['boiler_lit'], clues: [], gives: ['cylinder3'], sets: ['cell_fitted', 'clamp_done', 'groom_out'] },
  { id: 'voice_lock', room: 'hall', items: ['cylinder1', 'cylinder2', 'cylinder3'], flags: ['boiler_lit'], clues: [], gives: [], sets: ['voices_done'] },
  { id: 'lift', room: 'lift', items: [], flags: ['voices_done'], clues: [], gives: [], sets: ['lift_down'] },
  { id: 'household', room: 'well', items: ['crank_handle'], flags: [], clues: [], gives: [], sets: ['boss_dead'] },
];
