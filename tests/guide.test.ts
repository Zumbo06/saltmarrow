// Nobody may stand in the house without knowing what is next: in whatever order she does things, there is a next step, and
// it can be done with what she has.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goal, TOLD } from '../src/data/goals.ts';
import { CLUES, DOORS, VOICE_ORDER, type ItemId, type RoomId } from '../src/data/house.ts';
import { doorWords, keyFits, nextVoice, refused, WORK } from '../src/data/names.ts';
import { GameState } from '../src/game/state.ts';

/** Everything that brings her on, as the machines of the game do it. The ids are those of the next steps. */
interface Act { id: string; room: RoomId; can: (s: GameState) => boolean; do: (s: GameState) => void }
const keep = (i: ItemId, room: RoomId, after: (s: GameState) => boolean, id: string = i): Act => ({ id, room, can: (s) => after(s) && !s.taken.has('kept:' + i), do: (s) => { assert.ok(s.give(i), 'there is room for ' + i); s.taken.add('kept:' + i); } }), voices = VOICE_ORDER;
const ACTS: Act[] = [
  ...CLUES.map((c): Act => ({ id: c.id, room: c.room, can: (s) => !s.clues.has(c.id), do: (s) => { s.clues.add(c.id); } })),
  { id: 'bells', room: 'kitchen', can: (s) => !s.is('bells_done'), do: (s) => s.set('bells_done') }, keep('heron_key', 'kitchen', (s) => s.is('bells_done')),
  { id: 'globe', room: 'library', can: (s) => !s.is('globe_done'), do: (s) => s.set('globe_done') }, keep('cylinder1', 'library', (s) => s.is('globe_done')), keep('crank_handle', 'library', (s) => s.is('globe_done'), 'crank'),
  { id: 'flower', room: 'conservatory', can: (s) => !s.is('flower_open'), do: (s) => s.set('flower_open') }, keep('cylinder2', 'conservatory', (s) => s.is('flower_open')),
  { id: 'eel_key', room: 'conservatory', can: (s) => !s.has('eel_key'), do: (s) => { s.give('eel_key'); s.taken.add('eel_key'); } },
  { id: 'cell', room: 'boiler', can: (s) => !s.taken.has('kept:galvanic_cell'), do: (s) => { assert.ok(s.give('galvanic_cell')); s.taken.add('kept:galvanic_cell'); s.set('boiler_lit'); } },
  { id: 'lamp', room: 'theatre', can: (s) => s.has('galvanic_cell') && s.is('boiler_lit'), do: (s) => { s.take('galvanic_cell'); s.set('cell_fitted'); } }, { id: 'clamp', room: 'theatre', can: (s) => s.is('cell_fitted') && !s.is('clamp_done'), do: (s) => s.set('clamp_done') },
  { id: 'cylinder3', room: 'theatre', can: (s) => s.is('clamp_done') && !s.taken.has('cylinder3'), do: (s) => { assert.ok(s.give('cylinder3')); s.taken.add('cylinder3'); } },
  { id: 'voices', room: 'hall', can: (s) => s.is('boiler_lit') && voices.every((v) => s.has(v)), do: (s) => { voices.forEach((v, i) => { s.take(v); s.marks['voice' + i] = +v.slice(-1); }); s.set('voices_done'); } },
  { id: 'lift', room: 'hall', can: (s) => s.is('voices_done'), do: (s) => s.set('lift_down') },
];
const start = () => { const s = new GameState(); s.set('shutters_down'); s.seen.add('hall'); return s; }, through = (s: GameState, id: string, to: RoomId) => { const d = DOORS.find((x) => x.id === id)!; if (d.opensFrom || d.set === 'cellardoor') s.opened.add(id); s.seen.add(to); return to; };
const ways = (s: GameState, r: RoomId) => DOORS.filter((d) => d.rooms.includes(r) && d.id !== 'front' && d.id !== 'lift_well' && s.pass(d.id, r) === 'open').map((d) => ({ id: d.id, to: d.rooms[0] === r ? d.rooms[1] : d.rooms[0] }));
/** The doors to go through from one room to another, with what she has now. */
function route(s: GameState, from: RoomId, to: RoomId): { id: string; to: RoomId }[] | null { const back = new Map<RoomId, { from: RoomId; id: string } | null>([[from, null]]), q = [from]; for (const r of q) { if (r === to) break; for (const w of ways(s, r)) if (!back.has(w.to)) { back.set(w.to, { from: r, id: w.id }); q.push(w.to); } } if (!back.has(to)) return null; const out: { id: string; to: RoomId }[] = []; for (let r = to; back.get(r);) { const b = back.get(r)!; out.unshift({ id: b.id, to: r }); r = b.from; } return out; }
const PLACE: Record<string, string> = { library: 'landing_library', shutter: 'hall_conservatory', cellar: 'kitchen_cellar' };
/** The step can be taken: she can get there, and what it needs is there. */
function check(s: GameState, here: RoomId) {
  const n = goal(s); if (s.is('lift_down')) return assert.equal(n, null); const has = `with ${[...s.items.keys(), ...s.flags]}`; assert.ok(n, 'no next step ' + has); assert.ok(n.text.length > 10 && n.text.length < 190, n.text); assert.ok(route(s, here, n.room), `${n.id}: no way from ${here} to ${n.room} ${has}`);
  if (PLACE[n.id]) assert.equal(s.pass(PLACE[n.id], n.room), 'open', `${n.id}: the door is shut ${has}`); else { const a = ACTS.find((x) => x.id === (n.id === 'cylinder2' && !s.is('flower_open') ? 'flower' : n.id)); assert.ok(a && a.can(s), `${n.id} cannot be done ${has}`); assert.equal(a.room, n.room, n.id); }
}

test('whoever only follows the next step gets to the lift', () => {
  const s = start(), done: string[] = []; let here: RoomId = 'hall';
  while (!s.is('lift_down')) { check(s, here); const n = goal(s)!; assert.ok(done.length < 60 && done.filter((d) => d === n.id).length < 2, 'goes round in circles at ' + n.id); done.push(n.id); for (const w of route(s, here, n.room)!) here = through(s, w.id, w.to); if (PLACE[n.id]) { const w = ways(s, here).find((x) => x.id === PLACE[n.id])!; here = through(s, w.id, w.to); } else if (n.id === 'cylinder2') { s.set('flower_open'); ACTS.find((a) => a.id === 'cylinder2')!.do(s); } else ACTS.find((a) => a.id === n.id)!.do(s); }
  assert.ok(done.indexOf('eel_key') < done.indexOf('cellar') && done.indexOf('cylinder2') < done.indexOf('cellar')); console.log(done.join(' > '));
});

test('there is a next step in whatever order she does things', () => {
  let seed = 7, states = 0; const rnd = (n: number) => { seed = seed * 48271 % 2147483647; return seed % n; };
  for (let walk = 0; walk < 1500; walk++) { const s = start(); let here: RoomId = 'hall'; for (let i = 0; i < 4000 && !s.is('lift_down'); i++) { const acts = ACTS.filter((a) => a.room === here && a.can(s)); if (acts.length && rnd(3)) { acts[rnd(acts.length)].do(s); states++; } else { const w = ways(s, here), n = w[rnd(w.length)]; here = through(s, n.id, n.to); } check(s, here); } assert.ok(s.is('lift_down'), 'a walk that never ends'); }
  console.log(`checked ${states} steps of 1500 walks`);
});

test('in the fight she is told what to shoot, and of the sluice wheel until its third turn', () => {
  const s = start(); for (const a of ACTS) if (a.id !== 'lift') a.do(s); for (const r of ['library', 'conservatory', 'cellarstair'] as const) s.seen.add(r); s.set('lift_down'); assert.equal(goal(s), null); s.marks.household = 1; assert.equal(goal(s)!.id, 'governors'); s.marks.frame = 1; assert.equal(goal(s)!.id, 'body');
  for (const n of [1, 2, 3]) { s.marks.sluice = n; const x = goal(s)!; assert.equal(x.id, 'sluice' + n); assert.equal(x.mark, 'sluice'); assert.ok(x.soon && x.text.length < 190, x.text); } s.marks.sluice = 4; assert.equal(goal(s), null);
});

test('a key says which doors it opens, and the doors say which key they want', () => {
  const SAYS: Record<string, RegExp> = { landing_library: /library/, hall_trophy: /trophy room/, kitchen_cellar: /iron door in the kitchen/, landing_tobias: /Tobias’s room/, hall_conservatory: /storm shutter in the hall/ };
  for (const d of DOORS) {
    if (d.lock?.type !== 'item') continue; const s = start(), i = d.lock.item, from = d.opensFrom ?? d.rooms[0]; assert.match(TOLD[i]!.text(s), SAYS[d.id], d.id); const animal = i.split('_')[0]; assert.match(doorWords(s, d, from).how, new RegExp(animal)); assert.match(refused(s, d, from), new RegExp(animal)); assert.ok(!keyFits(s, d));
    s.give(i); assert.ok(keyFits(s, d)); assert.match(doorWords(s, d, from).how, /fits/); for (const r of d.rooms) s.seen.add(r); assert.ok(!keyFits(s, d)); assert.equal(doorWords(s, d, from).how, '');
  }
  const s = start(); for (const d of DOORS) for (const r of d.rooms) assert.ok(doorWords(s, d, r).text); assert.equal(doorWords(s, DOORS.find((d) => d.id === 'garden')!, 'kitchen').how, 'barred from the other side'); assert.equal(doorWords(s, DOORS.find((d) => d.id === 'hall_lift')!, 'hall').text, 'Lift');
});

test('machines say what they are, and the voice lock whose voice is where', () => {
  const s = start(); for (const [k, which] of Object.entries({ recorder: '', grip: 'A', pipe: '1', table: 'cell', clamp: '0', voice: '0', lift: 'lever', surgeon: '', sluice: '' })) assert.ok(WORK[k](s, which).text, k);
  assert.equal(WORK.voice(s, '0').how, 'no cylinder left'); for (const v of voices) s.give(v); assert.equal(WORK.voice(s, '0').how, 'put in Cornelius'); s.take('cylinder1'); s.marks.voice0 = 1; assert.deepEqual(WORK.voice(s, '0'), { text: 'First voice: Cornelius', how: 'change for Isolde' }); assert.equal(nextVoice(s, 1), 2); s.take('cylinder2'); s.marks.voice1 = 2; assert.equal(WORK.voice(s, '1').how, 'change for Tobias'); s.take('cylinder3'); s.marks.voice2 = 3; assert.equal(WORK.voice(s, '2').how, 'take it out');
});
