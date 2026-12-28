// What stands beside the key that takes or works something: its name, and in small letters what it needs or does. No
// rendering in here, so the tests can read all of it.
import type { GameState } from '../game/state.ts';
import { GRIP, PIPES, ROOM, type Door, type Flag, type ItemId, type RoomId } from './house.ts';

export const NAME: Record<ItemId, string> = {
  heron_key: 'Heron key', eel_key: 'Eel key', crank_handle: 'Crank handle', galvanic_cell: 'Galvanic cell', cylinder1: 'Voice cylinder: Cornelius', cylinder2: 'Voice cylinder: Isolde', cylinder3: 'Voice cylinder: Tobias', shell_loops: 'Shell loops', huntsman: 'Huntsman shotgun',
  bandage: 'Linen bandage', salts: 'Marrow salts', tonic: 'Nerve tonic', lead: 'Lead rounds', steel: 'Steel rounds', buckshot: 'Buckshot shells', phosphor: 'Phosphor shells',
};
/** Whose voice is on which cylinder. */
export const WHO = ['', 'Cornelius', 'Isolde', 'Tobias'] as const;
export interface Words { text: string; how: string }

// ---- doors
type Key = ItemId | Flag;
const LOCKED: Partial<Record<Key, [label: string, said: string]>> = {
  heron_key: ['locked · a heron on the lock', 'Locked. There is a heron on the lock.'], eel_key: ['locked · an eel on the lock', 'Locked. There is an eel on the lock.'],
  crank_handle: ['storm shutter · the crank is missing', 'The storm shutter does not move. Its crank is missing.'], voices_done: ['it wants three voices', 'The gate stays shut. The lift wants three voices.'],
};
const FITS: Partial<Record<Key, string>> = { heron_key: 'the heron key fits', eel_key: 'the eel key fits', crank_handle: 'the crank fits · hold E' };
const keyOf = (d: Door): Key | null => d.lock ? d.lock.type === 'item' ? d.lock.item : d.lock.flag : null;
/** She holds what opens it, and has not been behind it yet. */
export const keyFits = (s: GameState, d: Door) => d.lock?.type === 'item' && s.has(d.lock.item) && d.rooms.some((r) => !s.seen.has(r));
/** Where a door leads, and what keeps it shut. */
export function doorWords(s: GameState, d: Door, from: RoomId): Words {
  const to = d.rooms[0] === from ? d.rooms[1] : d.rooms[0], pass = s.pass(d.id, from), key = keyOf(d);
  return { text: to === 'lift' ? 'Lift' : ROOM[to].name, how: pass === 'locked' ? LOCKED[key!]?.[0] ?? 'locked' : pass === 'wrong side' ? 'barred from the other side' : pass === 'dead' ? d.id === 'front' ? 'the storm shutters are down' : '' : keyFits(s, d) ? FITS[key!] ?? '' : '' };
}
/** What Ines says when it does not open. */
export function refused(s: GameState, d: Door, from: RoomId): string {
  const pass = s.pass(d.id, from); return pass === 'locked' ? LOCKED[keyOf(d)!]?.[1] ?? 'Locked.' : pass === 'wrong side' ? 'It is barred from the other side.' : d.id === 'front' ? 'The storm shutters are down. There is no way out here.' : 'Steam holds a steel shutter behind this door. It will lift again.';
}

// ---- machines, by the first part of their id
const signed = (v: number) => v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0', ORDER = ['First', 'Second', 'Third'];
/** The cylinder that the next press puts onto this spindle: they come round in turn. */
export const nextVoice = (s: GameState, i: number) => [1, 2, 3].find((n) => n > (s.marks['voice' + i] ?? 0) && s.has(('cylinder' + n) as ItemId)) ?? 0;
export const WORK: Record<string, (s: GameState, which: string) => Words> = {
  recorder: () => ({ text: 'Recorder', how: 'save on a new spool' }),
  grip: (s, k) => { const v = GRIP.valves[k as 'A']; return { text: 'Valve ' + k, how: s.marks['learned:' + k] ? `arm ${signed(v.arm)} · shutter ${signed(v.door)}` : '' }; },
  pipe: (s, k) => ({ text: 'Valve ' + PIPES[+k].n, how: `${s.clues.has('gardener') ? PIPES[+k].bed + ' · ' : ''}${(s.marks.pipes ?? 0) >> +k & 1 ? 'shut, the bed is cold' : 'open, the bed is warm'}` }),
  table: (s) => ({ text: 'Lamp over the table', how: s.has('galvanic_cell') ? 'the galvanic cell fits' : 'it has no cell' }),
  clamp: (s, k) => ({ text: 'Clamp ' + (+k + 1), how: s.is('cell_fitted') ? '' : 'no current yet' }),
  voice: (s, k) => { const was = s.marks['voice' + k] ?? 0, next = nextVoice(s, +k); return { text: `${ORDER[+k]} voice: ${was ? WHO[was] : 'none'}`, how: next ? `${was ? 'change for' : 'put in'} ${WHO[next]}` : was ? 'take it out' : 'no cylinder left' }; },
  lift: () => ({ text: 'Lever', how: 'down to the well' }),
  surgeon: () => ({ text: 'Surgeon’s case', how: 'hold E and stand still' }),
  sluice: () => ({ text: 'Sluice wheel', how: '' }),
};
