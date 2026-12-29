// Starts the finished Windows app the way a player does, twice: title, new game, a few steps, a save, Quit; and then the
// saved game has to be there. "node tools/app-test.ts [path of the exe]". Its profile is kept apart from the player's own.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = resolve(import.meta.dirname, '..'), exe = resolve(ROOT, process.argv[2] ?? 'release/win-unpacked/Saltmarrow.exe'), profile = resolve(ROOT, `.cache/app-${process.pid}`), shots = resolve(ROOT, '.cache/shots'), PORT = 9400 + process.pid % 500; let bad = 0;
const want = (what: string, ok: boolean, more: unknown = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${more === '' ? '' : `(${more})`}`); }, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
if (!existsSync(exe)) throw new Error(`${exe} is not there: run "npm run app" first`); mkdirSync(shots, { recursive: true });
async function start() {
  const t0 = performance.now(), child = spawn(exe, ['--windowed', '--mute-audio', `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`], { env: { ...process.env, TMP: resolve(ROOT, '.cache/tmp'), TEMP: resolve(ROOT, '.cache/tmp') }, stdio: 'ignore' }), gone = new Promise<number | null>((r) => child.once('exit', r)); let browser = null; for (let i = 0; i < 240 && !browser; i++) { browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null }).catch(() => null); if (!browser) await wait(250); } if (!browser) throw new Error('the app did not start');
  let page = null; for (let i = 0; i < 80 && !page; i++) { page = (await browser.pages()).find((p) => p.url().startsWith('app://')) ?? null; if (!page) await wait(100); } if (!page) throw new Error('no window'); const log: string[] = []; page.on('console', (m) => { if (m.type() === 'error') log.push(m.text()); }); page.on('pageerror', (e) => log.push(String((e as Error).stack ?? e)));
  await page.waitForFunction('window.__ready || window.__failed', { timeout: 60000, polling: 200 }); return { child, gone, browser, page, log, seconds: (performance.now() - t0) / 1000 };
}
const press = (p: Awaited<ReturnType<typeof start>>['page'], text: string) => p.evaluate((t) => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === t); b?.click(); return !!b; }, text), title = async (p: Awaited<ReturnType<typeof start>>['page']): Promise<string> => String(await p.evaluate(() => [...document.querySelectorAll('h1, button')].map((e) => e.textContent).join(' | ')));
try {
  let a = await start(); want('it starts', !await a.page.evaluate('!!window.__failed'), `${a.seconds.toFixed(1)} s to the title`); await press(a.page, 'Use full motion'); await wait(300); const t = await title(a.page); want('the title has a way out', t.includes('Quit'), t); want('no spool yet', !t.includes('Continue')); await a.page.screenshot({ path: `${shots}/app_title.png` });
  want('a new game begins', !!await press(a.page, 'New game')); await wait(1500); await a.page.bringToFront(); await a.page.keyboard.down('KeyW'); await wait(2500); await a.page.keyboard.up('KeyW'); await a.page.screenshot({ path: `${shots}/app_play.png` }); want('the mouse belongs to the game', !!await a.page.evaluate(() => !!document.pointerLockElement)); want('and the menu is out of the way', !!await a.page.evaluate(() => document.querySelector('main')!.hidden));
  // Esc ends the pointer lock only for a real key, so the pause menu is called the way the window does it
  await a.page.evaluate(() => document.exitPointerLock()); await wait(700); const p = await title(a.page); want('the pause menu has a way out as well', /Paused.*Quit/.test(p), p.slice(0, 80));
  await a.page.evaluate(() => new Promise<void>((ok, no) => { const r = indexedDB.open('saltmarrow', 1); r.onupgradeneeded = () => r.result.createObjectStore('spools'); r.onerror = () => no(r.error); r.onsuccess = () => { localStorage.setItem('app-test', 'kept'); r.result.close(); ok(); }; }));
  await press(a.page, 'Quit'); await wait(300); void a.page.evaluate(() => { [...document.querySelectorAll('button')].find((x) => x.textContent === 'Quit')?.click(); }).catch(() => {}); const code = await Promise.race([a.gone, wait(8000).then(() => 'still running')]); want('Quit closes it', code === 0, code); if (code !== 0) a.child.kill(); want('nothing went wrong', !a.log.length, a.log.slice(0, 2).join(' ').slice(0, 300) || '');
  await wait(500); a = await start(); want('it starts a second time', true, `${a.seconds.toFixed(1)} s`); want('and has kept what was stored', await a.page.evaluate(() => localStorage.getItem('app-test')) === 'kept'); await a.browser.close().catch(() => {}); if (await Promise.race([a.gone, wait(5000).then(() => 'late')]) === 'late') a.child.kill();
} catch (e) { want('the test ran', false, (e as Error).message); }
await wait(400); try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* still locked, harmless */ } console.log(`${bad} problems`); process.exit(bad ? 1 : 0);
