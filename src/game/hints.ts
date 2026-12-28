// Shows what can be used: a warm outline around things that lie about, a small light at valves, levers and the like, and the
// name of the key beside the one within reach. Only what she could really see gets one. Can be switched off in the settings.
import * as THREE from 'three/webgpu';
import { HINT } from '../engine/pipeline.ts';
import type { Game } from './game.ts';
import type { Usable } from './interact.ts';

/** Metres within which things are marked, and how strongly while they are out of reach. */
const FAR = 4.6, FAINT = .55, DOTS = 10;
interface Mark { u: Usable; k: number; want: number }
export class Hints {
  g: Game; marks = new Map<string, Mark>(); private look = 0; private lit = new Set<THREE.Mesh>(); private root = document.createElement('div'); private dots: HTMLElement[] = []; private key = document.createElement('b'); private cap = document.createElement('kbd'); private what = document.createElement('span'); private how = document.createElement('small');
  constructor(g: Game) { this.g = g; this.root.id = 'hints'; this.root.setAttribute('aria-hidden', 'true'); for (let i = 0; i < DOTS; i++) { const d = document.createElement('i'); d.hidden = true; this.dots.push(d); this.root.append(d); } this.key.hidden = this.what.hidden = this.how.hidden = true; this.key.append(this.cap, this.what, this.how); this.root.append(this.key); document.body.append(this.root); }
  private get on() { const g = this.g; return g.p.settings.highlight && !g.over && !g.ending.on && !g.held.busy; }
  /** Is it close by, usable, and in plain sight? */
  private shows(u: Usable): boolean {
    const g = this.g, e = g.player.eye; if (Array.isArray(u.room) ? !u.room.includes(g.room) : u.room !== g.room) return false; const d = _d.copy(u.at).sub(e), l = d.length(); if (l > FAR || Math.abs(d.y) > 2.4 || u.can && !u.can()) return false;
    const hit = g.p.phys.cast(e, d.divideScalar(l), l, 1 | 2); return !hit || hit.t >= l - (u.glimpse ?? u.slack ?? .22);
  }
  update(dt: number) {
    const g = this.g, u = g.p.pipeline.u, on = this.on, near = g.interact.near; if (!on && !this.marks.size) { if (u.hints.value) { u.hints.value = 0; this.root.hidden = true; } return; }
    if ((this.look -= dt) <= 0) { this.look = .13; for (const m of this.marks.values()) m.want = 0; if (on) for (const x of g.interact.list.values()) { const door = x.id.startsWith('door:'); if (x !== near && (door || !this.shows(x))) continue; const m = this.marks.get(x.id); if (m) { m.u = x; m.want = FAINT; } else this.marks.set(x.id, { u: x, k: 0, want: FAINT }); } }
    if (near && on && !this.marks.has(near.id)) this.marks.set(near.id, { u: near, k: 0, want: FAINT }); const beat = .82 + .18 * Math.sin(g.time * 4.2), now = new Set<THREE.Mesh>(); let n = 0, most = 0;
    for (const [id, m] of this.marks) {
      const want = !on || g.interact.list.get(id) !== m.u ? 0 : m.u === near ? 1 : m.want; m.k += (want - m.k) * (1 - Math.exp(-(want > m.k ? 9 : 6) * dt)); if (m.k < .015 && !want) { this.marks.delete(id); continue; }
      let drawn = 0; for (const o of m.u.mesh?.() ?? []) o.traverse((c) => { const x = c as THREE.Mesh; if (!x.isMesh) return; x.userData.hint = m.k * beat; x.layers.enable(HINT); now.add(x); drawn++; }); if (drawn) most = 1;
      else if (n < DOTS && g.p.witness.screen(m.u.at, _p)) { const d = this.dots[n++]; d.hidden = false; d.className = m.u === near ? 'near' : ''; d.style.opacity = String(Math.min(1, m.k * 1.5) * beat); d.style.transform = `translate(${(_p.x * innerWidth).toFixed(1)}px, ${(_p.y * innerHeight).toFixed(1)}px)`; }
    }
    for (const x of this.lit) if (!now.has(x)) { x.userData.hint = 0; x.layers.disable(HINT); } this.lit = now; for (let i = n; i < DOTS; i++) this.dots[i].hidden = true; u.hints.value = most; this.root.hidden = false;
    // what stands there can change while she holds it, so that label stays; the bare key goes once it is pressed
    const k = near && on ? this.marks.get(near.id) : undefined, hung = near?.tag?.(), show = !!k && (!g.interact.grip || !!near!.text) && g.p.witness.screen(hung ?? near!.at, _p); this.key.hidden = !show; if (!show) return; const x = (_p.x * innerWidth + (hung ? 0 : 22)).toFixed(1), y = (_p.y * innerHeight - (hung ? 0 : 15)).toFixed(1);
    say(this.cap, near!.held && !near!.how ? 'hold E' : 'E'); say(this.what, near!.text?.() ?? ''); say(this.how, near!.how ?? ''); this.key.style.opacity = String(k!.k); this.key.style.transform = `translate(${x}px, ${y}px)${hung ? ' translate(-50%, -50%)' : ''}`;
  }
}
const _d = new THREE.Vector3(), _p = new THREE.Vector2(), say = (e: HTMLElement, t: string) => { if (e.textContent !== t) { e.textContent = t; e.hidden = !t; } };
