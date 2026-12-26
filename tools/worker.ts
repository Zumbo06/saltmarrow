// Thread entry point for pool.ts: loads one module and calls its exported functions on request.
import { parentPort, workerData } from 'node:worker_threads';

const mod = await import(workerData.module);
parentPort!.on('message', async ({ id, fn, args }) => {
  try { const r = await mod[fn](...args); const t: ArrayBuffer[] = []; collect(r, t); parentPort!.postMessage({ id, r }, t); }
  catch (e) { parentPort!.postMessage({ id, e: String((e as Error).stack ?? e) }); }
});
function collect(v: unknown, t: ArrayBuffer[]) {
  if (ArrayBuffer.isView(v)) { if (v.buffer instanceof ArrayBuffer && !t.includes(v.buffer)) t.push(v.buffer); }
  else if (Array.isArray(v)) v.forEach((x) => collect(x, t));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => collect(x, t));
}
