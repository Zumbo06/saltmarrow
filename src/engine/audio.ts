// Everything that can be heard goes through one small microphone on Ines's chest: a narrow range, an automatic gain that lifts
// quiet rooms and ducks after loud ones, and a capsule that clips on gunshots. This file knows nothing about the game: it
// fetches the packs, decodes what is needed, plays, and asks `hear` how a point in the house reaches the microphone.
import type { Vector3 } from 'three/webgpu';
import { bytes } from './textures.ts';

/** pack, where each version lies in it, volume, metres until it is silent, seconds, endless */
interface Entry { p: number; t: [number, number][]; v: number; d: number; s: number; l?: 1 }
export interface SoundIndex { packs: string[]; sounds: Record<string, Entry>; echoes: Record<string, { p: number; t: [number, number]; wet: number }> }
export interface Place { gain: number; pan: number; /** Hz that still come through */ cut: number }
/** world: muted for a moment by a gunshot. loud: is not. self: on the camera itself, without the echo of the room. */
export type Bus = 'world' | 'loud' | 'self' | 'music';
export interface Play { at?: Vector3 | null; v?: number; r?: number; wait?: number; /** seconds into the file */ from?: number; /** seconds to play */ long?: number; /** this many seconds from anywhere in the file */ slice?: number; far?: number; bus?: Bus; /** a new sound of the same group ends the last one */ group?: string }
interface Voice { name: string; src: AudioBufferSourceNode | null; gain: GainNode; filter: BiquadFilterNode | null; pan: StereoPannerNode | null; at: Vector3 | null; far: number; v: number; key: string; group: string; seen: number; born: number; /** when it was told to fade */ until: number; dead: boolean }

export const RAIN = 'rain'; const RATE = 32000, KEEP = 100e6, MOST = 44, QUIET = .0012;
export class Audio {
  index: SoundIndex | null = null; ctx: AudioContext | null = null; hear: (at: Vector3, far: number, out: Place) => void = (_a, _f, o) => { o.gain = 1; o.pan = 0; o.cut = 16000; };
  private packs: (Uint8Array<ArrayBuffer> | undefined)[] = []; private ready = new Map<string, { b?: AudioBuffer; p?: Promise<AudioBuffer>; used: number }>(); private held = 0; private decoder = new OfflineAudioContext(1, 1, RATE); private last = new Map<string, number>();
  private voices: Voice[] = []; private bus!: Record<Bus, GainNode>; private duck!: GainNode; private send!: GainNode; private veil!: BiquadFilterNode; private master!: GainNode; out!: GainNode; private echo: { name: string; node: ConvolverNode; gain: GainNode } | null = null; private frames = 0; private place: Place = { gain: 1, pan: 0, cut: 16000 }; private loudness = .8;

  // ---- files
  /** The list and the first pack. Without the files the game is silent and nothing else changes. */
  async load() { try { this.index = JSON.parse(new TextDecoder().decode(await bytes('/sounds/index.json'))) as SoundIndex; await this.pack(0); this.index.sounds[RAIN] = { p: 0, t: [[0, 0]], v: .3, d: 0, s: 6, l: 1 }; this.ready.set(RAIN + '#0', { b: this.rain(), used: Infinity }); } catch { this.index = null; console.info('No sounds: run node tools/sounds.ts'); } }
  private async pack(i: number) { this.packs[i] = await bytes('/sounds/' + this.index!.packs[i]); }
  /** The other packs, and the sounds that must not come late, decoded ahead. */
  async rest(soon: RegExp) { const x = this.index; if (!x) return; for (const [n, e] of Object.entries(x.sounds)) if (e.p === 0 && soon.test(n)) for (let i = 0; i < e.t.length; i++) await this.get(n, i); for (let i = 1; i < x.packs.length; i++) await this.pack(i); }
  /** Rain, which no file holds on its own: a hiss that swells a little, and single drops nearby. Six seconds that join up. */
  private rain() {
    const n = RATE * 6, over = RATE, b = new AudioBuffer({ length: n, sampleRate: RATE, numberOfChannels: 1 }), raw = new Float32Array(n + over), out = b.getChannelData(0); let low = 0, soft = 0, mid = 0;
    for (let i = 0; i < raw.length; i++) { const w = Math.random() * 2 - 1; low += (w - low) * .12; soft += (w - soft) * .5; mid += (w - mid) * .02; raw[i] = ((soft - low) * .5 + (low - mid) * .34) * (1 + .18 * Math.sin(i / n * Math.PI * 4)); }
    for (let d = 0; d < 1500; d++) { const at = Math.floor(Math.random() * (raw.length - 900)), f = (900 + Math.random() ** 2 * 5200) / RATE * 6.283, v = .05 + .34 * Math.random() ** 4, k = 1 / (40 + Math.random() * 130); for (let i = 0; i < 700; i++) raw[at + i] += Math.sin(i * f * (1 + i * .0004)) * v * Math.exp(-i * k); }
    for (let i = 0; i < n; i++) { const t = i / over; out[i] = (i < over ? raw[i] * Math.sqrt(t) + raw[n + i] * Math.sqrt(1 - t) : raw[i]) * .5; } return b;
  }
  seconds(name: string) { return this.index?.sounds[name]?.s ?? 0; }
  private get(name: string, take: number): AudioBuffer | Promise<AudioBuffer> | null {
    const key = name + '#' + take, was = this.ready.get(key); if (was) { was.used = this.frames; return was.b ?? was.p!; } const e = this.index!.sounds[name], raw = this.packs[e.p]; if (!raw) return null; const [at, n] = e.t[take], c: { b?: AudioBuffer; p?: Promise<AudioBuffer>; used: number } = { used: this.frames };
    c.p = this.decoder.decodeAudioData(raw.slice(at, at + n).buffer).then((b) => { c.b = b; this.held += b.length * b.numberOfChannels * 4; if (this.held > KEEP) this.forget(); return b; }); this.ready.set(key, c); return c.p;
  }
  /** Lets go of the buffers that have not been heard for longest. */
  private forget() { const busy = new Set(this.voices.map((v) => v.src?.buffer)); for (const [k, c] of [...this.ready].filter(([, c]) => c.b && !busy.has(c.b)).sort((a, b) => a[1].used - b[1].used)) { if (this.held < KEEP * .75) return; this.held -= c.b!.length * c.b!.numberOfChannels * 4; this.ready.delete(k); } }

  // ---- the microphone
  /** Browsers only let sound begin with a click. */
  start(volume: number) {
    if (this.ctx) { this.volume(volume); void this.ctx.resume(); return; } this.loudness = volume; if (!this.index) return; const c = this.ctx = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' }), gain = (v = 1) => { const g = c.createGain(); g.gain.value = v; return g; }, filter = (type: BiquadFilterType, f: number, q = .7, db = 0) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.gain.value = db; return n; };
    this.bus = { world: gain(), loud: gain(), self: gain(), music: gain() }; this.duck = gain(); this.send = gain(); const capsule = gain(.5), clip = c.createWaveShaper(), agc = c.createDynamicsCompressor(); this.veil = filter('lowpass', 15000, .5); this.master = gain(volume * volume); this.out = gain(.85);
    const tape = c.createWaveShaper(), trim = gain(.5); /* the tape is full before the ears are */ tape.curve = clip.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = (i / 1024 - 1) * 2, a = Math.abs(x); return Math.sign(x) * (a < .7 ? a : .7 + .3 * Math.tanh((a - .7) / .3)); }); clip.oversample = '2x'; agc.threshold.value = -24; agc.knee.value = 18; agc.ratio.value = 2.6; agc.attack.value = .05; agc.release.value = .7;
    this.bus.world.connect(this.duck); this.bus.music.connect(this.duck); this.duck.connect(capsule); this.bus.world.connect(this.send); this.bus.loud.connect(capsule); this.bus.loud.connect(this.send); this.bus.self.connect(capsule); this.wet = capsule;
    let n: AudioNode = capsule; for (const f of [clip, filter('highpass', 95), filter('peaking', 2100, .8, 3.5), filter('lowpass', 7200, .6), agc, trim, tape, this.veil, this.master, this.out]) { n.connect(f); n = f; } n.connect(c.destination);
  }
  private wet: AudioNode | null = null;
  volume(v: number) { this.loudness = v; if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.cancelScheduledValues(t); this.master.gain.setTargetAtTime(v * v, t, .05); }
  /** The game stands still: so does everything that sounds. */
  pause() { void this.ctx?.suspend(); }
  /** Fades out what is left when the recording is over. */
  leave(seconds: number) { if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(0, t + seconds * .5, seconds * .2); }
  /** Forgets every sound at once, for a new start. */
  clear() { for (const v of this.voices) this.end(v, .05); if (this.ctx) this.volume(this.loudness); }
  /** The room answers with its own echo. */
  room(name: string | null) {
    const c = this.ctx; if (!c || (this.echo?.name ?? null) === name) return; const t = c.currentTime, old = this.echo; if (old) { old.gain.gain.setTargetAtTime(0, t, .12); setTimeout(() => { this.send.disconnect(old.node); old.node.disconnect(); }, 900); this.echo = null; } if (!name) return; const e = this.index!.echoes[name], raw = this.packs[e.p]!, node = c.createConvolver(), gain = c.createGain(); this.echo = { name, node, gain }; node.normalize = false; gain.gain.value = 0;
    // the echoes were measured at 48000 values a second. At a lower rate there are fewer of them to add up
    void this.decoder.decodeAudioData(raw.slice(e.t[0], e.t[0] + e.t[1]).buffer).then((b) => { node.buffer = b; this.send.connect(node).connect(gain).connect(this.wet!); gain.gain.setTargetAtTime(e.wet * 48000 / RATE, c.currentTime, .12); });
  }
  /** GDD: a gunshot mutes everything for 0.4 seconds. */
  deafen(seconds: number, depth = .1) { if (!this.ctx) return; const g = this.duck.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(depth, t, .012); g.setTargetAtTime(1, t + seconds, .22); }
  /** How much of the high notes comes through at all, in Hz. */
  dull(hz: number) { if (this.ctx) this.veil.frequency.setTargetAtTime(hz, this.ctx.currentTime, .25); }

  // ---- playing
  play(name: string, o: Play = {}): Voice | null {
    const e = this.index?.sounds[name], c = this.ctx; if (!e || !c || c.state === 'closed') return null; const far = o.far ?? e.d, vol = e.v * (o.v ?? 1); if (o.at && far) { this.hear(o.at, far, this.place); if (this.place.gain * vol < QUIET) return null; } if (this.voices.length >= MOST && !o.group && vol < .3) return null; if (o.group) for (const v of this.voices) if (v.group === o.group) this.end(v, .03);
    let take = Math.floor(Math.random() * e.t.length); if (e.t.length > 1 && take === this.last.get(name)) take = (take + 1) % e.t.length; this.last.set(name, take); return this.begin(name, e, take, vol, far, o, '');
  }
  /** Keeps a sound going for as long as it is asked for in every frame; it fades out when nobody asks any more. A file that is
   *  not endless is played once and stays silent until it is let go. */
  hold(key: string, name: string, o: Play = {}) {
    const e = this.index?.sounds[name]; if (!e || !this.ctx) return; if (this.done.has(key + name)) { this.done.set(key + name, this.frames); return; } const vol = e.v * (o.v ?? 1); let v = this.voices.find((x) => x.key === key && !x.dead); if (v && v.name !== name) { this.end(v, .25); v = undefined; }
    if (!v) { if (o.at && (o.far ?? e.d)) { this.hear(o.at, o.far ?? e.d, this.place); if (this.place.gain * vol < QUIET) return; } v = this.begin(name, e, Math.floor(Math.random() * e.t.length), vol, o.far ?? e.d, e.l && !o.from ? { ...o, from: Math.random() * e.s } : o, key) ?? undefined; if (!v) return; }
    v.seen = this.frames; const t = this.ctx.currentTime; if (o.at) { v.at ??= o.at.clone(); v.at.copy(o.at); } if (Math.abs(v.v - vol) > vol * .02) { v.v = vol; if (!v.at) v.gain.gain.setTargetAtTime(vol, t, .12); } if (o.r && v.src && Math.abs(v.src.playbackRate.value - o.r) > .01) v.src.playbackRate.setTargetAtTime(o.r, t, .08);
  }
  private begin(name: string, e: Entry, take: number, vol: number, far: number, o: Play, key: string): Voice | null {
    const c = this.ctx!, b = this.get(name, take); if (!b) return null; const gain = c.createGain(), v: Voice = { name, src: null, gain, filter: null, pan: null, at: o.at && far ? o.at.clone() : null, far, v: vol, key, group: o.group ?? '', seen: this.frames, born: c.currentTime, until: 1e9, dead: false }; let n: AudioNode = gain;
    if (v.at) { v.filter = c.createBiquadFilter(); v.filter.type = 'lowpass'; v.filter.Q.value = .5; v.filter.frequency.value = this.place.cut; v.pan = c.createStereoPanner(); v.pan.pan.value = this.place.pan; n = n.connect(v.filter).connect(v.pan); } const aim = v.at ? vol * this.place.gain : vol; gain.gain.value = key ? 0 : aim; if (key) gain.gain.setTargetAtTime(aim, c.currentTime, e.l ? .18 : .02); n.connect(this.bus[o.bus ?? 'world']); this.voices.push(v);
    const go = (buf: AudioBuffer) => {
      if (v.dead) return; const late = Math.max(0, c.currentTime - v.born - (o.wait ?? 0)), s = c.createBufferSource(); s.buffer = buf; s.loop = !!e.l && !!key; s.playbackRate.value = o.r ?? 1; s.connect(gain); s.onended = () => this.drop(v); v.src = s; const from = o.slice ? Math.random() * Math.max(0, buf.duration - o.slice) : (o.from ?? 0) + (e.l ? 0 : late), long = o.slice ?? o.long;
      if (from >= buf.duration && !s.loop) { this.drop(v); return; } const t = Math.max(c.currentTime, v.born + (o.wait ?? 0)); s.start(t, from % buf.duration); if (long) { v.until = t + long - .06; gain.gain.setTargetAtTime(0, t + Math.max(0, long - .06), .03); s.stop(t + long + .15); }
    };
    if (b instanceof AudioBuffer) go(b); else void b.then(go, () => this.drop(v)); return v;
  }
  /** Lets something that was built elsewhere into the microphone. */
  join(n: AudioNode) { n.connect(this.bus.self); }
  /** Ends every sound of a group. */
  stop(group: string, fade = .03) { for (const v of this.voices) if (v.group === group) this.end(v, fade); }
  private end(v: Voice, fade: number) { if (v.dead) return; v.dead = true; const t = this.ctx!.currentTime; v.gain.gain.cancelScheduledValues(t); v.gain.gain.setTargetAtTime(0, t, fade / 3); if (v.src) try { v.src.stop(t + fade * 1.6); } catch { this.drop(v); } else this.drop(v); }
  private drop(v: Voice) { v.dead = true; const i = this.voices.indexOf(v); if (i < 0) return; if (v.key && !v.src?.loop && v.seen >= this.frames - 2) { this.done.set(v.key + v.name, this.frames); } this.voices.splice(i, 1); v.gain.disconnect(); v.pan?.disconnect(); }
  /** played once and still asked for */ private done = new Map<string, number>();
  /** Once per frame, after all `hold`s: moves what moves and ends what nobody asks for. */
  frame() {
    this.frames++; const c = this.ctx; if (!c) return; const t = c.currentTime, odd = this.frames & 1; for (const [k, f] of this.done) if (f < this.frames - 3) this.done.delete(k);
    for (let i = this.voices.length; i-- > 0;) { const v = this.voices[i]; if (v.dead) continue; if (v.key && v.seen < this.frames - 3) { this.end(v, .5); continue; } if (!v.at || (i & 1) !== odd || t > v.until) continue; this.hear(v.at, v.far, this.place); v.gain.gain.setTargetAtTime(v.v * this.place.gain, t, .05); v.pan!.pan.setTargetAtTime(this.place.pan, t, .04); v.filter!.frequency.setTargetAtTime(this.place.cut, t, .06); }
  }
  /** What is sounding now, for the tests. */ get sounding() { return this.voices.filter((v) => !v.dead).map((v) => v.name); }
}
