// Runs exported functions of a module on worker threads: pool(moduleUrl).run('name', args, transferList)
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';

export class Pool {
  private free: Worker[] = []; private all: Worker[] = []; private q: { fn: string; args: unknown[]; ok(v: any): void; no(e: Error): void }[] = [];
  private live = new Map<number, { ok(v: any): void; no(e: Error): void; w: Worker }>(); private n = 0;
  constructor(module: string, size = Math.max(2, availableParallelism() - 2)) {
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { workerData: { module } });
      w.on('message', ({ id, r, e }) => { const j = this.live.get(id)!; this.live.delete(id); this.free.push(w); if (e) j.no(new Error(e)); else j.ok(r); this.pump(); });
      w.on('error', (e) => { throw e; });
      this.free.push(w); this.all.push(w);
    }
  }
  run<T>(fn: string, ...args: unknown[]): Promise<T> { return new Promise((ok, no) => { this.q.push({ fn, args, ok, no }); this.pump(); }); }
  private pump() { while (this.free.length && this.q.length) { const w = this.free.pop()!, j = this.q.shift()!, id = this.n++; this.live.set(id, { ...j, w }); w.postMessage({ id, fn: j.fn, args: j.args }); } }
  async close() { await Promise.all(this.all.map((w) => w.terminate())); }
}
