// What Ines carries, what has happened in the house, and the spool that remembers it. No rendering in here.
import { HUNTSMAN, PLAYER, PROVOST, type Ammo } from '../data/balance.ts';
import { DOORS, type Clue, type Flag, type ItemId, type RoomId } from '../data/house.ts';

export const SLOTS = 8;
export type Shell = 'buckshot' | 'phosphor';
export type Round = 'lead' | 'steel';
export type Barrel = { shell: Shell; fired: boolean } | null;
const AMMO: readonly string[] = ['lead', 'steel', 'buckshot', 'phosphor'], RING: readonly string[] = ['heron_key', 'eel_key'], WORN: readonly string[] = ['shell_loops', 'huntsman'];
/** Where a thing goes: belt pouch, key ring, on the body, or one of the eight slots of the satchel. */
export const placeOf = (i: ItemId) => AMMO.includes(i) ? 'pouch' : RING.includes(i) ? 'ring' : WORN.includes(i) ? 'body' : 'satchel';
export type Pass = 'open' | 'locked' | 'wrong side' | 'dead';

export interface Save {
  version: 1; at: number; room: RoomId; feet: [number, number, number]; yaw: number; health: number; tonic: number; lamp: boolean;
  items: [ItemId, number][]; flags: Flag[]; clues: Clue[]; taken: string[]; opened: string[]; ajar: string[]; seen: RoomId[]; dead: Record<string, [number, number, number, number]>;
  doses: number; bandages: number; gun: 'provost' | 'huntsman'; loaded: Round; shell: Shell; mags: Record<Round, number>; barrels: [Barrel, Barrel]; seconds: number; shots: number; marks?: Record<string, number>;
}

export class GameState {
  items = new Map<ItemId, number>(); flags = new Set<Flag>(); clues = new Set<Clue>(); taken = new Set<string>(); /** doors that have been opened once */ opened = new Set<string>(); seen = new Set<RoomId>(); dead: Save['dead'] = {}; /** how far the machines have been worked: rings, valves, bells rung */ marks: Record<string, number> = {};
  /** marrow salts used so far; more than none changes the ending */ doses = 0; bandages = 0; seconds = 0; shots = 0; gun: 'provost' | 'huntsman' = 'provost'; loaded: Round = 'lead'; shell: Shell = 'buckshot'; mags: Record<Round, number> = { lead: PROVOST.capacity, steel: 0 }; barrels: [Barrel, Barrel] = [null, null];
  onFlag: (f: Flag) => void = () => {}; onItem: (i: ItemId, n: number) => void = () => {};

  count(i: ItemId) { return this.items.get(i) ?? 0; }
  has(i: ItemId) { return this.count(i) > 0; }
  /** Stacks in the satchel, in the order they were put there. */
  satchel(): [ItemId, number][] { return [...this.items].filter(([i, n]) => n > 0 && placeOf(i) === 'satchel'); }
  give(i: ItemId, n = 1): boolean { if (!this.has(i) && placeOf(i) === 'satchel' && this.satchel().length >= SLOTS) return false; const was = this.count(i); this.items.delete(i); this.items.set(i, was + n); this.onItem(i, n); return true; }
  take(i: ItemId, n = 1): boolean { const have = this.count(i); if (have < n) return false; if (have === n) this.items.delete(i); else this.items.set(i, have - n); this.onItem(i, -n); return true; }
  set(f: Flag) { if (this.flags.has(f)) return; this.flags.add(f); this.onFlag(f); }
  is(f: Flag) { return this.flags.has(f); }

  /** The same rule the lock test uses: a one-way door needs its own side only until it has been opened once. */
  pass(id: string, from: RoomId): Pass {
    const d = DOORS.find((x) => x.id === id)!; if (id === 'front') return this.is('shutters_down') && !this.is('boss_dead') ? 'dead' : 'open'; if (id === 'hall_lift' && this.is('lift_down')) return 'dead';
    if (d.opensFrom && this.opened.has(id)) return 'open'; if (d.lock && !(d.lock.type === 'item' ? this.has(d.lock.item) : this.is(d.lock.flag))) return 'locked'; return d.opensFrom && d.opensFrom !== from ? 'wrong side' : 'open';
  }

  // ---- guns. Rounds left in a pulled magazine stay in it.
  get reserve() { return this.count(this.loaded); }
  /** Rounds the player would hear while checking. */
  live(): number { return this.gun === 'provost' ? this.mags[this.loaded] : this.barrels.filter((b) => b && !b.fired).length; }
  spend(): Ammo | null { if (this.gun === 'provost') { if (this.mags[this.loaded] <= 0) return null; this.mags[this.loaded]--; this.shots++; return this.loaded; } const b = this.barrels.find((x) => x && !x.fired); if (!b) return null; b.fired = true; this.shots++; return b.shell; }
  canReload(): boolean { return this.gun === 'provost' ? this.mags[this.loaded] < PROVOST.capacity && this.count(this.loaded) > 0 : this.barrels.some((b) => !b || b.fired) && this.count('buckshot') + this.count('phosphor') > 0; }
  reload(): number {
    if (this.gun === 'provost') { const n = Math.min(PROVOST.capacity - this.mags[this.loaded], this.count(this.loaded)); if (n > 0) { this.take(this.loaded, n); this.mags[this.loaded] += n; } return Math.max(0, n); }
    let n = 0; for (let i = 0; i < HUNTSMAN.capacity; i++) { const b = this.barrels[i]; if (b && !b.fired) continue; const s = this.has(this.shell) ? this.shell : this.shell === 'buckshot' ? 'phosphor' : 'buckshot'; if (!this.take(s)) { this.barrels[i] = null; continue; } this.barrels[i] = { shell: s, fired: false }; n++; } return n;
  }
  /** Holding the weapon key: the other magazine, or the other shell for the next empty barrel. */
  swapAmmo(): boolean { if (this.gun === 'provost') { const o: Round = this.loaded === 'lead' ? 'steel' : 'lead'; if (!this.mags[o] && !this.has(o)) return false; this.loaded = o; return true; } const o: Shell = this.shell === 'buckshot' ? 'phosphor' : 'buckshot'; if (!this.has(o)) return false; this.shell = o; return true; }

  save(where: Pick<Save, 'room' | 'feet' | 'yaw' | 'health' | 'tonic' | 'lamp' | 'ajar'>): Save { return structuredClone({ version: 1, at: Date.now(), ...where, items: [...this.items], flags: [...this.flags], clues: [...this.clues], taken: [...this.taken], opened: [...this.opened], seen: [...this.seen], dead: this.dead, doses: this.doses, bandages: this.bandages, gun: this.gun, loaded: this.loaded, shell: this.shell, mags: this.mags, barrels: this.barrels, seconds: this.seconds, shots: this.shots, marks: this.marks }); }
  load(raw: Save) { const s = structuredClone(raw); this.items = new Map(s.items); this.flags = new Set(s.flags); this.clues = new Set(s.clues); this.taken = new Set(s.taken); this.opened = new Set(s.opened); this.seen = new Set(s.seen); this.dead = s.dead; this.doses = s.doses; this.bandages = s.bandages; this.gun = s.gun; this.loaded = s.loaded; this.shell = s.shell; this.mags = s.mags; this.barrels = s.barrels; this.seconds = s.seconds; this.shots = s.shots; this.marks = s.marks ?? {}; }
}
/** A spool from another version, or a damaged one, is refused instead of breaking the game. */
export function readable(s: unknown): s is Save { const v = s as Save; return !!v && v.version === 1 && Array.isArray(v.items) && Array.isArray(v.flags) && Array.isArray(v.taken) && Array.isArray(v.opened) && Array.isArray(v.feet) && v.feet.length === 3 && v.feet.every(Number.isFinite) && v.health > 0 && v.health <= PLAYER.health; }

export type Spool = 'lodge' | 'lift';
const store = (mode: IDBTransactionMode) => new Promise<IDBObjectStore>((ok, no) => { const r = indexedDB.open('saltmarrow', 1); r.onupgradeneeded = () => r.result.createObjectStore('spools'); r.onerror = () => no(r.error); r.onsuccess = () => ok(r.result.transaction('spools', mode).objectStore('spools')); });
const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export const spools = {
  async write(k: Spool, s: Save) { await done((await store('readwrite')).put(s, k)); },
  async read(k: Spool): Promise<Save | null> { try { const s: unknown = await done((await store('readonly')).get(k)); return readable(s) ? s : null; } catch { return null; } },
  /** The newest of the two. */
  async latest(): Promise<Save | null> { const [a, b] = await Promise.all([this.read('lodge'), this.read('lift')]); return !a ? b : !b ? a : a.at > b.at ? a : b; },
};
