// Orrin's voice: one sentence after another at the pace of speech, broken off when he is hit, and taken up again.
import * as THREE from 'three/webgpu';
import { AGAIN, LINES, REMARKS, type Mood, type Remark } from '../data/orrin.ts';
import type { Game } from './game.ts';

const WORD = .36, GAP = [2.4, 4.6] as const;
export class Orrin {
  private g: Game; private mood: Mood | null = null; private next = 0; private words: string[] = []; private t = 0; private long = 0; private wait = 0; private rest: string[] | null = null; private polite = 0; /** where the sound comes from */ mouth = new THREE.Vector3();
  constructor(g: Game) { this.g = g; }
  /** Is he in the middle of a sentence? */ get talking() { return this.words.length > 0; }
  reset() { this.mood = null; this.words = []; this.rest = null; this.t = this.wait = this.next = this.polite = 0; }
  /** From now on he speaks like this. */
  turn(m: Mood, wait = 1) { this.mood = m; this.next = 0; this.rest = null; this.wait = wait; }
  quiet() { this.mood = null; this.words = []; this.rest = null; }
  remark(r: Remark) { this.rest = null; this.say(REMARKS[r] + (r === 'end' ? '—' : '')); }
  private say(text: string) { this.words = text.split(' '); this.t = 0; this.long = Math.max(1.6, this.words.length * WORD); this.show(text, this.long + .5); this.g.onSound(this.mood === 'water' ? 'choir' : 'orrin', this.mouth, .8); }
  private show(text: string, seconds: number) { this.g.onSay(`${this.mood === 'water' ? 'The Household' : 'Orrin'}: ${text}`, seconds); }
  /** He was hit. */
  cut() {
    if (!this.words.length) { this.wait = Math.max(this.wait, 1.6); return; } const n = Math.max(1, Math.min(this.words.length - 1, Math.floor(this.t / WORD))); this.rest = this.words.slice(n); this.show(this.words.slice(0, n).join(' ').replace(/[.,]$/, '') + '—', 1.5); this.words = []; this.wait = 2; this.g.onSound('orrin_stop', this.mouth, .6);
  }
  update(dt: number) {
    if (this.words.length) { this.t += dt; if (this.t < this.long) return; this.words = []; this.wait = GAP[0] + Math.random() * (GAP[1] - GAP[0]); return; } if (!this.mood || (this.wait -= dt) > 0) return;
    if (this.rest) { const r = this.rest; this.rest = null; this.say(`${AGAIN[this.polite++ % AGAIN.length]} ${r[0][0].toUpperCase()}${r.join(' ').slice(1)}`); return; } const all = LINES[this.mood]; this.say(all[this.next++ % all.length]);
  }
}
