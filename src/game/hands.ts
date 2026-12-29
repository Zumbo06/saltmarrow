// Ines's own hands: one pose for every frame, put together from the clips that came with the model. Both guns and
// everything she holds hang on its bones; what she has been through can be read off them.
import * as THREE from 'three/webgpu';
import type { RoomId } from '../data/house.ts';
import { loadActor, part, Poser, type ActorModel } from '../engine/actor.ts';
import { Fade } from '../engine/motion.ts';
import type { Lit } from '../engine/prop.ts';
import type { Game } from './game.ts';

export type Grip = 'Pistol' | 'Shotgun';
/** One clip that takes over, how far into it she is, and how much of the pose it has. */
export interface Act { clip: string; t: number; w: number }
export interface Pose { grip: Grip; /** 0 at the hip, 1 over the sights */ sights: number; /** seconds since the last shot */ fired: number; /** 0 lowered, 1 ready */ up: number; act: Act | null; /** 0..1: the gun is up in front of her eyes to be worked on */ hold: number }
type Item = 'LinenBandage' | 'NerveTonic' | 'MarrowSalts' | 'Magazine38Lead' | 'Magazine38Steel' | 'ShellBuckshot' | 'ShellPhosphor';
const smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, TOUCH = .4, OUT = .23, EMPTY: Record<string, number> = { Bandage: 3.5, Salts: 1.2, Tonic: 1.5, WipeLens: 1.2 };

export class Hands {
  g: Game; rig = new THREE.Group(); lit: Lit; pose!: Poser; gun!: THREE.Object3D; ready: Promise<void>; /** how far the free hand is out, on the clock of the clip */ reach = 0; private touch = 0; private props = new Map<string, THREE.Object3D>(); private worn = new Map<string, THREE.Object3D>(); private wrist = new THREE.Vector3(); private straight = {} as Record<Grip, THREE.Quaternion>; private items!: ActorModel; private wiping = -1; private shoving = -1; private fade!: Fade; private was = '';
  constructor(g: Game) { this.g = g; this.rig.name = 'hands'; this.lit = g.actors.add(this.rig, 'hall', 0); this.ready = this.load(); }
  private async load() {
    const refl = this.g.p.house.shared.reflections, lights = this.g.held.lights as never, [m, items] = await Promise.all([loadActor('ines_hands', refl, lights), loadActor('items', refl, lights)]); this.items = items; this.pose = new Poser(m.scene, m.clips); this.gun = this.pose.node('Gun'); const bones: THREE.Object3D[] = []; m.scene.traverse((o) => { if ((o as THREE.Bone).isBone) bones.push(o); }); this.fade = new Fade(bones); this.rig.add(this.own(m.scene));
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
  reset() { this.reach = this.touch = 0; this.fade?.forget(); this.was = ''; this.wiping = this.shoving = -1; }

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
    if (this.wiping >= 0 && (this.wiping += dt) >= EMPTY.WipeLens) this.wiping = -1; const e = this.empty; if (e) q.mix(e.clip, e.t, e.w, 'lr');
    // broken off in the middle, one movement runs over into the next
    const now = p.act && p.act.w > .05 ? p.act.clip : '', k = K + now; if (k !== this.was) { if (this.was.startsWith(K) && this.was !== K) this.fade.start(.2); this.was = k; } this.fade.step(dt); const own = 1 - (e?.w ?? 0); this.shoulder('l', (.85 + .15 * p.hold) * own); if (K === 'Shotgun') this.shoulder('r', p.hold * own); this.show(e, magazine, shells);
  }
  private show(e: Act | null, magazine: 'lead' | 'steel' | null, shells: { bone: string; list: string[] } | null) {
    const s = this.g.state, on = (k: string, v: boolean) => { const o = this.props.get(k); if (o) o.visible = v; }, t = e?.t ?? 0, is = (c: string) => e?.clip === c;
    on('LinenBandage', is('Bandage') && t > .3 && t < 2.95); on('MarrowSalts', is('Salts') && t > .16 && t < 1.1); on('NerveTonic', is('Tonic') && t > .18 && t < 1.45); const cork = this.props.get('NerveTonic')?.getObjectByName('NerveTonicCork'); if (cork) cork.visible = t < .55; on('Magazine38Lead', magazine === 'lead'); on('Magazine38Steel', magazine === 'steel');
    for (const bone of ['PropL', 'PropR']) for (const i of [0, 1]) for (const [k, n] of [['buckshot', 'ShellBuckshot'], ['phosphor', 'ShellPhosphor']]) on(`${bone} ${n} ${i}`, shells?.bone === bone && shells.list[i] === k);
    // linen stays on the left forearm, salt on the right hand, spare shells in the loops
    const linen = s.bandages + (is('Bandage') && t >= 2 ? 1 : 0), salt = Math.min(3, s.doses + (is('Salts') && t >= .58 ? 1 : 0)), loops = s.has('shell_loops'), spare = loops ? s.count('buckshot') + s.count('phosphor') - (shells?.bone === 'PropR' ? shells.list.length : 0) : 0;
    for (const [n, o] of this.worn) { const i = Number(n.at(-1)); o.visible = n.startsWith('Bandage') ? i <= linen : n.startsWith('Salt') ? i === salt : n === 'ShellCuff' ? loops : i <= spare; }
  }
  /** Lets a shoulder sink, so that the sleeve does not hang in front of the lens. The hand stays where it is and the elbow finds its own place between the two. */
  private shoulder(side: 'l' | 'r', k: number) {
    const q = this.pose, U = q.node('upperarm_' + side), L = q.node('lowerarm_' + side), H = q.node('hand_' + side), a = L.position.length(), b = H.position.length(), m = side === 'l' ? -1 : 1; if (k < .01) return; this.inward ??= U.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(this.rig.getWorldQuaternion(_q));
    const elbow = _a.copy(L.position).applyQuaternion(U.quaternion).add(U.position), fore = _q.copy(U.quaternion).multiply(L.quaternion), hand = _b.copy(H.position).applyQuaternion(fore).add(elbow), held = _q3.copy(fore).multiply(H.quaternion); U.position.add(_c.set(m * SINK[0], SINK[1], SINK[2]).multiplyScalar(k).applyQuaternion(this.inward));
    const to = _c.copy(hand).sub(U.position), far = (a + b) * .985; let d = to.length(); to.divideScalar(d); if (d > far) { U.position.copy(hand).addScaledVector(to, -far); d = far; } const cos = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))), out = _d.set(m * .5, -1, .2).applyQuaternion(this.inward); out.addScaledVector(to, -out.dot(to)).normalize(); const bent = _e.copy(U.position).addScaledVector(to, a * cos).addScaledVector(out, a * Math.sqrt(1 - cos * cos));
    // upper arm to the new elbow, forearm from there to the hand, and the hand as it was
    U.quaternion.premultiply(_q2.setFromUnitVectors(_g.copy(L.position).applyQuaternion(U.quaternion).normalize(), _f.copy(bent).sub(U.position).normalize())); fore.copy(U.quaternion).multiply(L.quaternion); const turn = _q2.setFromUnitVectors(_g.copy(H.position).applyQuaternion(fore).normalize(), _f.copy(hand).sub(bent).normalize()); fore.premultiply(turn); L.quaternion.copy(_q4.copy(U.quaternion).invert().multiply(fore)); H.quaternion.copy(_q4.copy(fore).invert().multiply(held));
  }
  private inward: THREE.Quaternion | null = null;
  /** Turns the whole body of the pose so that the barrel at the hip points where the mouse points. */
  aim(k: Grip, hip: number, out: THREE.Quaternion) { return out.identity().slerp(this.straight[k], hip); }
}
/** How far a shoulder sinks: outwards, up, back. */
const SINK = [.06, -.17, .01];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), _g = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion();
