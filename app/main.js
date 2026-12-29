// The Windows app: one window without menus that shows the built game from its own folder. Nothing is loaded from the net.
import { app, BrowserWindow, Menu, protocol, screen, session } from 'electron';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';

const GAME = app.isPackaged ? join(process.resourcesPath, 'game') : join(import.meta.dirname, '..', 'dist'), HOME = 'app://saltmarrow/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.png': 'image/png', '.ogg': 'audio/ogg', '.txt': 'text/plain; charset=utf-8', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };
let win = null;

app.setName('Saltmarrow'); app.commandLine.appendSwitch('force_high_performance_gpu'); app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// an address of its own that counts as secure: saved games, WebAssembly, workers and WebGPU need that
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);

async function serve(request) {
  const url = new URL(request.url), path = normalize(join(GAME, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))); if (url.host !== 'saltmarrow' || !path.startsWith(GAME + sep)) return new Response('', { status: 403 });
  try { return new Response(await readFile(path), { headers: { 'content-type': TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-cache' } }); } catch { return new Response('', { status: 404 }); }
}

function open() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize, windowed = process.argv.includes('--windowed');
  win = new BrowserWindow({ width: Math.min(1600, Math.round(width * .85)), height: Math.min(900, Math.round(height * .85)), minWidth: 800, minHeight: 450, fullscreen: !windowed, backgroundColor: '#000000', title: 'Saltmarrow', icon: existsSync(join(import.meta.dirname, 'icon.png')) ? join(import.meta.dirname, 'icon.png') : undefined, show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  win.once('ready-to-show', () => win.show()); win.on('page-title-updated', (e) => e.preventDefault()); win.on('closed', () => { win = null; });
  const page = win.webContents; page.setWindowOpenHandler(() => ({ action: 'deny' })); page.on('will-navigate', (e) => { if (!e.url.startsWith(HOME)) e.preventDefault(); });
  page.on('before-input-event', (e, k) => { if (k.type !== 'keyDown' || k.isAutoRepeat) return; if (k.key === 'F11' || k.key === 'Enter' && k.alt) { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); } else if (k.key === 'F12' && !app.isPackaged) page.toggleDevTools(); });
  // the driver of the graphics card was restarted under it: begin again from the title, the spools are safe
  page.on('render-process-gone', (_e, why) => { if (why.reason !== 'clean-exit') page.reload(); });
  void win.loadURL(HOME);
}

if (!app.requestSingleInstanceLock()) app.quit(); else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } }); app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null); /* and with it the shortcuts: Ctrl and W must not close the game */ protocol.handle('app', serve); const may = new Set(['pointerLock', 'fullscreen']);
    session.defaultSession.setPermissionRequestHandler((_c, what, answer) => answer(may.has(what))); session.defaultSession.setPermissionCheckHandler((_c, what) => may.has(what)); open();
  });
}
