// npm run assets: builds everything in public/ from the sources, and skips what is already up to date. `--force` rebuilds.
// One step at a time on purpose: every step already uses most of the processor or the graphics card.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..'), at = (f: string) => resolve(ROOT, f), HOUSE = 'public/house/', newest = (fs: string[]) => Math.max(...fs.map((f) => existsSync(at(f)) ? statSync(at(f)).mtimeMs : Infinity)), oldest = (fs: string[]) => Math.min(...fs.map((f) => existsSync(at(f)) ? statSync(at(f)).mtimeMs : 0));
const glbs = existsSync(at('Assets')) ? readdirSync(at('Assets')).filter((f) => f.endsWith('.glb')).map((f) => 'Assets/' + f) : [], codec = ['tools/bc.ts', 'tools/ktx.ts'];
const STEPS: { name: string; run: string; from: string[]; to: string[] }[] = [
  ...(glbs.length ? [{ name: 'models', run: 'tools/models.ts', from: ['tools/models.ts', 'tools/mesh.ts', 'src/data/models.ts', ...codec, ...glbs], to: ['public/models/built.txt'] }] : []),
  ...(glbs.length ? [{ name: 'papers', run: 'tools/papers.ts', from: ['tools/papers.ts', 'src/data/house.ts', 'public/models/papers.glb' /* written last, so it is newer than its pictures until they are printed */], to: ['public/models/papers_color.jpg'] }] : []),
  { name: 'textures', run: 'tools/textures.ts', from: ['tools/textures.ts', 'src/data/materials.ts', 'src/data/models.ts', ...glbs.filter((f) => f.endsWith('/manor.glb')), ...codec], to: [HOUSE + 'surface_color.ktx2', HOUSE + 'surface_normal.ktx2', HOUSE + 'surface_color_top.ktx2', HOUSE + 'surface_normal_top.ktx2', '.cache/bake/albedo.json'] },
  { name: 'atlas', run: 'tools/atlas.ts', from: ['tools/atlas.ts', 'src/data/atlas.ts', 'src/data/house.ts', ...codec], to: [HOUSE + 'atlas.ktx2'] },
  { name: 'house', run: 'tools/build-house.ts', from: ['build-house', 'kit', 'shell', 'furniture', 'rooms', 'props', 'sets', 'stock', 'mesh'].map((f) => `tools/${f}.ts`).concat('tools/bake.py', 'src/data/house.ts', 'src/data/materials.ts', 'src/data/atlas.ts', 'src/data/models.ts', '.cache/bake/albedo.json', ...(glbs.length ? ['public/models/built.txt'] : [])), to: [HOUSE + 'house.json', HOUSE + 'props.bin', HOUSE + 'reflections.ktx2'] },
  ...(existsSync(at('sound')) ? [{ name: 'sounds', run: 'tools/sounds.ts', from: ['tools/sounds.ts', ...readdirSync(at('sound'), { recursive: true, encoding: 'utf8' }).map((f) => 'sound/' + f)], to: ['public/sounds/index.json'] }] : []),
  { name: 'navigation', run: 'tools/nav.ts', from: ['tools/nav.ts', HOUSE + 'house.json'], to: [HOUSE + 'nav_small.bin', HOUSE + 'nav_large.bin'] },
];
const force = process.argv.includes('--force'); if (!glbs.length) console.log('models: no .glb files in Assets/, skipped');
for (const s of STEPS) { if (!force && newest(s.from) <= oldest(s.to)) { console.log(`${s.name}: up to date`); continue; } console.log(`${s.name}: building`); const r = spawnSync(process.execPath, [at(s.run)], { cwd: ROOT, stdio: 'inherit' }); if (r.status !== 0) { console.error(`${s.name} failed`); process.exit(r.status ?? 1); } }
