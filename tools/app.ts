// Makes the Windows app in release/: a folder that can be started at once, and one file that holds everything.
// Everything it downloads or writes on the way stays in .cache/. "--folder" leaves the single file out.
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '..'), at = (p: string) => resolve(ROOT, p), folder = process.argv.includes('--folder'), t0 = performance.now();
for (const d of ['.cache/tmp', '.cache/electron', '.cache/electron-builder']) mkdirSync(at(d), { recursive: true });
writeFileSync(at('.cache/electron-builder/package.json'), '{ "type": "commonjs" }\n'); // its helpers are old scripts, and would take our own package.json for theirs
Object.assign(process.env, { TMP: at('.cache/tmp'), TEMP: at('.cache/tmp'), electron_config_cache: at('.cache/electron'), ELECTRON_CACHE: at('.cache/electron'), ELECTRON_BUILDER_CACHE: at('.cache/electron-builder'), CSC_IDENTITY_AUTO_DISCOVERY: 'false' });
if (!existsSync(at('public/house/house.json'))) execFileSync(process.execPath, [at('tools/assets.ts')], { stdio: 'inherit' });
execFileSync(process.execPath, [at('node_modules/typescript/bin/tsc'), '--noEmit'], { cwd: ROOT, stdio: 'inherit' }); await (await import('vite')).build({ root: ROOT, logLevel: 'warn' });
await sharp(at('app/icon.svg'), { density: 144 }).resize(512, 512).png().toFile(at('app/icon.png'));
// the single file unpacks itself at every start, which takes a while: a picture says so. Windows only takes a plain bitmap here
{ const [w, h] = [800, 450], words = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" font-family="Palatino Linotype, Book Antiqua, serif" fill="#ece4d2"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-opacity="0"/><stop offset="1" stop-opacity=".82"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><text x="40" y="380" font-size="54">Saltmarrow</text><text x="42" y="414" font-size="19" fill="#c9c2b2">Unpacking the house. This takes about half a minute.</text></svg>`;
  const raw = await sharp(at('media/causeway.jpg')).resize(w, h).composite([{ input: Buffer.from(words) }]).removeAlpha().raw().toBuffer(), row = Math.ceil(w * 3 / 4) * 4, bmp = Buffer.alloc(54 + row * h); bmp.write('BM'); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14); bmp.writeInt32LE(w, 18); bmp.writeInt32LE(h, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28); bmp.writeUInt32LE(row * h, 34);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const from = (y * w + x) * 3, to = 54 + (h - 1 - y) * row + x * 3; bmp[to] = raw[from + 2]; bmp[to + 1] = raw[from + 1]; bmp[to + 2] = raw[from]; } writeFileSync(at('.cache/splash.bmp'), bmp); }
const { build, Platform } = await import('electron-builder'); for (const f of ['release/win-unpacked', 'release/Saltmarrow.exe']) rmSync(at(f), { recursive: true, force: true });
await build({ projectDir: ROOT, targets: Platform.WINDOWS.createTarget(folder ? 'dir' : 'portable'), publish: 'never', config: {
  appId: 'saltmarrow', productName: 'Saltmarrow', directories: { output: 'release' }, files: ['app/main.js', 'app/icon.png', 'package.json', '!node_modules/**/*'], extraResources: [{ from: 'dist', to: 'game' }], electronLanguages: ['en-US'], npmRebuild: false,
  win: { icon: 'app/icon.png' }, portable: { artifactName: 'Saltmarrow.exe', splashImage: at('.cache/splash.bmp') },
} });
for (const f of ['release/win-unpacked/Saltmarrow.exe', 'release/Saltmarrow.exe']) if (existsSync(at(f))) console.log(`${f}  ${(statSync(at(f)).size / 1e6).toFixed(0)} MB`); console.log(`${((performance.now() - t0) / 1000).toFixed(0)} s`);
