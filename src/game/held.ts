// What Ines holds between her chest and the lens: papers, whatever she lifts up to read, the open satchel and the things
// she treats herself with. One at a time; the game does not stop for any of it.
import * as THREE from 'three/webgpu';
import { lights } from 'three/tsl';
import type { ItemId, RoomId } from '../data/house.ts';
import { ActorMaterial, HouseMaterial } from '../engine/material.ts';
import { prop, type Lit } from '../engine/prop.ts';
import type { Game } from './game.ts';
import { drawNotes, drawPlan, PAGE, PLAN, Sheet } from './sheets.ts';
import { ROOM } from '../data/house.ts';
import { SLOTS } from './state.ts';

export type Holding = 'nothing' | 'plan' | 'notes' | 'paper' | 'satchel' | 'heal';
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), ease = (r: number, dt: number) => 1 - Math.exp(-r * dt), smooth = (t: number) => t * t * (3 - 2 * t);
/** How far from the lens a thing is held, how it is turned, and its size against the real one. */
const POSE: Record<string, { at: [number, number, number]; r: [number, number, number]; k?: number }> = {
  plan: { at: [0, -.03, -.335], r: [-.12, 0, 0], k: .84 }, notes: { at: [0, -.03, -.3], r: [-.1, .03, .012], k: .82 }, service: { at: [0, -.02, -.2], r: [1.32, 0, .02] }, almanac: { at: [-.04, -.02, -.27], r: [1.25, 0, 0] }, gardener: { at: [0, -.02, -.21], r: [1.3, 0, -.02] }, watch: { at: [0, -.03, -.13], r: [1.25, 0, 0] },
};
const BAG = { k: 1.35, at: [0, -.52, -.35] as const, cell: .108, row: .098 };

export class Held {
  g: Game; mode: Holding = 'nothing'; /** what comes up once the current thing is down */ next: Holding = 'nothing'; /** 0..1 */ up = 0; /** which cell of the satchel the hand is over */ over = 0; slots: (ItemId | null)[] = Array(SLOTS).fill(null); rig = new THREE.Group(); near = new THREE.SpotLight(0xffd3a0, 1.5, 0, 1.15, .6, 0); material: HouseMaterial; /** what lights things right in front of the lamp */ lights: ReturnType<typeof lights>; private lit: Lit; private sheets: Record<'plan' | 'notes', { sheet: Sheet; o: THREE.Object3D }>; private paper: { key: string; o: THREE.Object3D } | null = null; private wants: string | null = null; private bag = new THREE.Group(); private flap: THREE.Object3D; private inside = new Map<string, THREE.Object3D>(); private belt: THREE.Object3D[] = []; private hx = 0; private hy = 0; private treat: THREE.Object3D | null = null; private open = 0; private pool = new Map<string, THREE.Object3D>(); private reading: { near: THREE.Vector3; shut?: () => void } | null = null;
  constructor(g: Game) {
    this.g = g; this.lights = lights([this.near, g.p.bounce]); const own = this.lights as never; this.material = new HouseMaterial(g.p.house.shared, true); this.material.lightsNode = own; this.rig.name = 'held';
    const page = (size: readonly [number, number], w: number) => { const sheet = new Sheet(size), h = w * size[1] / size[0], geo = new THREE.PlaneGeometry(w, h, 14, 10), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w * 2, y = p.getY(i) / h * 2; p.setZ(i, (-x * x * .035 + Math.sin(y * 2.2 + x) * .008) * w); } geo.computeVertexNormals(); const m = new ActorMaterial(g.p.house.shared.reflections, { map: sheet.texture, roughness: .9, side: THREE.DoubleSide }); m.name = 'sheet'; m.lightsNode = own; const o = new THREE.Object3D(); o.add(new THREE.Mesh(geo, m)); this.rig.add(o); return { sheet, o }; };
    this.sheets = { plan: page(PLAN, .43), notes: page(PAGE, .27) }; this.bag.scale.setScalar(BAG.k); this.bag.add(this.make('satchel')); this.flap = this.make('satchel_flap'); this.flap.position.set(0, .005, -.085); this.bag.add(this.flap); this.rig.add(this.bag); this.lit = g.actors.add(this.rig, 'hall', 0); this.lit.meshes.length = 0; this.hide();
  }
  /** Meshes made later still have to know the light around Ines. */
  own(o: THREE.Object3D) { o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.userData.probe = this.lit.probe; m.userData.room = this.g.p.house.rooms.get(this.lit.room)!.data; m.castShadow = false; m.frustumCulled = false; if (!this.lit.meshes.includes(m)) this.lit.meshes.push(m); } }); return o; }
  private make(name: string) { const o = prop(this.g.p.house, name); o.traverse((c) => { if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).material = this.material; }); return o; }
  private get(name: string, n = 0) { const k = name + n; let o = this.pool.get(k); if (!o) this.pool.set(k, o = this.own(this.make(name))); return o; }
  private hide() { for (const c of this.rig.children) c.visible = false; }

  /** Both hands are away from the gun. */
  get busy() { return this.mode !== 'nothing' || this.next !== 'nothing'; }
  get still() { return this.up > .98 && this.next === this.mode; }
  toggle(m: Holding) { this.next = this.next === m ? 'nothing' : m; if (m === 'paper') this.wants = null; }
  /** Lifts something from the room or the satchel up to the lens. It goes back when she walks away or presses again. */
  read(key: string, near: THREE.Vector3, shut?: () => void) { if (this.reading) this.reading.shut?.(); this.wants = key; this.reading = { near: near.clone(), shut }; this.next = 'paper'; if (this.mode === 'paper' && this.paper?.key !== key) this.up = Math.min(this.up, .01); }
  close() { this.next = 'nothing'; }
  reset() { this.mode = this.next = 'nothing'; this.up = this.open = 0; this.wants = null; this.reading?.shut?.(); this.reading = null; this.treat = null; this.slots.fill(null); this.hide(); }
  show(name: string | null) { if (this.treat) this.treat.visible = false; this.treat = name ? this.get(name, 90) : null; if (this.treat) { this.rig.add(this.treat); this.next = 'heal'; } else if (this.next === 'heal') this.next = 'nothing'; }

  private enter(m: Holding) {
    this.mode = m; this.hide(); const s = this.g.state, f = this.g.player.feet;
    if (m === 'plan') { const here = ROOM[this.g.room]; this.sheets.plan.sheet.draw((c) => drawPlan(c, s, { x: f.x, z: f.z, floor: here.plan })); this.own(this.sheets.plan.o).visible = true; this.g.onSound('paper', null, .5); }
    if (m === 'notes') { this.sheets.notes.sheet.draw((c) => drawNotes(c, s)); this.own(this.sheets.notes.o).visible = true; this.g.onSound('paper', null, .5); }
    if (m === 'paper' && this.wants) { const key = this.wants, o = this.get({ gardener: 'notes' }[key] ?? key, 80); this.rig.add(o); o.visible = true; this.paper = { key, o }; this.g.onSound('paper', null, .4); }
    if (m === 'satchel') { this.fill(); this.own(this.bag).visible = true; this.g.onSound('satchel', null, .6); }
  }
  /** Things keep the cell they were put in. */
  private fill() {
    const s = this.g.state, have = s.satchel(); this.slots = this.slots.map((i) => i && have.some(([x]) => x === i) ? i : null); for (const [i] of have) if (!this.slots.includes(i)) { const k = this.slots.indexOf(null); if (k >= 0) this.slots[k] = i; } for (const o of [...this.inside.values(), ...this.belt]) o.visible = false; this.inside.clear();
    this.slots.forEach((i, k) => { if (!i) return; const n = Math.min(3, s.count(i)); for (let j = 0; j < n; j++) { const o = this.get(i, j); this.rig.add(o); o.visible = true; this.inside.set(k + ':' + j, o); } });
    // the belt pouch lies open beside it: every round she has left can be counted
    this.belt = []; const row = (name: string, count: number, r: number, gap: number) => { for (let j = 0; j < Math.min(count, 12); j++) { const o = this.get(name, 20 + j); this.rig.add(o); o.visible = true; o.position.set(.33 + j % 6 * gap, BAG.at[1] - .04, BAG.at[2] - .1 + r * .052 + Math.floor(j / 6) * .024); o.rotation.set(-.35, 0, 0); o.scale.setScalar(1.15); this.belt.push(o); } }; row('round_lead', s.count('lead'), 0, .02); row('round_steel', s.count('steel'), 1, .02); row('shell_red', s.count('buckshot'), 2, .027); row('shell_white', s.count('phosphor'), 3, .027);
    (['heron_key', 'eel_key'] as const).forEach((i, j) => { if (!s.has(i)) return; const o = this.get(i, 60); this.rig.add(o); o.visible = true; o.position.set(-.33 - j * .05, BAG.at[1] + .02, BAG.at[2] + .02); o.rotation.set(-.9, .25, .1); o.scale.setScalar(1.3); this.belt.push(o); });
  }
  /** Mouse travel while the satchel is open moves the hand, not the gun. */
  private choose(dx: number, dy: number) { this.hx = Math.max(0, Math.min(3.99, this.hx + dx * 5)); this.hy = Math.max(0, Math.min(1.99, this.hy + dy * 5)); const was = this.over; this.over = Math.floor(this.hy) * 4 + Math.floor(this.hx); if (was !== this.over && this.slots[this.over]) this.g.onSound('touch', null, .25); }

  update(dt: number) {
    const g = this.g, i = g.p.input, p = g.player, free = !p.frozen;
    if (free && !g.care.busy) { if (i.pressed('plan')) this.toggle('plan'); if (i.pressed('notes')) this.toggle('notes'); if (i.pressed('satchel')) this.toggle('satchel'); }
    if (this.mode === 'satchel' && this.next === 'satchel') { const [dx, dy] = p.stolen; this.choose(dx, dy); if (i.wheel) this.choose(i.wheel * .2, 0); if (this.still && (i.pressed('use') || i.pressed('fire'))) { const it = this.slots[this.over]; if (it) g.care.fromBag(it); } }
    if ((p.sprinting || i.pressed('shove')) && this.next !== 'heal') this.next = 'nothing'; if (this.busy && this.mode !== 'satchel' && this.next !== 'heal' && (i.pressed('fire') || i.pressed('sights') || i.pressed('gun1') || i.pressed('gun2') || i.pressed('reload'))) this.next = 'nothing';
    if (this.reading && this.next === 'paper' && Math.hypot(this.reading.near.x - p.feet.x, this.reading.near.z - p.feet.z) > 1.9) this.next = 'nothing';
    // one thing goes down before the next comes up
    const stay = this.next === this.mode && !(this.mode === 'paper' && this.wants !== this.paper?.key); this.up = Math.max(0, Math.min(1, this.up + (stay && this.mode !== 'nothing' ? dt / .32 : -dt / .24))); if (!stay && this.up <= 0) { if (this.mode === 'paper' && (this.next !== 'paper' || this.wants !== this.paper?.key)) { if (this.next !== 'paper') { this.reading?.shut?.(); this.reading = null; } } this.enter(this.next); } p.bag = this.mode === 'satchel' && this.next === 'satchel';
    const room = g.room as RoomId; if (this.lit.room !== room) g.actors.enter(this.lit, room); this.rig.userData.hidden = this.mode === 'nothing'; this.pose(dt);
  }
  private pose(dt: number) {
    const p = this.g.player, e = smooth(this.up), key = this.mode === 'paper' ? this.paper?.key ?? '' : this.mode; this.rig.position.copy(p.eye);
    if (this.mode === 'satchel') { this.rig.rotation.set(0, p.yaw, 0); this.bag.position.set(BAG.at[0], BAG.at[1] - (1 - e) * .35, BAG.at[2]); this.open += ((this.up > .7 ? 1 : 0) - this.open) * ease(9, dt); this.flap.rotation.x = -2.35 * this.open;
      this.slots.forEach((it, k) => { if (!it) return; for (let j = 0; j < 3; j++) { const o = this.inside.get(k + ':' + j); if (!o) continue; const cx = (k % 4 - 1.5) * BAG.cell, cz = (Math.floor(k / 4) - .5) * BAG.row, on = k === this.over ? 1 : 0, l = (o.userData.lift ?? 0) + (on - (o.userData.lift ?? 0)) * ease(14, dt); o.userData.lift = l; const cyl = it.startsWith('cylinder'), tall = cyl ? .09 : it === 'crank_handle' ? .0 : 0; o.position.set(cx + (j === 1 ? .012 : j === 2 ? -.01 : 0), this.bag.position.y - .135 * BAG.k + tall + j * (it === 'bandage' ? .064 : it === 'salts' ? .05 : .03) + l * .075, BAG.at[2] + cz + (j ? .012 : 0)); o.rotation.set(l * .35, j * .7 + (cyl ? 0 : .3), cyl ? Math.PI / 2 : 0); o.scale.setScalar(it === 'galvanic_cell' ? .8 : 1); } }); for (const o of this.belt) o.visible = this.up > .5; return; }
    this.rig.rotation.set(p.pitch, p.yaw, 0, 'YXZ'); const q = POSE[key]; if (q) { const o = this.mode === 'paper' ? this.paper!.o : this.sheets[this.mode as 'plan' | 'notes'].o; o.position.set(q.at[0], q.at[1] - (1 - e) * .34, q.at[2] + (1 - e) * .06); o.rotation.set(q.r[0] - (1 - e) * .9, q.r[1], q.r[2]); o.scale.setScalar(q.k ?? 1); } else if (this.mode === 'paper' && this.paper) { const o = this.paper.o; o.position.set(0, -.05 - (1 - e) * .3, -.19); o.rotation.set(.15, 0, 0); }
    if (this.mode === 'heal' && this.treat) { const [x, y, z, rx, ry, rz] = this.g.care.pose(); this.treat.visible = true; this.treat.position.set(x, y - (1 - e) * .3, z); this.treat.rotation.set(rx, ry, rz); }
  }
  /** The lamp is a hand's breadth away from these things, far closer than the light of a room: they get its spill instead. */
  light(on: boolean, from: THREE.Vector3, dir: THREE.Vector3) { this.near.intensity = on ? this.mode === 'satchel' ? .5 : .7 : 0; this.near.position.copy(from); this.near.target.position.copy(from).add(dir); this.near.updateMatrixWorld(); this.near.target.updateMatrixWorld(); }
}
void V;
