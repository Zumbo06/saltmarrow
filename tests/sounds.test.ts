import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { AGAIN, LINES, REMARKS } from '../src/data/orrin.ts';
import { BEDS, CUES, ECHO, doorSound, LOOPS, SINGLE, type Cue } from '../src/data/sounds.ts';
import { DOORS, ROOMS } from '../src/data/house.ts';
import type { SoundIndex } from '../src/engine/audio.ts';

const file = 'public/sounds/index.json', built = existsSync(file), index = built ? JSON.parse(readFileSync(file, 'utf8')) as SoundIndex : null;
test('every sound the game asks for has a file', { skip: !built && 'the sounds are not built' }, () => {
  const has = (n: string, by: string) => assert.ok(index!.sounds[n], `${n}, asked for by ${by}`);
  for (const [k, cues] of Object.entries(CUES)) for (const c of cues as Cue[]) has(c.s, k); for (const n of [...LOOPS, ...SINGLE]) has(n, 'the ear');
  for (const r of ROOMS) { for (const bed of BEDS[r.id]) for (const [n] of bed) { has(n, r.id); assert.ok(index!.sounds[n].l, `${n} is endless`); } const e = ECHO[r.id]; if (e) assert.ok(index!.echoes[e], e); }
  for (const n of LOOPS) assert.ok(index!.sounds[n].l, `${n} is endless`);
});
test('every spoken line has a file', { skip: !built && 'the sounds are not built' }, () => {
  const want = [...LINES.table.map((_, i) => `orrin_table${i + 1}`), ...LINES.ring.map((_, i) => `orrin_ring${i + 1}`), ...LINES.water.map((_, i) => `household_water${i + 1}`), ...AGAIN.map((_, i) => `orrin_again${i + 1}`), ...Object.keys(REMARKS).map((k) => (['sea', 'turn1', 'turn2', 'end'].includes(k) ? 'household_' : 'orrin_') + k), 'voice1', 'voice2', 'voice3', 'horn_ines', 'ines_end', 'orrin_stop'];
  assert.equal(want.length, 42); for (const n of want) assert.ok(index!.sounds[n]?.s > .5, n);
});
test('every door sounds when it opens and when it shuts', () => { for (const d of DOORS) if (d.kind !== 'open') for (const open of [true, false]) assert.ok(CUES[doorSound(d, open, true) as 'close'].length, d.id); });
