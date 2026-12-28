// The automatic lock test: from every state a player can reach, the demo can still be finished.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BELL_ORDER, CLAMPS, CLUES, DOORS, GRIP, GUESTS, PICKUPS, PUZZLES, ROOM, ROOMS, SPAWNS, SPOTS, STALL, WELL, type RoomId } from '../src/data/house.ts';
import { bossHarm, damage, AMMO, BOSS, ENEMY, REGIONS, type Ammo } from '../src/data/balance.ts';

// Facts (items, flags, clues, and the few doors that open from one side only) are bits. Ordinary doors need no bit:
// whoever holds the key can open them from either side. Progress never shrinks, so a state is its facts plus the
// group of rooms that are connected at that moment.
const bits = new Map<string, bigint>(), bit = (f: string) => { let b = bits.get(f); if (b === undefined) { b = 1n << BigInt(bits.size); bits.set(f, b); } return b; };
const all = (fs: string[]) => fs.reduce((m, f) => m | bit(f), 0n), LIFT_DOWN = bit('lift_down'), WIN = bit('boss_dead');
const doors = DOORS.filter((d) => d.id !== 'front').map((d) => ({ a: d.rooms[0], b: d.rooms[1], from: d.opensFrom, open: d.opensFrom ? bit('open:' + d.id) : 0n, need: !d.lock ? 0n : bit(d.lock.type === 'item' ? d.lock.item : d.lock.flag), lift: d.id === 'hall_lift' }));
const acts = [
  ...PUZZLES.map((p) => ({ room: p.room, need: all([...p.items, ...p.flags, ...p.clues.map((c) => 'clue:' + c)]), gives: all([...p.gives, ...p.sets]) })),
  ...CLUES.map((c) => ({ room: c.room, need: 0n, gives: bit('clue:' + c.id) })),
  ...PICKUPS.filter((p) => p.item === 'eel_key').map((p) => ({ room: p.room, need: 0n, gives: bit(p.item) })),
];
const passes = (d: (typeof doors)[number], room: RoomId, have: bigint) => !(d.lift && have & LIFT_DOWN) && (d.open && have & d.open ? true : (!d.from || d.from === room) && (have & d.need) === d.need);
function group(room: RoomId, have: bigint): RoomId[] {
  const seen = new Set([room]), q = [room];
  while (q.length) { const r = q.pop()!; for (const d of doors) { const o = d.a === r ? d.b : d.b === r ? d.a : null; if (o && !seen.has(o) && (d.from ? !!(have & d.open) : passes(d, r, have))) { seen.add(o); q.push(o); } } }
  return [...seen].sort();
}

test('every reachable state can still finish the demo', () => {
  const ids = new Map<string, number>(), states: { rooms: RoomId[]; have: bigint }[] = [], back: number[][] = [], queue: number[] = [], wins: number[] = [];
  const visit = (room: RoomId, have: bigint, from: number) => {
    const rooms = group(room, have), k = rooms[0] + rooms.length + ':' + have.toString(36); let i = ids.get(k);
    if (i === undefined) { i = states.length; ids.set(k, i); states.push({ rooms, have }); back.push([]); queue.push(i); if (have & WIN) wins.push(i); assert.ok(i < 2e6, 'state space too large'); }
    if (from >= 0) back[i].push(from);
  };
  visit('hall', 0n, -1);
  while (queue.length) {
    const i = queue.pop()!, { rooms, have } = states[i];
    for (const a of acts) if (rooms.includes(a.room) && (have & a.need) === a.need && (have | a.gives) !== have) visit(a.room, have | a.gives, i);
    for (const d of doors) if (d.open && !(have & d.open)) for (const r of [d.a, d.b]) if (rooms.includes(r) && passes(d, r, have)) visit(r, have | d.open, i);
  }
  assert.ok(wins.length > 0, 'the demo can be finished');
  const good = new Uint8Array(states.length), q = [...wins]; for (const w of wins) good[w] = 1;
  while (q.length) for (const p of back[q.pop()!]) if (!good[p]) { good[p] = 1; q.push(p); }
  const stuck = states.findIndex((_, i) => !good[i]), name = (m: bigint) => [...bits].filter(([, b]) => m & b).map(([f]) => f).join(' ');
  assert.equal(stuck, -1, stuck < 0 ? '' : `dead end in ${states[stuck].rooms} with ${name(states[stuck].have)}`);
  assert.ok(wins.some((w) => !(states[w].have & bit('huntsman'))), 'the shotgun is optional');
  assert.ok(wins.some((w) => !(states[w].have & bit('open:garden')) && !(states[w].have & bit('open:hidden_trophy'))), 'shortcuts are optional');
  console.log(`checked ${states.length} states`);
});

test('the solver notices a broken house', () => {
  // take the crank handle away from the Library and nothing below can be reached
  // it opens the shutter to the conservatory, where the key to the cellar lies; the boiler itself asks for nothing
  assert.deepEqual(PUZZLES.find((p) => p.id === 'boiler')!.items, []);
  let have = 0n, grew = true; const room: RoomId = 'hall';
  while (grew) { grew = false; const rooms = group(room, have); for (const a of acts) { const g = a.gives & ~bit('crank_handle'); if (rooms.includes(a.room) && (have & a.need) === a.need && (have | g) !== have) { have |= g; grew = true; } } for (const d of doors) if (d.open && !(have & d.open)) for (const r of [d.a, d.b]) if (rooms.includes(r) && passes(d, r, have)) { have |= d.open; grew = true; } }
  assert.ok(!(have & bit('boiler_lit')) && !(have & WIN));
});

test('rooms match the sizes in the design document', () => {
  const size = (id: RoomId) => { const b = ROOM[id].box; return [b[3] - b[0], b[5] - b[2]].map((v) => +v.toFixed(2)); };
  const want: Partial<Record<RoomId, number[]>> = { hall: [14, 10], lodge: [4, 3], dining: [11, 6], kitchen: [9, 6], trophy: [7, 6], conservatory: [14, 9], landing: [10, 3], library: [10, 7], tobias: [5, 5], cellar: [22, 2.5], boiler: [10, 8], theatre: [9, 9], well: [22, 22] };
  for (const [id, s] of Object.entries(want)) assert.deepEqual(size(id as RoomId), s, id);
  assert.equal(ROOMS.filter((r) => r.space).length, 13);
});

test('rooms do not overlap and doors sit between their two rooms', () => {
  for (const a of ROOMS) for (const b of ROOMS) if (a.id < b.id) { const o = [0, 1, 2].every((k) => Math.min(a.box[k + 3], b.box[k + 3]) - Math.max(a.box[k], b.box[k]) > .01); assert.ok(!o, `${a.id} overlaps ${b.id}`); }
  for (const d of DOORS) if (d.set !== 'voicelift') /* the lift is a cabin of its own that stands free in the hall */ for (const r of d.rooms) { const b = ROOM[r].box, half = d.w / 2, [x, y, z] = d.at; assert.ok(y >= b[1] - .01 && y + d.h <= b[4] + .01, `${d.id} height in ${r}`); if (d.along === 'x') { assert.ok(x - half >= b[0] - .01 && x + half <= b[3] + .01, `${d.id} width in ${r}`); assert.ok(Math.min(Math.abs(z - b[2]), Math.abs(z - b[5])) < .2, `${d.id} on a wall of ${r}`); } else { assert.ok(z - half >= b[2] - .01 && z + half <= b[5] + .01, `${d.id} width in ${r}`); assert.ok(Math.min(Math.abs(x - b[0]), Math.abs(x - b[3])) < .2, `${d.id} on a wall of ${r}`); } }
  for (const p of [...PICKUPS, ...SPAWNS, ...Object.entries(SPOTS).map(([id, s]) => ({ id, ...s }))]) { if ('habit' in p && p.habit === 'fold') { assert.ok(Math.abs(p.at[0] - STALL.at[0]) < STALL.w / 2 && p.at[2] < STALL.at[2] && p.at[2] > STALL.at[2] - STALL.deep, 'the Groom is in the stall'); continue; } const b = ROOM[p.room].box; assert.ok([0, 1, 2].every((k) => p.at[k] >= b[k] - .01 && p.at[k] <= b[k + 3] + .01), `${p.id} is inside ${p.room}`); }
});

test('supplies match the ammunition budget', () => {
  const sum = (items: string[], well: boolean) => PICKUPS.filter((p) => items.includes(p.item) && (p.room === 'well') === well).reduce((n, p) => n + p.n, 0);
  // the GDD has 36 rounds and 8 shells before the boss, 24 and 12 in the Well; that was too little to play with
  assert.equal(8 + sum(['lead', 'steel'], false), 96); assert.equal(sum(['steel'], false), 16); assert.equal(sum(['buckshot', 'phosphor'], false), 32); assert.equal(sum(['phosphor'], false), 4);
  for (const r of ROOMS) if (r.space && r.id !== 'well') assert.ok(PICKUPS.some((p) => p.room === r.id && ['lead', 'steel', 'buckshot', 'phosphor'].includes(p.item)), 'ammunition in ' + r.id);
  assert.equal(sum(['salts'], false), 4); assert.equal(sum(['bandage'], false), 4); assert.equal(sum(['tonic'], false), 2);
  assert.equal(sum(['lead', 'steel'], true), 36); assert.equal(sum(['steel'], true), 12); assert.equal(sum(['buckshot', 'phosphor'], true), 16); assert.equal(sum(['phosphor'], true), 4); assert.equal(sum(['salts'], true), 1); assert.equal(sum(['bandage'], true), 1);
  const n = (k: string) => SPAWNS.filter((s) => s.kind === k).length; assert.deepEqual([n('footman'), n('hound'), n('groom')], [10, 5, 1]);
  assert.equal(WELL.outer * 2, 22);
});

test('puzzle answers are solvable as written', () => {
  assert.equal(new Set(BELL_ORDER).size, 4); assert.ok(BELL_ORDER.every((b) => GUESTS.some((g) => g.bird === b)));
  const run = (order: ('A' | 'B' | 'C')[]) => { let arm = GRIP.start as number, door = GRIP.start as number; for (const v of order) { arm += GRIP.valves[v].arm; door += GRIP.valves[v].door; if (door <= GRIP.floor) return 'slam'; } return arm <= 0 ? 'free' : 'held'; };
  assert.equal(run(['A', 'C', 'B']), 'free'); assert.equal(run(['C', 'A', 'B']), 'free'); assert.equal(run(['C', 'B', 'A']), 'free'); // GDD: use all three, with C before B
  assert.equal(run(['A', 'B', 'C']), 'slam'); assert.equal(run(['B', 'A', 'C']), 'slam'); assert.equal(run(['B', 'C', 'A']), 'slam');
  assert.equal(CLAMPS.filter((c) => c.holds === 'cylinder 3').length, 1);
});

test('damage matches the region tables', () => {
  assert.equal(damage('footman', 'head', 'lead'), 70); assert.equal(damage('footman', 'body', 'lead'), 25); assert.equal(damage('footman', 'forearm', 'lead'), 6); assert.equal(damage('footman', 'arm', 'lead'), 12);
  assert.ok(damage('footman', 'governor', 'lead') > ENEMY.footman.health); assert.equal(Math.ceil(ENEMY.footman.health / damage('footman', 'body', 'lead')), 6); assert.equal(Math.ceil(ENEMY.footman.health / damage('footman', 'head', 'lead')), 2);
  for (const r of ['jaws', 'lung']) assert.ok(damage('hound', r, 'lead') >= ENEMY.hound.health); assert.equal(Math.ceil(ENEMY.hound.health / damage('hound', 'body', 'lead')), 2); assert.equal(Math.ceil(ENEMY.hound.health / damage('hound', 'plate', 'lead')), 3); assert.ok(damage('hound', 'plate', 'steel') >= ENEMY.hound.health);
  assert.equal(damage('groom', 'man', 'lead'), 50); assert.equal(damage('groom', 'spine', 'lead'), 6); assert.equal(damage('groom', 'spine', 'lead', true), 50); assert.equal(damage('groom', 'hands', 'lead'), 12);
  assert.equal(damage('household', 'governor', 'lead'), 25); assert.equal(Math.ceil(BOSS.governor / 25), 2); for (const a of Object.keys(AMMO) as Ammo[]) for (const r of Object.keys(REGIONS.household)) assert.equal(bossHarm(r, a), AMMO[a].flesh * (r === 'governor' ? 2 : 1), r + ' ' + a); assert.ok(BOSS.tear < BOSS.health && BOSS.leave.guest_lisle < BOSS.tear && BOSS.leave.guest_ashcombe < BOSS.leave.guest_lisle); assert.equal(damage('household', 'governor', 'steel'), 37); assert.equal(AMMO.buckshot.flesh * AMMO.buckshot.pellets, 144);
});
