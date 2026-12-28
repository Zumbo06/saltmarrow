// Orrin's voice: one sentence after another at the pace of speech, broken off when he is hit, and taken up again.
import * as THREE from 'three/webgpu';
import { AGAIN, LINES, REMARKS, type Mood, type Remark } from '../data/orrin.ts';
import type { Spoken } from '../data/sounds.ts';
import type { Game } from './game.ts';

const WORD = .36, GAP = [2.4, 4.6] as const;
/** `from`: how much of the whole sentence, 0..1, was said before he was hit. */
interface Line { id: Spoken; text: string; from: number }
export class Orrin {
  private g: Game; private mood: Mood | null = null; private next = 0; private line: Line | null = null; private words: string[] = []; private t = 0; private long = 0; private wait = 0; private rest: Line | null = null; private polite = 0; /** has he asked her pardon yet? */ private asked = false; /** where the sound comes from */ mouth = new THREE.Vector3();
  constructor(g: Game) { this.g = g; }
  /** Is he in the middle of a sentence? */ get talking() { return this.words.length > 0; }
  reset() { this.quiet(); this.t = this.wait = this.next = this.polite = 0; }
  /** From now on he speaks like this. */
  turn(m: Mood, wait = 1) { this.mood = m; this.next = 0; this.rest = null; this.wait = wait; }
  quiet() { this.mood = null; this.words = []; this.line = this.rest = null; this.asked = false; }
  remark(r: Remark) { this.rest = null; this.asked = false; this.say({ id: `${this.mood === 'water' ? 'household' : 'orrin'}_${r}`, text: REMARKS[r] + (r === 'end' ? '—' : ''), from: 0 }); }
  private say(l: Line) { this.line = l; this.words = l.text.split(' '); this.t = 0; const s = this.g.lasts(l.id); this.long = s ? s * (1 - l.from) : Math.max(1.6, this.words.length * WORD); this.show(l.text, this.long + .5); this.g.onSound(l.id, this.mouth, 1, l.from); }
  private show(text: string, seconds: number) { this.g.say(`${this.mood === 'water' ? 'The Household' : 'Orrin'}: ${text}`, seconds); }
  /** He was hit. */
  cut() {
    if (!this.words.length || !this.line) { this.wait = Math.max(this.wait, 1.6); return; } const w = this.words, l = this.line, n = Math.max(1, Math.min(w.length - 1, Math.floor(this.t / this.long * w.length))); if (!this.rest) this.rest = { id: l.id, text: w.slice(n).join(' '), from: l.from + (1 - l.from) * n / w.length }; this.asked = false; this.show(w.slice(0, n).join(' ').replace(/[.,]$/, '') + '—', 1.5); this.words = []; this.wait = 2; this.g.onSound('orrin_stop', this.mouth, .6);
  }
  update(dt: number) {
    if (this.words.length) { this.t += dt; if (this.t < this.long) return; this.words = []; this.wait = this.rest ? .25 : GAP[0] + Math.random() * (GAP[1] - GAP[0]); return; } if (!this.mood || (this.wait -= dt) > 0 || this.g.quiet > 0 /* somebody else's caption */) return;
    if (this.rest && !this.asked) { const k = this.polite++ % AGAIN.length; this.asked = true; this.say({ id: `orrin_again${k + 1}`, text: AGAIN[k], from: 0 }); return; }
    if (this.rest) { const r = this.rest; this.rest = null; this.asked = false; this.say({ ...r, text: r.text[0].toUpperCase() + r.text.slice(1) }); return; } const all = LINES[this.mood], i = this.next++ % all.length; this.say({ id: `${this.mood === 'water' ? 'household_water' : this.mood === 'ring' ? 'orrin_ring' : 'orrin_table'}${i + 1}`, text: all[i], from: 0 });
  }
}
