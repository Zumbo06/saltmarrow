// Ines's own hands: one pose for every frame, put together from the clips that came with the model. Both guns and
// everything she holds hang on its bones; what she has been through can be read off them.
import * as THREE from 'three/webgpu';
import type { RoomId } from '../data/house.ts';
import { loadActor, part, Poser, type ActorModel } from '../engine/actor.ts';
import type { Lit } from '../engine/prop.ts';
import type { Game } from './game.ts';

export type Grip = 'Pistol' | 'Shotgun';
/** One clip that takes over, how far into it she is, and how much of the pose it has. */
export interface Act { clip: string; t: number; w: number }
export interface Pose { grip: Grip; /** 0 at the hip, 1 over the sights */ sights: number; /** seconds since the last shot */ fired: number; /** 0 lowered, 1 ready */ up: number; act: Act | null }
type Item = 'LinenBandage' | 'NerveTonic' | 'MarrowSalts' | 'Magazine38Lead' | 'Magazine38Steel' | 'ShellBuckshot' | 'ShellPhosphor';
const smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, TOUCH = .4, OUT = .23, EMPTY: Record<string, number> = { Bandage: 3.5, Salts: 1.2, Tonic: 1.5, WipeLens: 1.2 };

export class Hands {
  g: Game; rig = new THREE.Group(); lit: Lit; pose!: Poser; gun!: THREE.Object3D; ready: Promise<void>; /** how far the free hand is out, on the clock of the clip */ reach = 0; private touch = 0; private props = new Map<string, THREE.Object3D>(); private worn = new Map<string, THREE.Object3D>(); private wrist = new THREE.Vector3(); private straight = {} as Record<Grip, THREE.Quaternion>; private items!: ActorModel; private wiping = -1; private shoving = -1;
  constructor(g: Game) { this.g = g; this.rig.name = 'hands'; this.lit = g.actors.add(this.rig, 'hall', 0); this.ready = this.load(); }
  private async load() {
    const refl = this.g.p.house.shared.reflections, lights = this.g.held.lights as never, [m, items] = await Promise.all([loadActor('ines_hands', refl, lights), loadActor('items', refl, lights)]); this.items = items; this.pose = new Poser(m.scene, m.clips); this.gun = this.pose.node('Gun'); this.rig.add(this.own(m.scene));
    m.scene.traverse((o) => { if (/^(Bandage\d|SaltCrust\d|ShellCuff|CuffShell\d)/.test(o.name)) { this.worn.set(o.name, o); o.visible = false; } });
    for (const [bone, list] of [['PropR', ['LinenBandage', 'NerveTonic']], ['PropL', ['MarrowSalts', 'Magazine38Lead', 'Magazine38Steel']]] as [string, Item[]][]) for (const n of list) this.hang(n, bone, n);
    for (const bone of ['PropL', 'PropR']) for (const n of ['ShellBuckshot', 'ShellPhosphor'] as const) for (const i of [0, 1]) this.hang(n, bone, `${bone} ${n} ${i}`).position.x = i ? .0112 : -.0112;
    const lid = this.props.get('MarrowSalts')!.getObjectByName('MarrowSaltsLid'); if (lid) lid.visible = false;
    this.pose.at('Reach', TOUCH); m.scene.updateMatrixWorld(true); this.pose.node('middle_01_l').getWorldPosition(this.wrist);
    for (const k of ['Pistol', 'Shotgun'] as const) { this.pose.at(k + '_Idle', 0); m.scene.updateMatrixWorld(true); this.straight[k] = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0).applyQuaternion(this.gun.getWorldQuaternion(new THREE.Quaternion())).normalize(), new THREE.Vector3(0, 0, -1)); }
  }
  /** Bones stand on end next to what hangs on them. */
  private hang(n: string, bone: string, key: string) { const o = part(this.items, n), pivot = new THREE.Object3D(); pivot.rotation.x = Math.PI / 2; o.visible = false; pivot.add(o); this.pose.node(bone).add(pivot); this.own(pivot); this.props.set(key, o); return o; }
  /** Where the sights of a gun lie while she aims, beside and above the line from her eye. */
  line(k: Grip, sight: THREE.Object3D): [number, number] { this.pose.at(k + '_Aim', 0); this.rig.updateMatrixWorld(true); const p = this.rig.worldToLocal(sight.getWorldPosition(new THREE.Vector3())); return [p.x, p.y]; }
  hold(gun: THREE.Object3D) { gun.rotation.x = Math.PI / 2; this.gun.add(this.own(gun)); }
  /** Lights a mesh like everything else that is held. */
  own(o: THREE.Object3D) { o.traverse((c) => { const m = c as THREE.Mesh; if (!m.isMesh || this.lit.meshes.includes(m)) return; m.userData.probe = this.lit.probe; m.userData.room = this.g.p.house.rooms.get(this.lit.room)!.data; m.frustumCulled = false; this.lit.meshes.push(m); }); return o; }
  reset() { this.reach = this.touch = 0; this.wiping = this.shoving = -1; }

  /** Her hand has to be on the thing: called when she uses something. */
  tap() { this.touch = .22; }
  shove() { this.shoving = 0; }
  /** Wipes the glass with a sleeve; she has to put the gun down for it. */
  wipe() { if (this.wiping < 0) this.wiping = 0; } unwipe() { this.wiping = -1; }
  get wiped() { return this.wiping; }
  /** What both hands are doing without a gun. */
  get empty(): Act | null { const c = this.g.care; if (c.doing) { const clip = { bandage: 'Bandage', salts: 'Salts', tonic: 'Tonic' }[c.doing]; return { clip, t: c.t, w: smooth(c.t / .22) * smooth((EMPTY[clip] - c.t) / .2) }; } return this.wiping >= 0 ? { clip: 'WipeLens', t: this.wiping, w: smooth(this.wiping / .15) * smooth((EMPTY.WipeLens - this.wiping) / .15) } : null; }

  update(dt: number, p: Pose, magazine: 'lead' | 'steel' | null, shells: { bone: 'PropL' | 'PropR'; list: ('buckshot' | 'phosphor')[] } | null) {
    const g = this.g, T = g.time, K = p.grip, q = this.pose, room = g.room as RoomId; if (this.lit.room !== room) g.actors.enter(this.lit, room);
    q.at(K + '_Idle', T % 4); q.mix(K + '_Aim', T % 4, p.sights); if (p.act) q.mix(p.act.clip, p.act.t, p.act.w); if (p.fired < q.length(K + '_Fire')) q.add(K + '_Fire', p.fired); if (p.up < 1) q.mix(K + '_Raise', p.up * q.length(K + '_Raise'), smooth((1 - p.up) * 5));
    // the free hand goes out to whatever she could use, and all the way when she does
    const it = g.interact, away = p.act || p.sights > .6 || g.held.busy || g.care.busy || this.wiping >= 0 || this.shoving >= 0; this.touch = Math.max(0, this.touch - dt); const want = this.touch > 0 || it.grip ? TOUCH : it.near && !away ? OUT : 0; this.reach += Math.max(-1.5 * dt, Math.min(1.9 * dt, want - this.reach));
    if (this.reach > .001) { const w = smooth(this.reach / .12); q.mix('Reach', this.reach, w, 'l'); const arm = q.node('upperarm_l'), to = _a.copy(it.hand).sub(this.rig.position).applyQuaternion(_q.copy(this.rig.quaternion).invert()).sub(arm.position), from = _b.copy(this.wrist).sub(arm.position); _q.setFromUnitVectors(from.normalize(), to.normalize()); const turn = 2 * Math.acos(Math.min(1, Math.abs(_q.w))), k = w * Math.min(1, .75 / Math.max(turn, .001)); arm.quaternion.premultiply(_q2.identity().slerp(_q, k)); }
    if (this.shoving >= 0) { this.shoving += dt; const t = this.shoving, L = q.length('Shove'); if (t >= L) this.shoving = -1; else q.mix('Shove', t, smooth(t / .1) * smooth((L - t) / .25), 'l'); }
    if (this.wiping >= 0 && (this.wiping += dt) >= EMPTY.WipeLens) this.wiping = -1; const e = this.empty; if (e) q.mix(e.clip, e.t, e.w, 'lr'); this.show(e, magazine, shells);
  }
  private show(e: Act | null, magazine: 'lead' | 'steel' | null, shells: { bone: string; list: string[] } | null) {
    const s = this.g.state, on = (k: string, v: boolean) => { const o = this.props.get(k); if (o) o.visible = v; }, t = e?.t ?? 0, is = (c: string) => e?.clip === c;
    on('LinenBandage', is('Bandage') && t > .3 && t < 2.95); on('MarrowSalts', is('Salts') && t > .16 && t < 1.1); on('NerveTonic', is('Tonic') && t > .18 && t < 1.45); const cork = this.props.get('NerveTonic')?.getObjectByName('NerveTonicCork'); if (cork) cork.visible = t < .55; on('Magazine38Lead', magazine === 'lead'); on('Magazine38Steel', magazine === 'steel');
    for (const bone of ['PropL', 'PropR']) for (const i of [0, 1]) for (const [k, n] of [['buckshot', 'ShellBuckshot'], ['phosphor', 'ShellPhosphor']]) on(`${bone} ${n} ${i}`, shells?.bone === bone && shells.list[i] === k);
    // linen stays on the left forearm, salt on the right hand, spare shells in the loops
    const linen = s.bandages + (is('Bandage') && t >= 2 ? 1 : 0), salt = Math.min(3, s.doses + (is('Salts') && t >= .58 ? 1 : 0)), loops = s.has('shell_loops'), spare = loops ? s.count('buckshot') + s.count('phosphor') - (shells?.bone === 'PropR' ? shells.list.length : 0) : 0;
    for (const [n, o] of this.worn) { const i = Number(n.at(-1)); o.visible = n.startsWith('Bandage') ? i <= linen : n.startsWith('Salt') ? i === salt : n === 'ShellCuff' ? loops : i <= spare; }
  }
  /** Turns the whole body of the pose so that the barrel at the hip points where the mouse points. */
  aim(k: Grip, hip: number, out: THREE.Quaternion) { return out.identity().slerp(this.straight[k], hip); }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
