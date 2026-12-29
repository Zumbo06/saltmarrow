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
const { build, Platform } = await import('electron-builder'); for (const f of ['release/win-unpacked', 'release/Saltmarrow.exe']) rmSync(at(f), { recursive: true, force: true });
await build({ projectDir: ROOT, targets: Platform.WINDOWS.createTarget(folder ? 'dir' : 'portable'), publish: 'never', config: {
  appId: 'saltmarrow', productName: 'Saltmarrow', directories: { output: 'release' }, files: ['app/main.js', 'app/icon.png', 'package.json', '!node_modules/**/*'], extraResources: [{ from: 'dist', to: 'game' }], electronLanguages: ['en-US'], npmRebuild: false,
  win: { icon: 'app/icon.png' }, portable: { artifactName: 'Saltmarrow.exe' },
} });
for (const f of ['release/win-unpacked/Saltmarrow.exe', 'release/Saltmarrow.exe']) if (existsSync(at(f))) console.log(`${f}  ${(statSync(at(f)).size / 1e6).toFixed(0)} MB`); console.log(`${((performance.now() - t0) / 1000).toFixed(0)} s`);
