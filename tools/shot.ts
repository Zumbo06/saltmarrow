// node tools/shot.ts <path> <out-name> ["js to await in the page"] [WxH] ... repeated groups are separated by "--"
import { launch, ROOT } from './browser.ts';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const groups: string[][] = [[]];
for (const a of process.argv.slice(2)) { if (a === '--') groups.push([]); else groups.at(-1)!.push(a); }
mkdirSync(resolve(ROOT, '.cache/shots'), { recursive: true });
const s = await launch();
const pages = new Map<string, Awaited<ReturnType<typeof s.open>>>();
try {
  for (const [path, out, js, size] of groups) {
    const [w, h] = (size ?? '1280x720').split('x').map(Number);
    const key = `${path}|${w}x${h}`;
    let p = pages.get(key);
    if (!p) { p = await s.open(path, w, h); pages.set(key, p); await p.page.waitForFunction('window.__ready === true || window.__failed', { timeout: 100000 }).catch(() => p!.log.push('TIMEOUT waiting for __ready')); }
    if (js) { const r = await p.page.evaluate(`(async()=>{${js}})()`).catch((e) => `EVAL ERROR ${e}`); if (r !== undefined) console.log(out, '=>', typeof r === 'string' ? r : JSON.stringify(r)); }
    if (out && out !== '-') { await p.page.screenshot({ path: resolve(ROOT, `.cache/shots/${out}.png`) as `${string}.png` }); console.log('shot', out); }
    const seen = new Set<string>();
    for (const l of p.log.splice(0)) { const k = l.slice(0, 160); if (seen.has(k)) continue; seen.add(k); if (seen.size <= 14) console.log('  ', l.slice(0, 900)); }
  }
} finally { await s.close(); }
