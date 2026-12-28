// What there is to do next, for whoever has lost the thread. A step names the place and the thing, never the answer to a
// puzzle. The first step that is not done yet is the next one; tests/guide.test.ts walks through the house in thousands of
// orders and checks that it can always be done with what she has.
import type { GameState } from '../game/state.ts';
import { DOORS, PICKUPS, SPOTS, WELL, wellAt, type ItemId, type RoomId, type Vec3 } from './house.ts';
import { WHO } from './names.ts';

export interface Goal { id: string; text: string; /** where she stands for it */ room: RoomId; /** where it is, for the plan */ at: Vec3; /** the thing to use: it is marked from further off than others */ mark?: string; /** said at once and often, whatever is after her */ soon?: true }
interface Step { id: string; done: (s: GameState) => unknown; text: string | ((s: GameState) => string); room: RoomId; at: Vec3; mark?: string; soon?: true }
const door = (id: string, room: RoomId) => ({ room, at: DOORS.find((d) => d.id === id)!.at, mark: 'door:' + id }), kept = (i: ItemId) => (s: GameState) => s.taken.has('kept:' + i), clue = (c: Parameters<GameState['clues']['has']>[0], after: Parameters<GameState['is']>[0]) => (s: GameState) => s.clues.has(c) || s.is(after);
const STEPS: Step[] = [
  { id: 'service', done: clue('service', 'bells_done'), text: 'Look round the dining room, the double door on the left as I came in. The table is laid.', ...SPOTS.serviceCard, mark: 'read:service' },
  { id: 'chairs', done: clue('chairs', 'bells_done'), text: 'Look at the chairs in the dining room. Each has a bird on its back.', ...SPOTS.serviceCard },
  { id: 'bells', done: (s) => s.is('bells_done'), text: 'Ring the bells in the kitchen, behind the dining room, in the order of service.', ...SPOTS.bellBoard },
  { id: 'heron_key', done: (s) => s.has('heron_key'), text: 'Take what came up in the hatch under the kitchen bells.', ...SPOTS.hatch, mark: 'take:heron_key' },
  { id: 'library', done: (s) => s.seen.has('library'), text: 'The heron key fits the library: up the stairs in the hall, at the right end of the landing.', ...door('landing_library', 'landing') },
  { id: 'almanac', done: clue('almanac', 'globe_done'), text: 'Read the almanac on the desk in the library.', ...SPOTS.almanac, mark: 'read:almanac' },
  { id: 'watch', done: clue('watch', 'globe_done'), text: 'Hale is lying on the landing. Look at his watch.', ...SPOTS.watch, mark: 'read:watch' },
  { id: 'globe', done: (s) => s.is('globe_done'), text: 'Set the tide globe in the library to the night the shaft rose: the moon, the hour and the high water.', ...SPOTS.globe },
  { id: 'cylinder1', done: kept('cylinder1'), text: 'Take the voice cylinder out of the case under the globe.', ...SPOTS.globe, mark: 'take:cylinder1' },
  { id: 'crank', done: kept('crank_handle'), text: 'Take the crank handle out of the case under the globe.', ...SPOTS.globe, mark: 'take:crank_handle' },
  { id: 'shutter', done: (s) => s.seen.has('conservatory'), text: 'The crank fits the storm shutter in the hall, on the left as I came in.', ...door('hall_conservatory', 'hall') },
  { id: 'gardener', done: clue('gardener', 'flower_open'), text: 'Read the gardener’s notes on the bench in the conservatory.', ...SPOTS.notes, mark: 'read:gardener' },
  { id: 'cylinder2', done: kept('cylinder2'), text: 'There is a voice in the big flower. Cool its bed until it opens, and take the cylinder out.', ...SPOTS.flower, mark: 'take:cylinder2' },
  { id: 'eel_key', done: (s) => s.has('eel_key'), text: 'The gardener lies in the pond of the conservatory, and there is a key on him.', room: 'conservatory', at: PICKUPS.find((p) => p.id === 'eel_key')!.at, mark: 'take:eel_key' },
  { id: 'cellar', done: (s) => s.seen.has('cellarstair'), text: (s) => `The eel key fits the iron door in the kitchen.${s.opened.has('garden') ? '' : ' The barred garden door of the conservatory leads straight there.'}`, ...door('kitchen_cellar', 'kitchen') },
  { id: 'cell', done: kept('galvanic_cell'), text: (s) => s.seen.has('boiler') ? 'Take the galvanic cell out of the rack beside the boiler.' : 'Go down to the boiler, the first door on the left in the cellar passage. There is a galvanic cell in the rack beside it.', ...SPOTS.cellRack, mark: 'take:galvanic_cell' },
  { id: 'lamp', done: (s) => s.is('cell_fitted'), text: 'The cell fits the lamp over the operating table: the double door further along the cellar passage.', ...SPOTS.xray, mark: 'table:cell' },
  { id: 'clamp', done: (s) => s.is('clamp_done'), text: 'One of the four clamps on the table holds the third voice. The lit plate shows which one, but it shows the patient reversed.', ...SPOTS.table },
  { id: 'cylinder3', done: (s) => s.taken.has('cylinder3'), text: 'Take the third voice from the table.', ...SPOTS.table, mark: 'take:cylinder3' },
  { id: 'voices', done: (s) => s.is('voices_done'), text: (s) => `The three voices belong in the lock beside the lift in the hall. Each of them calls the next.${s.opened.has('barred') ? '' : ' The stair at the far end of the cellar passage leads up there.'}`, ...SPOTS.voiceLock, mark: 'voice:0' },
  { id: 'lift', done: (s) => s.is('lift_down'), text: 'Step into the lift and pull the lever.', ...SPOTS.liftLever, mark: 'lift:lever' },
  // the fight
  { id: 'governors', done: (s) => !s.marks.household || !!s.marks.frame, text: 'Shoot the three brass governors on its back. Nothing else hurts it while it hangs on its chains.', room: 'well', at: WELL.centre, soon: true },
  { id: 'body', done: (s) => !s.marks.frame || !!s.marks.sluice, text: 'It is off its chains: now shoot its body, from close by. A steam valve on the wall stuns it while it crawls past.', room: 'well', at: WELL.centre, soon: true },
  // the end of the fight: its health is gone, and only the sea can take it. marks.sluice is 1 then, and one more after every turn
  ...['Bullets will not finish it, but the sea will. Fit the crank to the sluice wheel, across the shaft from the lift and to the left, and turn it three times.', 'Shoot it back into the water, then give the sluice wheel its second turn.', 'Shoot it back into the water once more, then give the sluice wheel its last turn.']
    .map((text, i): Step => ({ id: 'sluice' + (i + 1), done: (s) => !s.marks.sluice || s.marks.sluice > i + 1, text, room: 'well', at: wellAt(WELL.wheel, WELL.outer - .85, 1.3), mark: 'sluice', soon: true })),
];
/** The next step; none before the house has shut behind her, and in the Well only during the fight. */
export function goal(s: GameState): Goal | null { if (!s.is('shutters_down') || s.is('boss_dead')) return null; const n = STEPS.find((x) => !x.done(s)); return n ? { id: n.id, text: typeof n.text === 'string' ? n.text : n.text(s), room: n.room, at: n.at, mark: n.mark, soon: n.soon } : null; }

/** What she says when she picks up something that opens something else. `step` is the next step that is told by this already. */
export const TOLD: Partial<Record<ItemId, { text: (s: GameState) => string; step?: string }>> = {
  heron_key: { text: () => 'The heron key. There is a heron on the library, at the right end of the landing upstairs, and on the trophy room in the hall.', step: 'library' },
  eel_key: { text: () => 'The eel key. There is an eel on the iron door in the kitchen, and on Tobias’s room at the left end of the landing upstairs.', step: 'cellar' },
  crank_handle: { text: () => 'A crank handle. The storm shutter in the hall has lost one, on the left as I came in.', step: 'shutter' },
  steel: { text: () => 'Steel rounds. They go through brass. Hold 1 to load them into the handgun, and again for lead.' },
  galvanic_cell: { text: () => 'A galvanic cell, and the boiler has lit itself. The lamp over the operating table is missing one, further along the cellar passage.', step: 'lamp' },
  ...Object.fromEntries([1, 2, 3].map((n) => ['cylinder' + n, { text: (s: GameState) => { const have = [1, 2, 3].filter((k) => s.taken.has('kept:cylinder' + k) || s.taken.has('cylinder' + k)).length; return `${WHO[n]}’s voice, on wax. ${['', 'That is one of the three that the lift wants.', 'That makes two of three.', 'That is all three. They belong in the lock beside the lift.'][have]}`; } }])),
};
