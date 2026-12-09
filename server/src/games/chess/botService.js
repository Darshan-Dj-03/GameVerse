import { Worker } from 'node:worker_threads';

const queue = [];
let active = 0;
const maximumWorkers = 2;

function drain() {
  while (active < maximumWorkers && queue.length) {
    const task = queue.shift(); active += 1;
    const worker = new Worker(new URL('./botWorker.js', import.meta.url), { workerData: task.data, execArgv: process.execArgv.filter(arg => !arg.startsWith('--input-type')) });
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true; active -= 1;
      if (error) task.reject(error); else task.resolve(value);
      worker.terminate(); drain();
    };
    worker.once('message', result => result?.error ? finish(new Error(result.error)) : finish(null, result));
    worker.once('error', error => finish(error));
    worker.once('exit', code => { if (!settled && code !== 0) finish(new Error(`Chess bot worker exited with code ${code}.`)); });
  }
}

export function chooseBotMoveAsync(chess, difficulty) {
  return new Promise((resolve, reject) => {
    queue.push({ data: { fen: chess.fen(), difficulty }, resolve, reject }); drain();
  });
}
