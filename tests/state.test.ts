import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameState, readable, SLOTS } from '../src/game/state.ts';
import { clean, DEFAULTS } from '../src/game/settings.ts';
import { notes } from '../src/data/notes.ts';
import { ALMANAC, BELL_ORDER, GUESTS, NIGHT_IT_ROSE, TIDE } from '../src/data/house.ts';
import { DOORS, PICKUPS, type ItemId } from '../src/data/house.ts';

const where = { room: 'lodge' as const, feet: [16, 0, 8] as [number, number, number], yaw: 1, health: 60, tonic: 0, lamp: true, ajar: ['hall_lodge'] };
test('everything the player can need at once fits the satchel', () => {
  const s = new GameState(); for (const i of ['bandage', 'salts', 'tonic', 'crank_handle', 'galvanic_cell', 'cylinder1', 'cylinder2', 'cylinder3'] as ItemId[]) assert.ok(s.give(i), i); assert.equal(s.satchel().length, SLOTS);
  for (const p of PICKUPS) assert.ok(s.give(p.item, p.n), p.id); assert.ok(s.give('huntsman')); assert.equal(s.satchel().length, SLOTS); assert.equal(s.count('bandage'), 6);
});
test('locks and one-way doors', () => {
  const s = new GameState(); assert.equal(s.pass('hall_dining', 'hall'), 'open'); assert.equal(s.pass('hall_trophy', 'hall'), 'locked'); s.give('heron_key'); assert.equal(s.pass('hall_trophy', 'hall'), 'open'); assert.equal(s.pass('landing_library', 'landing'), 'open');
  assert.equal(s.pass('barred', 'hall'), 'wrong side'); assert.equal(s.pass('barred', 'barlobby'), 'open'); s.opened.add('barred'); assert.equal(s.pass('barred', 'hall'), 'open');
  assert.equal(s.pass('hall_conservatory', 'hall'), 'locked'); s.give('crank_handle'); assert.equal(s.pass('hall_conservatory', 'hall'), 'open'); assert.equal(s.pass('hall_conservatory', 'conservatory'), 'wrong side');
  assert.equal(s.pass('front', 'hall'), 'open'); s.set('shutters_down'); assert.equal(s.pass('front', 'hall'), 'dead'); s.set('voices_done'); assert.equal(s.pass('hall_lift', 'hall'), 'open'); s.set('lift_down'); assert.equal(s.pass('hall_lift', 'hall'), 'dead');
  for (const d of DOORS) for (const r of d.rooms) assert.ok(['open', 'locked', 'wrong side', 'dead'].includes(s.pass(d.id, r)));
});
test('magazines keep their rounds, barrels keep their shells', () => {
  const s = new GameState(); assert.equal(s.live(), 8); assert.ok(!s.canReload()); for (let i = 0; i < 5; i++) assert.equal(s.spend(), 'lead'); assert.ok(!s.canReload()); s.give('lead', 4); assert.equal(s.reload(), 4); assert.equal(s.live(), 7); assert.equal(s.count('lead'), 0);
  assert.ok(!s.swapAmmo()); s.give('steel', 4); assert.ok(s.swapAmmo()); assert.equal(s.live(), 0); assert.equal(s.spend(), null); assert.equal(s.reload(), 4); assert.equal(s.spend(), 'steel'); assert.ok(s.swapAmmo()); assert.equal(s.live(), 7); assert.ok(s.swapAmmo()); assert.equal(s.live(), 3);
  s.gun = 'huntsman'; s.give('buckshot', 1); s.give('phosphor', 2); assert.equal(s.reload(), 2); assert.deepEqual(s.barrels.map((b) => b!.shell), ['buckshot', 'phosphor']); assert.equal(s.spend(), 'buckshot'); assert.equal(s.live(), 1); assert.equal(s.reload(), 1); assert.equal(s.live(), 2); assert.equal(s.count('phosphor'), 0);
});
test('a spool brings back the same game', () => {
  const a = new GameState(); a.give('salts', 2); a.take('salts'); a.doses = 1; a.set('boiler_lit'); a.opened.add('barred'); a.taken.add('eel_key'); a.dead.k1 = [1, 0, 2, 3]; a.gun = 'huntsman'; a.barrels = [{ shell: 'phosphor', fired: false }, null]; a.spend();
  const spool = JSON.parse(JSON.stringify(a.save(where))); assert.ok(readable(spool)); const b = new GameState(); b.load(spool); const strip = (g: GameState) => ({ ...g.save(where), at: 0 }); assert.deepEqual(strip(b), strip(a)); b.barrels[0]!.fired = false; b.dead.k1![0] = 9; assert.equal(spool.barrels[0]!.fired, true, 'loading copies the spool'); assert.equal(spool.dead.k1![0], 1);
  for (const bad of [null, {}, { ...spool, version: 2 }, { ...spool, health: 0 }, { ...spool, feet: [1, null, 2] }, { ...spool, items: 'x' }]) assert.ok(!readable(bad));
});
test('settings survive nonsense', () => { assert.deepEqual(clean(null), DEFAULTS); const c = clean({ version: DEFAULTS.version, fov: 400, curve: 'x', dot: true, volume: NaN, toggles: { sights: true }, extra: 1 }); assert.equal(c.fov, 120); assert.equal(c.curve, DEFAULTS.curve); assert.equal(c.dot, true); assert.equal(c.volume, DEFAULTS.volume); assert.deepEqual(c.toggles, { sights: true }); assert.ok(!('extra' in c)); });
test('picture settings from before the sharper picture are not kept, the others are', () => { const c = clean({ scale: .67, fov: 110, curve: .7, mouse: 2, volume: .3 }); assert.equal(c.scale, DEFAULTS.scale); assert.equal(c.fov, DEFAULTS.fov); assert.equal(c.curve, DEFAULTS.curve); assert.equal(c.mouse, 2); assert.equal(c.volume, .3); assert.equal(clean({ ...c, fov: 90 }).fov, 90); });
test('the new lens and cassette replace old strengths, and stay off once they are switched off', () => { const c = clean({ version: 2, scale: .8, fov: 110, curve: .3, wear: .25 }); assert.deepEqual([c.scale, c.fov, c.curve, c.wear, c.fisheye, c.tape], [.8, 110, DEFAULTS.curve, DEFAULTS.wear, true, true]); const d = clean({ ...c, fisheye: false, tape: false }); assert.ok(!d.fisheye && !d.tape); });

test('the high water of the globe is one whole number, and it is the same wherever she reads it', () => {
  const night = ALMANAC.find((a) => a[0] === NIGHT_IT_ROSE)!; assert.deepEqual([night[1], night[2]], [TIDE.moon, TIDE.water]); assert.equal(ALMANAC.filter((a) => a[2] === TIDE.water || a[3] === TIDE.water).length, 1, 'no other night has that water');
  for (const [day, moon, high, low] of ALMANAC) assert.ok(Number.isInteger(high) && Number.isInteger(low) && high > low && low >= 0 && high < 24 && moon >= 0 && moon < 8, String(day)); assert.equal(new Set(ALMANAC.map((a) => a[0])).size, ALMANAC.length);
  const s = new GameState(); for (const c of ['almanac', 'salt_line'] as const) s.clues.add(c); const lines = notes(s).filter((n) => n.text.includes(`${TIDE.water} ft`)); assert.equal(lines.length, 2);
});
test('the notes know only what Ines has seen, and carry the answers she has found', () => {
  const s = new GameState(); const n = notes(s).length; s.clues.add('service'); const line = notes(s)[n].text, at = BELL_ORDER.map((b) => line.indexOf(GUESTS.find((g) => g.bird === b)!.name.split(' ').at(-1)!)); assert.ok(at.every((v, i) => v > 0 && (!i || v > at[i - 1])), line); assert.ok(!notes(s)[n].done); s.set('bells_done'); assert.ok(notes(s)[n].done);
  for (const c of ['chairs', 'almanac', 'watch', 'salt_line', 'gardener'] as const) s.clues.add(c); for (const r of ['hall', 'dining', 'kitchen', 'boiler', 'theatre'] as const) s.seen.add(r); for (const f of ['shutters_down', 'globe_done', 'boiler_lit', 'cell_fitted', 'voices_done'] as const) s.set(f); for (const v of 'ABC') s.marks['learned:' + v] = 1; const page = notes(s); assert.ok(page.length <= 15, String(page.length)); assert.ok(page.some((n) => n.text === 'Find Orrin. Serve the order. Get out before the tide.')); for (const n of page) assert.ok(!/undefined|NaN/.test(n.text), n.text);
});
