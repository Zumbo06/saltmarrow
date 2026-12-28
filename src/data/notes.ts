// What Ines writes on the back of the closure order. Each line appears when she has learned it and is struck through when
// it is dealt with. No rendering in here, so the tests can read her handwriting too.
import { BELL_ORDER, GRIP, GUESTS, MOONS, NIGHT_IT_ROSE, PIPES, FLOWER_PIPE, TIDE } from './house.ts';
import type { GameState } from '../game/state.ts';

export interface Note { text: string; done: boolean }
const HOURS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'], last = (n: string) => n.split(' ').at(-1)!;
const signed = (v: number) => v > 0 ? `+${v}` : `${v}`;
type Line = [when: (s: GameState) => unknown, text: string | ((s: GameState) => string), done?: (s: GameState) => unknown];
const LINES: Line[] = [
  [() => true, 'Find Hale.', (s) => s.clues.has('watch')],
  [() => true, 'Find Orrin. Serve the order. Get out before the tide.'],
  [(s) => s.is('shutters_down'), 'Shutters dropped behind me.'],
  [(s) => s.seen.has('hall') && s.is('shutters_down'), 'Lift is dead. It wants a voice. Three voices?', (s) => s.is('voices_done')],
  [(s) => s.clues.has('service'), `Order of service: ${BELL_ORDER.map((b) => last(GUESTS.find((g) => g.bird === b)!.name)).join(', ')}.`, (s) => s.is('bells_done')],
  [(s) => s.clues.has('chairs'), `Birds on the chairs: ${GUESTS.map((g) => `${last(g.name)} ${g.bird}`).join(', ')}.`, (s) => s.is('bells_done')],
  [(s) => s.seen.has('kitchen'), 'Kitchen bells have birds on them, not rooms.', (s) => s.is('bells_done')],
  [(s) => s.marks['tried:hall_trophy'] || s.marks['tried:landing_library'], 'Trophy room and library: a heron on the lock.', (s) => s.has('heron_key')],
  [(s) => s.marks['tried:kitchen_cellar'] || s.marks['tried:landing_tobias'], 'Cellar and the son’s room: an eel on the lock.', (s) => s.has('eel_key')],
  [(s) => s.has('heron_key'), 'Heron key: the library, and the trophy room off the hall.', (s) => s.seen.has('library') && s.seen.has('trophy')],
  [(s) => s.has('eel_key'), 'Eel key: the iron door in the kitchen, and the son’s room upstairs.', (s) => s.seen.has('cellarstair') && s.seen.has('tobias')],
  [(s) => s.marks['tried:hall_conservatory'], 'Conservatory shutter has lost its crank.', (s) => s.has('crank_handle') || s.opened.has('hall_conservatory')],
  [(s) => s.clues.has('almanac'), `Almanac, the ${NIGHT_IT_ROSE}th, the night the shaft rose: ${MOONS[TIDE.moon]} moon, high water ${TIDE.water} ft.`, (s) => s.is('globe_done')],
  [(s) => s.clues.has('watch'), `Hale’s watch stopped at ${HOURS[TIDE.hour]}. Poor Hale.`, (s) => s.is('globe_done')],
  [(s) => s.clues.has('salt_line'), `Salt line on the hall wall: exactly ${TIDE.water} ft, the ${NIGHT_IT_ROSE}th.`, (s) => s.is('globe_done')],
  [(s) => ['A', 'B', 'C'].some((v) => s.marks['learned:' + v]), (s) => `Arm to 0, shutter above ${GRIP.floor}. ${(['A', 'B', 'C'] as const).filter((v) => s.marks['learned:' + v]).map((v) => `${v}: arm ${signed(GRIP.valves[v].arm)}, shutter ${signed(GRIP.valves[v].door)}`).join('. ')}.`, (s) => s.is('grip_done')],
  [(s) => s.seen.has('library') && !s.taken.has('kept:cylinder1'), 'One voice in the library, inside the globe. It wants a moon, an hour and a high water.'],
  [(s) => s.clues.has('gardener'), `The flower. It only opens cold. Valve ${PIPES[FLOWER_PIPE].n}, and never the lot: one valve, one dog.`, (s) => s.taken.has('kept:cylinder2')],
  [(s) => s.seen.has('boiler'), 'Boiler is cold. There is a galvanic cell in the rack beside it.', (s) => s.taken.has('kept:galvanic_cell')],
  [(s) => s.seen.has('theatre'), 'Someone is on the table. The lamp over the plate has no cell.', (s) => s.is('cell_fitted')],
  [(s) => s.is('cell_fitted'), 'The plate shows the patient reversed. One clamp holds a cylinder.', (s) => s.is('clamp_done')],
  [(s) => s.taken.has('kept:cylinder1'), 'Cornelius on wax. Scratched inside the rim: then ask for Tobias.', (s) => s.is('voices_done')],
  [(s) => s.taken.has('kept:cylinder3') || s.taken.has('cylinder3'), 'Tobias on wax. Scratched inside the rim: then ask for Isolde.', (s) => s.is('voices_done')],
  [(s) => s.taken.has('kept:cylinder2'), 'Isolde on wax. Scratched inside the rim: then the lift.', (s) => s.is('voices_done')],
  [(s) => s.seen.has('theatre') || s.seen.has('tobias'), 'No patient of his ever rejected a graft. Not one. Nobody asked why.'],
  [(s) => s.clues.has('carvings'), 'Carvings upstairs: a wave, a shell, a whale, a fern. It is the same thing four times.'],
  [(s) => !!s.marks['deep'], 'Something went by under the grating. I counted nine.'],
  [(s) => s.is('boiler_lit') && s.seen.has('dining'), 'The six at dinner have left their chairs.'],
  [(s) => s.is('voices_done'), 'The lift answers. Go down and finish it.', (s) => s.is('boss_dead')],
  [(s) => s.marks['household'], 'It hangs on chains. Three brass governors on its back.', (s) => s.marks['frame']],
  [(s) => s.marks['frame'], 'Off the chains now. There are steam valves on the wall of the ring.', (s) => s.marks['sluice']],
  [(s) => s.marks['sluice'], 'A sluice wheel, and I still have the crank. Three turns.', (s) => s.is('boss_dead')],
  [(s) => s.doses === 1, 'Took marrow salts. The cut closed while I watched.'],
  [(s) => s.doses === 2, 'Salts twice now. There is breathing on the spool that is not mine.'],
  [(s) => s.doses > 2, 'Do not trust the salts. They have started to use my name.'],
];
/** Her page as it stands now. Finished lines give way first when the page is full. */
export function notes(s: GameState, room = 15): Note[] { const all = LINES.filter((l) => l[0](s)).map((l): Note => ({ text: typeof l[1] === 'string' ? l[1] : l[1](s), done: !!l[2]?.(s) })); while (all.length > room) { const i = all.findIndex((n) => n.done); if (i < 0) break; all.splice(i, 1); } return all; }
