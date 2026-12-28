// node tools/sounds.ts: puts the sound files of sound/ into three packs in public/sounds/, so the game fetches three files and
// not seven hundred. The first pack is what the first rooms need, the second the rest of the house, the third voices and music.
// The files of the big set come with their own list (sounds.json); any other file is known by its name, and name_2, name_3…
// are more versions of the same sound. WAV files are packed as Ogg Vorbis, which needs ffmpeg.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import type { SoundIndex } from '../src/engine/audio.ts';

const ROOT = resolve(import.meta.dirname, '..'), FROM = join(ROOT, 'sound'), TO = join(ROOT, 'public/sounds'), WORK = join(ROOT, '.cache/sounds'), FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
interface Listed { files: string[]; loop: boolean; volume: number; duration: number; maxDistance?: number | null }
const files: string[] = []; const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } }; walk(FROM);
const EARLY = /^(weapons|impacts|ines|camera|items|doors|healing)\/|^ambience\/(causeway|house_|storm|lodge|clock|creak|distant)|^thunder/, LATE = /^(orrin|household|voice|horn|ines_end|music_boss)/;
const packs: Buffer[][] = [[], [], []], size = [0, 0, 0], index: SoundIndex = { packs: ['house.bin', 'rest.bin', 'voices.bin'], sounds: {}, echoes: {} };
const put = (p: number, b: Buffer): [number, number] => { packs[p].push(b); size[p] += b.length; return [size[p] - b.length, b.length]; }, which = (n: string) => n === 'music_lodge' || EARLY.test(n) && !LATE.test(n) ? 0 : LATE.test(n) ? 2 : 1;
const run = (cmd: string, args: string[]) => { const r = spawnSync(cmd, args, { maxBuffer: 1 << 28 }); if (r.error) throw new Error(`${cmd} did not start. Install ffmpeg, or name it in FFMPEG.`); if (r.status) throw new Error(r.stderr.toString()); return r.stdout.toString(); };

const lists = files.filter((f) => basename(f) === 'sounds.json'), owned = new Set<string>();
for (const l of lists) {
  const j = JSON.parse(readFileSync(l, 'utf8')) as { sounds: Record<string, Listed>; echoes: Record<string, { file: string; wet: number }> }, at = dirname(l), take = (f: string) => { const p = join(at, f); owned.add(p); return readFileSync(p); };
  for (const [n, s] of Object.entries(j.sounds)) { const p = which(n); index.sounds[n] = { p, t: s.files.map((f) => put(p, take(f))), v: s.volume, d: s.maxDistance ?? 0, s: s.duration, ...(s.loop ? { l: 1 as const } : {}) }; }
  for (const [n, e] of Object.entries(j.echoes)) index.echoes[n] = { p: 0, t: put(0, take(e.file)), wet: e.wet };
}
const loose = files.filter((f) => /\.(wav|mp3|ogg|flac)$/i.test(f) && !owned.has(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), names = new Set(loose.map((f) => basename(f, extname(f)).toLowerCase())); mkdirSync(WORK, { recursive: true });
for (const f of loose) {
  const own = basename(f, extname(f)).toLowerCase(), m = /^(.+)_(\d+)$/.exec(own), n = m && names.has(m[1]) ? m[1] : own; let src = f;
  if (!/\.ogg$/i.test(f)) { src = join(WORK, own + '.ogg'); if (!existsSync(src) || statSync(src).mtimeMs < statSync(f).mtimeMs) run(FFMPEG, ['-v', 'error', '-y', '-i', f, '-ac', '1', '-ar', '48000', '-c:a', 'libvorbis', '-q:a', '4', src]); }
  const p = which(n), t = put(p, readFileSync(src)); if (index.sounds[n]) index.sounds[n].t.push(t); else index.sounds[n] = { p, t: [t], v: 1, d: 0, s: +run(FFMPEG.replace(/ffmpeg(?=[^/\\]*$)/, 'ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src]).trim(), ...(n.startsWith('music') ? { l: 1 as const } : {}) };
}
mkdirSync(TO, { recursive: true }); packs.forEach((b, i) => writeFileSync(join(TO, index.packs[i]), Buffer.concat(b))); writeFileSync(join(TO, 'index.json'), JSON.stringify(index));
console.log(`${Object.keys(index.sounds).length} sounds, ${Object.keys(index.echoes).length} echoes, ${size.map((s) => (s / 1e6).toFixed(1)).join(' + ')} MB`);
