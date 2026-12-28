// npm run speed [scene…]: how heavy the game is, at 1920 × 1080 with the frame rate let go. One scene after the other, because
// they share the graphics card. Frame time is the average of real frames. Draws and
// triangles are those in view; every frame draws them twice (depth, then light) and once more for the shadow of the lamp.
// npm run speed start: what takes the time until the title, in a new profile, and then a run through the house that looks for freezes.
import { launch, ROOT } from './browser.ts';
import { writeFileSync, mkdirSync } from 'node:fs';

const SCENES: Record<string, string> = {
  outside: `stage([], 6.75, -5.7, 30, [6.75, 0, 10])`, hall: `stage([], 7, .02, 9, [7, 1.4, 0])`, dining: `stage([], -2, .02, 1, [-10, 1.2, 1])`, kitchen: `stage(['c1', 'k1'], -12, .02, 5, [-18, 1.2, 1])`, trophy: `stage([], 17, .02, 4.5, [21, 1.2, 0])`, conservatory: `stage([], -1, .02, 10, [-10, 1.4, 12])`,
  library: `stage([], 15.5, 4.02, -2.5, [20, 5.3, -7])`, landing: `stage([], 6, 4.02, -1.5, [8, 3, 6])`, cellar: `stage(['r1'], -5, B, -3.1, [-14, B + 1.2, -3])`, theatre: `stage(['g1'], -3, B, -8, [-9, B + 1, -6])`,
  well: `well(); g.player.place(V(2.85, W + .02, 4.6), 0); b.look(2.85, W + 3, 14)`, boss: `well(); b.wait(2.5); g.player.place(V(2.85, W + .02, 5.2), 0); b.wait(4); b.look(2.85, W + 2.2, 14)`,
};
const HEAD = `
const b = bot, g = game, F = g.foes, V = (x, y, z) => new THREE.Vector3(x, y, z), B = -3.58, W = -18, r = g.p.pipeline.renderer, dev = r.backend.device; await F.all(); await g.guns.load('huntsman'); g.p.settings.shake = 1;
const stage = (ids, x, y, z, at, flags = ['boiler_lit']) => { g.begin(); g.over = false; for (const f of ['shutters_down', ...flags]) g.state.set(f); g.boilerAt = g.time; F.reset(); F.waiting = F.waiting.filter((s) => ids.includes(s.id)); g.player.reset(100, 0); g.player.place(V(x, y, z), 0); g.room = g.p.house.roomAt(V(x, y + .8, z)); g.lampOn = true; b.tick(3); if (at) b.look(...at); };
const well = () => { stage([], 2.85, W + .22, 1.4, null, ['boiler_lit', 'voices_done', 'lift_down']); g.state.give('crank_handle', 1); g.lift.restore(); b.wait(.3); };
`;
const TAIL = `
await g.p.house.ensure(g.room); await new Promise((ok) => setTimeout(ok, 500)); await g.p.house.sharpen();
const raf = () => new Promise(requestAnimationFrame); for (let i = 0; i < 40; i++) { await raf(); g.player.health = 100; g.frame(1 / 60); } await dev.queue.onSubmittedWorkDone();
// the script alone, then whole frames: the queue is kept at most two frames long, so the time is that of the slower of both
let cpu = 0, worst = 0, n = 0; const gpu = []; r.info.autoReset = false; let draws = 0, tris = 0; const pre = g.p.pipeline.passes[0], own = pre.updateBefore; pre.updateBefore = function (f) { const i = r.info.render, d = i.drawCalls, t = i.triangles; own.call(this, f); draws = Math.max(draws, i.drawCalls - d); tris = Math.max(tris, i.triangles - t); }; const t0 = performance.now(); let last = Promise.resolve();
while (performance.now() - t0 < 1300) { await raf(); await last; last = dev.queue.onSubmittedWorkDone(); g.player.health = 100; r.info.reset(); const a = performance.now(); g.frame(1 / 60); const c = performance.now() - a; cpu += c; worst = Math.max(worst, c); n++; } await dev.queue.onSubmittedWorkDone(); const all = (performance.now() - t0) / n; r.info.autoReset = true; pre.updateBefore = own;
for (let i = 0; i < 40; i++) { await raf(); g.player.health = 100; g.frame(1 / 60); const a = performance.now(); await dev.queue.onSubmittedWorkDone(); gpu.push(performance.now() - a); } gpu.sort((x, y) => x - y);
return { room: g.room, all, cpu: cpu / n, worst, gpu: gpu[20], draws, tris, mem: r.info.memory.total / 1048576, tex: r.info.memory.texturesSize / 1048576, picture: r.domElement.width + 'x' + r.domElement.height, shot: r.domElement.toDataURL('image/jpeg', .7) };
`;
// a real game in a new profile: she runs through the whole house while every frame is timed. A gap is a freeze the player sees
const WALK = `(async () => { const g = game, V = (x, y, z) => new THREE.Vector3(x, y, z), B = -3.58, raf = () => new Promise(requestAnimationFrame), t0 = performance.now(); for (const f of ['shutters_down', 'boiler_lit']) g.state.set(f); for (const v of g.doors.all.values()) if (!/well|lift/.test(v.def.id)) try { g.doors.set(v.def.id, true, undefined, true); } catch { /* a way without a door */ }
const stops = { hall: V(7, .02, 5), lodge: V(16, .02, 8.4), dining: V(-6, .02, 1), kitchen: V(-15, .02, 4), conservatory: V(-5, .02, 10), trophy: V(18, .02, 3), landing: V(6, 4.02, -1.5), library: V(15.5, 4.02, -4), cellar: V(-9, B, -3.1), boiler: V(-12, B, -7), theatre: V(-5.5, B, -7) }, gaps = [], shots = []; let last = performance.now(), frames = 0;
const frame = async () => { await raf(); const n = performance.now(); if (n - last > 50) gaps.push(g.room + ' ' + Math.round(n - last) + ' ms after ' + ((last - t0) / 1000).toFixed(1) + ' s'); last = n; frames++; g.player.health = 100; g.over = false; };
for (const to of Object.values(stops)) { const way = g.p.nav.path(g.player.feet, to); if (!way || way[way.length - 1].distanceTo(to) > 3) { g.player.place(to, 0); for (let i = 0; i < 60; i++) await frame(); continue; } const at = g.player.feet.clone(); let i = 0, t = performance.now(); while (i < way.length) { await frame(); const n = performance.now(), dt = Math.min(.05, (n - t) / 1000); t = n; let left = 6 * dt; while (left > 0 && i < way.length) { const d = way[i].distanceTo(at); if (d <= left) { at.copy(way[i++]); left -= d; continue; } const dir = way[i].clone().sub(at).normalize(), yaw = Math.atan2(-dir.x, -dir.z) - g.player.yaw; at.addScaledVector(dir, left); left = 0; g.player.yaw += Math.atan2(Math.sin(yaw), Math.cos(yaw)) * Math.min(1, dt * 8); } g.player.place(at, g.player.yaw); } }
for (let i = 0; i < 60; i++) await frame(); let unseen = 0; g.p.scene.traverse((o) => { if (o.isMesh && !o.layers.mask) unseen++; }); return { frames, time: (performance.now() - t0) / 1000, gaps, unseen, worst: Math.max(0, ...gaps.map((x) => +x.split(' ')[1])), shot: g.p.pipeline.renderer.domElement.toDataURL('image/jpeg', .7) }; })()`;
const asked = process.argv.slice(2), names = Object.keys(SCENES).filter((n) => !asked.length || asked.includes(n)), s = await launch(), t0 = Date.now(); let bad = 0;
try {
  if (!asked.length || asked.includes('start')) {
    const { page, log } = await s.open('/?', 1920, 1080); await page.waitForFunction('window.__ready', { polling: 50, timeout: 60000 });
    const marks = await page.evaluate(() => performance.getEntriesByType('mark').map((m) => `${m.name} ${(m.startTime / 1000).toFixed(1)} s`).join(', ') + ', title ' + (performance.now() / 1000).toFixed(1) + ' s'); console.log('start:', marks); await new Promise((r) => setTimeout(r, 4000)); await page.evaluate(() => { const b = (t: string) => ([...document.querySelectorAll('button')].find((x) => x.textContent!.includes(t)) as HTMLElement).click(); b('full motion'); b('New game'); });
    const w = await page.evaluate(WALK) as { frames: number; time: number; gaps: string[]; unseen: number; worst: number; shot: string }; mkdirSync(`${ROOT}/.cache/speed`, { recursive: true }); writeFileSync(`${ROOT}/.cache/speed/walk.jpg`, Buffer.from(w.shot.split(',')[1], 'base64')); if (w.worst > 150 || w.unseen) bad++; console.log(`the way through the house: ${w.frames} frames in ${w.time.toFixed(0)} s, ${w.gaps.length} over 50 ms${w.gaps.length ? ': ' + w.gaps.join(', ') : ''}${w.unseen ? `, ${w.unseen} THINGS NEVER SHOWN` : ''}`); for (const l of log.filter((l) => /error/i.test(l))) console.log(l); await page.close();
  }
  if (names.length) {
    const { page, log } = await s.open('/?dev', 1920, 1080); await page.waitForFunction('window.__ready', { polling: 50, timeout: 60000 }); mkdirSync(`${ROOT}/.cache/speed`, { recursive: true });
    console.log('scene          frame   script (worst)   graphics   draws  triangles   memory (pictures)');
    for (const n of names) { const m = await page.evaluate(`(async () => {${HEAD}${SCENES[n]};${TAIL}})()`) as { room: string; all: number; cpu: number; worst: number; gpu: number; draws: number; tris: number; mem: number; tex: number; shot: string }; writeFileSync(`${ROOT}/.cache/speed/${n}.jpg`, Buffer.from(m.shot.split(',')[1], 'base64'));
      const over = m.draws > 300 || m.tris > 1.5e6 || m.mem > 1500; if (over) bad++; console.log(`${n.padEnd(13)} ${m.all.toFixed(1).padStart(5)} ms ${m.cpu.toFixed(1).padStart(5)} (${m.worst.toFixed(0)}) ${m.gpu.toFixed(1).padStart(9)} ms ${String(m.draws).padStart(8)} ${(m.tris / 1000).toFixed(0).padStart(8)}k ${m.mem.toFixed(0).padStart(8)} MB (${m.tex.toFixed(0)})${m.room === n || n === 'boss' ? '' : ' in ' + m.room}${over ? '  OVER' : ''}`); }
    for (const l of log.filter((l) => /error/i.test(l)).slice(0, 5)) console.log(l.slice(0, 400));
  }
} finally { await s.close(); }
console.log(`${bad} over the budget, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(0);
