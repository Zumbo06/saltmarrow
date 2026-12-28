import * as THREE from 'three/webgpu';
import './ui/style.css';
import { Audio } from './engine/audio.ts';
import { House } from './engine/house.ts';
import { Nav } from './engine/nav.ts';
import { Physics } from './engine/physics.ts';
import { Pipeline } from './engine/pipeline.ts';
import { pace, useDevice } from './engine/pictures.ts';
import { downloaded } from './engine/textures.ts';
import { Witness } from './engine/witness.ts';
import { Ear } from './game/ear.ts';
import { Game } from './game/game.ts';
import { Input } from './game/input.ts';
import { readSettings } from './game/settings.ts';
import { spools } from './game/state.ts';
import { FILES, Things } from './game/things.ts';
import { fetchModels } from './engine/actor.ts';
import { Menu } from './ui/menu.ts';

const canvas = document.querySelector('canvas')!, dev = new URLSearchParams(location.search).has('dev'), settings = readSettings(), START = 77e6; // bytes before play starts
const audio = new Audio(); let game: Game | null = null, ear: Ear | null = null, playing = false;
const menu = new Menu(settings, { start: () => play(false), last: () => play(true), resume, changed: (s) => { game?.apply(s); audio.volume(s.volume); } });
function unsupported() { menu.message('This browser cannot play Saltmarrow', 'The game needs WebGPU, and this browser does not offer it on this machine.', 'Use a current version of Chrome or Edge, or Safari on macOS 26. If you already do, check that hardware acceleration is switched on in the browser settings.'); }

async function boot() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); if (!adapter || !adapter.features.has('texture-compression-bc')) return unsupported(); menu.loading();
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize } } as never); await renderer.init(); if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) return unsupported();
  useDevice((renderer.backend as unknown as { device: GPUDevice }).device); renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; const size = () => { const k = Math.min(1, 1920 / innerWidth, 1080 / innerHeight); renderer.setPixelRatio(1); renderer.setSize(Math.round(innerWidth * k), Math.round(innerHeight * k), false); }; size(); addEventListener('resize', size);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(80, 16 / 9, .03, 400), house = new House(), phys = new Physics(), nav = new Nav(); scene.background = new THREE.Color(0); const meter = setInterval(() => menu.progress(Math.min(.97, downloaded / START)), 120); const things = new Things(); fetchModels([...FILES, 'ines_hands', 'provost38']); await Promise.all([house.load(['outside', 'hall', 'lodge']), nav.load(), audio.load()]); await things.load(house.shared.reflections); await phys.load(house.index); clearInterval(meter); performance.mark('house loaded'); scene.add(house.group);
  const lamp = new THREE.SpotLight(0xffd3a0, 5, 22, .42, .62, 1.9); lamp.castShadow = true; lamp.shadow.mapSize.set(1536, 1536); lamp.shadow.camera.near = .06; lamp.shadow.bias = -.0007; lamp.shadow.normalBias = .012; const bounce = new THREE.PointLight(0xffc489, 0, 6, 1.6); scene.add(lamp, lamp.target, bounce);
  const input = new Input(canvas), witness = new Witness(camera), pipeline = new Pipeline(renderer, scene, camera, lamp); game = new Game({ house, things, phys, nav, input, witness, pipeline, lamp, bounce, settings, scene, camera }); game.apply(settings); game.onSay = (t, s) => menu.say(t, s); game.onOver = (won) => void ended(won); input.onPause = input.onUnlock = pause; if (!dev || new URLSearchParams(location.search).has('sound')) ear = new Ear(game, audio); Object.assign(window, { game, THREE, spools, ear, audio });
  await game.ready; game.begin(); if (import.meta.env.DEV && dev) { menu.hide(); void house.sharpen(); Object.assign(window, { bot: new (await import('./dev/bot.ts')).Bot(game) }); (window as never as Record<string, unknown>).__ready = true; return; }
  // the causeway stands still behind the title until somebody walks. The passes only run inside real animation frames,
  // and drawing them here is what compiles the shaders before play instead of during it
  performance.mark('scene ready'); pipeline.blind = true; game.frame(1 / 60); pipeline.blind = false; await pipeline.arrivals(); pipeline.patient = true; performance.mark('compiled');
  for (let i = 0; i < 12; i++) { await new Promise(requestAnimationFrame); game.frame(1 / 60); } await (renderer.backend as unknown as { device: GPUDevice }).device.queue.onSubmittedWorkDone(); performance.mark('warmed up'); pace.gentle = true; let last = performance.now(); renderer.setAnimationLoop((t) => { const dt = Math.min(.05, Math.max(0, (t - last) / 1000)); last = t; if (playing) { game!.frame(dt); ear!.update(dt); } else void pipeline.arrivals(); });
  const saved = !!await spools.latest(); if (settings.asked) menu.title(saved); else menu.comfort(() => menu.title(saved)); (window as never as Record<string, unknown>).__ready = true; await audio.rest(/^(weapons|impacts|camera)\/|^ines\/(step|gasp|mic|cloth|effort)/); await house.sharpen(); for (const t of [house.shared.color, house.shared.normal]) renderer.initTexture(t);
}
async function play(last: boolean) { audio.start(settings.volume); game!.begin(last ? await spools.latest() : null); ear!.reset(); resume(); }
function resume() { menu.hide(); audio.start(settings.volume); const i = game!.p.input; i.clear(); i.enabled = true; i.lock(); playing = true; }
async function pause() { if (!playing) return; playing = false; audio.pause(); game!.p.input.enabled = false; game!.p.input.clear(); document.exitPointerLock(); menu.pause('game', !!await spools.latest()); }
async function ended(won: boolean) { playing = false; audio.leave(4); game!.p.input.enabled = false; game!.p.input.clear(); document.exitPointerLock(); menu.ended(won ? 'End of the recording' : 'The spool runs out here', won ? game!.state.doses ? 'Saltmarrow House is closed. Ines Corrigan was back at her desk on Monday. She has not been ill since.' : 'Saltmarrow House is closed. Ines Corrigan needed eleven stitches.' : 'Ines Corrigan did not come back from Saltmarrow House.', !!await spools.latest()); }
canvas.addEventListener('click', () => { if (playing && document.pointerLockElement !== canvas) game!.p.input.lock(); });
addEventListener('keydown', (e) => { if (e.code === 'Escape' && menu.open && menu.root.className === 'pause' && game && !playing) menu.root.querySelector<HTMLElement>('[data-first]')?.click(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) void pause(); });
boot().catch((e) => { console.error(e?.stack ?? e); menu.message('The house did not load', 'Reload the page to try again. If it keeps happening, the message in the browser console says which part failed.'); (window as never as Record<string, unknown>).__failed = true; });
