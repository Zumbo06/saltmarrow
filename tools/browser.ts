// Starts the dev server and a headless Chrome with WebGPU. Used by the screenshot tool and the play test.
import { createServer, type ViteDevServer } from 'vite';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { existsSync, mkdirSync, rmdirSync } from 'node:fs';
import { resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..');
const CHROME = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => p && existsSync(p));

export interface Session { server: ViteDevServer; browser: Browser; base: string; open(path: string, w?: number, h?: number): Promise<{ page: Page; log: string[] }>; close(): Promise<void> }

export async function launch(): Promise<Session> {
  if (!CHROME) throw new Error('No Chrome or Edge found. Set CHROME_PATH.');
  // a profile per process, so several runs can work side by side
  const profile = resolve(ROOT, `.cache/chrome-${process.pid}`);
  mkdirSync(profile, { recursive: true });
  // the tools have their own dependency cache, so they never disturb a dev server that is running. The first run fills it
  // alone; runs started at the same moment wait for that instead of writing over each other
  const deps = resolve(ROOT, '.cache/vite/deps/_metadata.json'), lock = resolve(ROOT, '.cache/vite.lock'); let first = false;
  if (!existsSync(deps)) { mkdirSync(resolve(ROOT, '.cache'), { recursive: true }); try { mkdirSync(lock); first = true; } catch { for (let i = 0; i < 80 && !existsSync(deps); i++) await new Promise((r) => setTimeout(r, 250)); } }
  const server = await createServer({ root: ROOT, logLevel: 'error', cacheDir: resolve(ROOT, '.cache/vite'), server: { port: 5200 + (process.pid % 700), hmr: false, watch: null } });
  await server.listen();
  if (first) { for (let i = 0; i < 80 && !existsSync(deps); i++) await new Promise((r) => setTimeout(r, 250)); rmdirSync(lock); }
  const port = (server.httpServer!.address() as { port: number }).port;
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: true, userDataDir: profile, protocolTimeout: 280000,
    args: ['--enable-gpu', '--enable-unsafe-webgpu', '--no-first-run', '--disable-background-networking', '--force-high-performance-gpu',
      '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
  });
  const base = `http://localhost:${port}`;
  return {
    server, browser, base,
    async open(path, w = 1280, h = 720) {
      const page = await browser.newPage();
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      const log: string[] = [];
      page.on('console', (m) => { const t = m.text(); if (!/\[vite\]|Download the/.test(t)) log.push(`${m.type()}: ${t}`); });
      page.on('pageerror', (e) => log.push(`PAGEERROR: ${(e as Error).stack ?? e}`));
      page.on('requestfailed', (r) => log.push(`REQFAIL: ${r.url()} ${r.failure()?.errorText}`));
      await page.goto(`${base}/${path.replace(/^\//, '')}`, { waitUntil: 'load', timeout: 120000 });
      return { page, log };
    },
    async close() { await browser.close().catch(() => {}); await server.close(); const { rmSync } = await import('node:fs'); try { rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); } catch { /* still locked, harmless */ } },
  };
}
