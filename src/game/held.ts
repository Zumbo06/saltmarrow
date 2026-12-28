// What Ines holds between her chest and the lens: papers, whatever she lifts up to read, and the open satchel. One at a time; the game does not stop for any of it.
import * as THREE from 'three/webgpu';
import { lights } from 'three/tsl';
import type { ItemId, RoomId } from '../data/house.ts';
import { ActorMaterial } from '../engine/material.ts';
import type { Lit } from '../engine/prop.ts';
import { Things } from './things.ts';
import type { Game } from './game.ts';
import { drawNotes, drawPlan, PAGE, PLAN, Sheet } from './sheets.ts';
import { ROOM } from '../data/house.ts';
import { SLOTS } from './state.ts';

export type Holding = 'nothing' | 'plan' | 'notes' | 'paper' | 'satchel';
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), ease = (r: number, dt: number) => 1 - Math.exp(-r * dt), smooth = (t: number) => t * t * (3 - 2 * t);
/** How far from the lens a thing is held, how it is turned, and its size against the real one. */
const POSE: Record<string, { at: [number, number, number]; r: [number, number, number]; k?: number }> = {
  plan: { at: [0, -.03, -.335], r: [-.12, 0, 0], k: .84 }, notes: { at: [0, -.03, -.3], r: [-.1, .03, .012], k: .82 }, service: { at: [0, -.02, -.15], r: [1.38, 0, .02] }, almanac: { at: [0, -.02, -.25], r: [1.35, 0, 0] }, gardener: { at: [0, -.02, -.2], r: [1.36, 0, -.02] }, watch: { at: [0, -.015, -.085], r: [1.3, 0, 0] }, card: { at: [0, -.045, -.235], r: [.33, 0, .015] },
};
/** Light on a page in her hands, with the lamp and without it, and where it comes from: behind the lens and above it. */
const READ = { lamp: 1.25, dark: .45, back: .06, up: .1 } as const;
/** The satchel from the lens, and how far its mouth leans towards her; the belt pouch and the key ring from the satchel. */
const BAG = [0, -.72, -.4] as const, LEAN = .38, POUCH = [.4, .05, .03] as const, RING = [-.34, .16, .04] as const;
/** Height of the things that stand in the satchel; small ones sit in raised pockets so that they can be seen. */
const TALL: Partial<Record<ItemId, number>> = { bandage: .052, salts: .076, tonic: .135, crank_handle: .22, galvanic_cell: .36, cylinder1: .18, cylinder2: .18, cylinder3: .18 };
/** Two deep pockets on the left for the big things, six small ones beside them. */
const order = (i: ItemId) => i === 'galvanic_cell' || i === 'crank_handle' ? [0, 1, 2, 3, 4, 5, 6, 7] : [2, 3, 4, 5, 6, 7, 1, 0];

export class Held {
  g: Game; mode: Holding = 'nothing'; /** what comes up once the current thing is down */ next: Holding = 'nothing'; /** 0..1 */ up = 0; /** which cell of the satchel the hand is over */ over = 0; slots: (ItemId | null)[] = Array(SLOTS).fill(null); rig = new THREE.Group(); near = new THREE.SpotLight(0xffd3a0, 1.5, 0, 1.15, .6, 0); /** the room's bounce light as it falls on held things: a muzzle flash a hand away would burn them out */ spill = new THREE.PointLight(0xffc489, 0, 6, 1.6); /** what lights things right in front of the lamp */ lights: ReturnType<typeof lights>; private lit: Lit; ready: Promise<void>; private things = new Things(); /** what is made here and not cut from a model, by its key */ kinds = new Map<string, () => THREE.Object3D>(); private pockets: THREE.Vector3[] = []; private rounds: THREE.Vector3[] = []; private shells: THREE.Vector3[] = []; private sheets: Record<'plan' | 'notes', { sheet: Sheet; o: THREE.Object3D }>; private paper: { key: string; o: THREE.Object3D } | null = null; private wants: string | null = null; private bag = new THREE.Group(); private flap!: THREE.Object3D; private inside = new Map<string, THREE.Object3D>(); private belt: THREE.Object3D[] = []; private hx = 0; private hy = 0; private open = 0; private pool = new Map<string, THREE.Object3D>(); private reading: { near: THREE.Vector3; shut?: () => void } | null = null;
  constructor(g: Game) {
    this.g = g; this.lights = lights([this.near, this.spill]); const own = this.lights as never; this.rig.name = 'held';
    const page = (size: readonly [number, number], w: number) => { const sheet = new Sheet(size), h = w * size[1] / size[0], geo = new THREE.PlaneGeometry(w, h, 14, 10), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w * 2, y = p.getY(i) / h * 2; p.setZ(i, (-x * x * .035 + Math.sin(y * 2.2 + x) * .008) * w); } geo.computeVertexNormals(); const m = new ActorMaterial(g.p.house.shared.reflections, { map: sheet.texture, roughness: .9, side: THREE.DoubleSide }); m.name = 'sheet'; m.lightsNode = own; const o = new THREE.Object3D(); o.add(new THREE.Mesh(geo, m)); this.rig.add(o); return { sheet, o }; };
    this.sheets = { plan: page(PLAN, .43), notes: page(PAGE, .27) }; this.rig.add(this.bag); this.lit = g.actors.add(this.rig, 'hall', 0); this.lit.meshes.length = 0; this.hide(); this.ready = this.load();
  }
  private async load() {
    await this.things.load(this.g.p.house.shared.reflections, this.lights as never); const bag = this.things.get('Satchel'), pouch = this.things.get('BeltPouch'), at = (o: THREE.Object3D, n: string, list: THREE.Vector3[]) => { for (let i = 1; ; i++) { const p = o.getObjectByName(n + i); if (!p) return; list.push(p.position.clone()); } };
    at(bag, 'SatchelSlot', this.pockets); at(pouch, 'PouchMagazine', this.rounds); at(pouch, 'PouchShell', this.shells); this.flap = bag.getObjectByName('SatchelFlap')!; bag.getObjectByName('SatchelStrap')!.visible = false; pouch.position.set(...POUCH); this.bag.add(bag, pouch); this.own(this.bag);
  }
  /** Meshes made later still have to know the light around Ines. */
  own(o: THREE.Object3D) { o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.userData.probe = this.lit.probe; m.userData.room = this.g.p.house.rooms.get(this.lit.room)!.data; m.castShadow = false; m.frustumCulled = false; if (!this.lit.meshes.includes(m)) this.lit.meshes.push(m); } }); return o; }
  private get(name: string, n = 0) { const k = name + n; let o = this.pool.get(k); if (!o) this.pool.set(k, o = this.own(this.kinds.get(name)?.() ?? this.things.get(name))); return o; }
  private hide() { for (const c of this.rig.children) c.visible = false; }

  /** Both hands are away from the gun. */
  get busy() { return this.mode !== 'nothing' || this.next !== 'nothing'; }
  get still() { return this.up > .98 && this.next === this.mode; }
  toggle(m: Holding) { this.next = this.next === m ? 'nothing' : m; if (m === 'paper') this.wants = null; }
  /** Lifts something from the room or the satchel up to the lens. It goes back when she walks away or presses again. */
  read(key: string, near: THREE.Vector3, shut?: () => void) { if (this.reading) this.reading.shut?.(); this.wants = key; this.reading = { near: near.clone(), shut }; this.next = 'paper'; if (this.mode === 'paper' && this.paper?.key !== key) this.up = Math.min(this.up, .01); }
  close() { this.next = 'nothing'; }
  reset() { this.mode = this.next = 'nothing'; this.up = this.open = 0; this.wants = null; this.reading?.shut?.(); this.reading = null; this.slots.fill(null); this.hide(); }

  private enter(m: Holding) {
    if (this.mode === 'satchel' && m !== 'satchel') this.g.onSound('satchel_shut', null, .7); else if (this.mode === 'plan' && m === 'nothing') this.g.onSound('paper_away', null, .8); this.mode = m; this.hide(); const s = this.g.state, f = this.g.player.feet;
    if (m === 'plan') { const here = ROOM[this.g.room]; this.sheets.plan.sheet.draw((c) => drawPlan(c, s, { x: f.x, z: f.z, floor: here.plan }, this.g.guide.next)); this.own(this.sheets.plan.o).visible = true; this.g.onSound('paper', null, .5); }
    if (m === 'notes') { this.sheets.notes.sheet.draw((c) => drawNotes(c, s, this.g.guide.next)); this.own(this.sheets.notes.o).visible = true; this.g.onSound('sheet', null, .8); }
    if (m === 'paper' && this.wants) { const key = this.wants, o = this.get(key, 80); this.rig.add(o); o.visible = true; this.paper = { key, o }; this.g.onSound('sheet', null, .8); }
    if (m === 'satchel') { this.fill(); this.own(this.bag).visible = true; this.g.onSound('satchel', null, .6); }
  }
  /** Things keep the cell they were put in. */
  private fill() {
    const s = this.g.state, have = s.satchel(); this.slots = this.slots.map((i) => i && have.some(([x]) => x === i) ? i : null); for (const [i] of have) if (!this.slots.includes(i)) { const k = order(i).find((c) => !this.slots[c]); if (k !== undefined) this.slots[k] = i; } for (const o of [...this.inside.values(), ...this.belt]) o.visible = false; this.inside.clear();
    this.slots.forEach((i, k) => { if (!i) return; const n = Math.min(3, s.count(i)); for (let j = 0; j < n; j++) { const o = this.get(i, j); this.bag.add(o); o.visible = true; this.inside.set(k + ':' + j, o); } });
    // the belt pouch hangs open beside it: every round she has left can be counted. Lead stands on the left, steel on the right, shells in front
    this.belt = []; const put = (name: string, n: number, at: THREE.Vector3, y: number, dx = 0, dz = 0) => { const o = this.get(name, 20 + n); this.bag.add(o); o.visible = true; o.position.set(POUCH[0] + at.x + dx, POUCH[1] + at.y + y, POUCH[2] + at.z + dz); o.rotation.set(0, n * .9, 0); o.scale.setScalar(1); this.belt.push(o); };
    for (const [name, kind, first] of [['Round38Lead', 'lead', 0], ['Round38Steel', 'steel', 2]] as const) for (let j = 0; j < Math.min(16, s.count(kind)); j++) put(name, j, this.rounds[first + (j >> 3)], .068, (j % 4 - 1.5) * .0112, ((j >> 2) % 2 - .5) * .0112);
    const red = Math.min(8, s.count('buckshot')); for (let j = 0; j < Math.min(8, red + s.count('phosphor')); j++) put(j < red ? 'ShellBuckshot' : 'ShellPhosphor', j, this.shells[j], .012);
    const keys = (['heron_key', 'eel_key'] as const).filter((i) => s.has(i)); if (keys.length) { const o = this.get('KeyRing', 60); this.bag.add(o); o.visible = true; o.position.set(...RING); o.rotation.set(.75, 0, 0); this.belt.push(o); }
    keys.forEach((i, j) => { const o = this.get(i, 60), a = (j - .5 * (keys.length - 1)) * .7 + .1; this.bag.add(o); o.visible = true; o.rotation.set(.75, a, 0, 'YXZ'); o.rotation.order = 'XYZ'; o.position.set(RING[0] + Math.sin(a) * .125, RING[1] - Math.cos(a) * .125 * Math.sin(.75), RING[2] + Math.cos(a) * .125 * Math.cos(.75)); this.belt.push(o); });
  }
  /** Mouse travel while the satchel is open moves the hand, not the gun. */
  private choose(dx: number, dy: number) { this.hx = Math.max(0, Math.min(4.99, this.hx + dx * 5)); this.hy = Math.max(0, Math.min(1.99, this.hy + dy * 5)); const was = this.over, x = Math.floor(this.hx); this.over = x < 2 ? x : x + 3 * Math.floor(this.hy); if (was !== this.over && this.slots[this.over]) this.g.onSound('touch', null, .25); }

  update(dt: number) {
    const g = this.g, i = g.p.input, p = g.player, free = !p.frozen;
    if (free && !g.care.busy) { if (i.pressed('plan')) this.toggle('plan'); if (i.pressed('notes')) this.toggle('notes'); if (i.pressed('satchel')) this.toggle('satchel'); }
    if (this.mode === 'satchel' && this.next === 'satchel') { const [dx, dy] = p.stolen; this.choose(dx, dy); if (i.wheel) this.choose(i.wheel * .2, 0); if (this.still && (i.pressed('use') || i.pressed('fire'))) { const it = this.slots[this.over]; if (it) g.care.fromBag(it); } }
    if (p.sprinting || i.pressed('shove')) this.next = 'nothing'; if (this.busy && this.mode !== 'satchel' && (i.pressed('fire') || i.pressed('sights') || i.pressed('gun1') || i.pressed('gun2') || i.pressed('reload'))) this.next = 'nothing';
    if (this.reading && this.next === 'paper' && Math.hypot(this.reading.near.x - p.feet.x, this.reading.near.z - p.feet.z) > 1.9) this.next = 'nothing';
    // one thing goes down before the next comes up
    const stay = this.next === this.mode && !(this.mode === 'paper' && this.wants !== this.paper?.key); this.up = Math.max(0, Math.min(1, this.up + (stay && this.mode !== 'nothing' ? dt / .32 : -dt / .24))); if (!stay && this.up <= 0) { if (this.mode === 'paper' && (this.next !== 'paper' || this.wants !== this.paper?.key)) { if (this.next !== 'paper') { this.reading?.shut?.(); this.reading = null; } } this.enter(this.next); } p.bag = this.mode === 'satchel' && this.next === 'satchel';
    const room = g.room as RoomId; if (this.lit.room !== room) g.actors.enter(this.lit, room); this.rig.userData.hidden = this.mode === 'nothing'; this.pose(dt);
  }
  private pose(dt: number) {
    const p = this.g.player, e = smooth(this.up), key = this.mode === 'paper' ? this.paper?.key ?? '' : this.mode; this.rig.position.copy(p.eye);
    if (this.mode === 'satchel') {
      this.rig.rotation.set(0, p.yaw, 0); this.bag.position.set(BAG[0], BAG[1] - (1 - e) * .35, BAG[2]); this.bag.rotation.x = LEAN; this.open += ((this.up > .7 ? 1 : 0) - this.open) * ease(9, dt); this.flap.rotation.x = -2.62 * this.open;
      this.slots.forEach((it, k) => { if (!it) return; const at = this.pockets[k], h = TALL[it] ?? .1, n = Math.min(3, this.g.state.count(it)), low = Math.max(.012, .185 - h * n); for (let j = 0; j < 3; j++) { const o = this.inside.get(k + ':' + j); if (!o) continue; const on = k === this.over ? 1 : 0, l = (o.userData.lift ?? 0) + (on - (o.userData.lift ?? 0)) * ease(14, dt), crank = it === 'crank_handle'; o.userData.lift = l; o.position.set(at.x, at.y + low + j * h + l * .07 + (crank ? .02 : 0), at.z); o.rotation.set(l * .3, crank ? 0 : (k * 2.3 + j) % .8 - .4, crank ? Math.PI / 2 : 0); o.scale.setScalar(1); } }); for (const o of this.belt) o.visible = this.up > .5; return;
    }
    this.rig.rotation.set(p.pitch, p.yaw, 0, 'YXZ'); const q = POSE[key.split(':')[0]]; if (q) { const o = this.mode === 'paper' ? this.paper!.o : this.sheets[this.mode as 'plan' | 'notes'].o; o.position.set(q.at[0], q.at[1] - (1 - e) * .34, q.at[2] + (1 - e) * .06); o.rotation.set(q.r[0] - (1 - e) * .9, q.r[1], q.r[2]); o.scale.setScalar(q.k ?? 1); } else if (this.mode === 'paper' && this.paper) { const o = this.paper.o, h = TALL[key as ItemId] ?? .1, crank = key === 'crank_handle'; o.position.set(crank ? -.09 : 0, -.02 - (crank ? .05 : h / 2) - (1 - e) * .3, -.13 - h * .55); o.rotation.set(.12, .1, 0); }
  }
  /** The lamp is a hand's breadth away from these things, far closer than the light of a room: they get its spill instead. */
  light(on: boolean, from: THREE.Vector3, dir: THREE.Vector3) {
    // what she reads is held up into the light: it comes from just above the lens and falls flat onto the page, and a little of it is left without the lamp
    if (this.mode !== 'nothing' && this.mode !== 'satchel') { const p = this.g.player; this.near.intensity = (on ? READ.lamp : READ.dark) * (this.paper?.key === 'watch' && this.mode === 'paper' ? .6 /* white enamel */ : 1); this.near.position.copy(p.eye).addScaledVector(dir, -READ.back); this.near.position.y += READ.up; this.near.target.position.copy(p.eye).addScaledVector(dir, .25); }
    else { this.near.intensity = on ? .5 : 0; this.near.position.copy(from); this.near.target.position.copy(from).add(dir); }
    this.near.updateMatrixWorld(); this.near.target.updateMatrixWorld();
  }
  echo(b: THREE.PointLight, flash: boolean) { const s = this.spill; s.color.copy(b.color); s.position.copy(b.position); s.distance = flash ? 0 : b.distance; s.decay = flash ? 0 : b.decay; s.intensity = flash ? 1.1 : Math.min(4, b.intensity); s.updateMatrixWorld(); }
}
void V;
