import type { ExportRequest } from './exportEngine';

interface ExportFile {
  filename: string;
  bytes: Uint8Array;
  mime: string;
}

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, () => void>();

function ensureWorker(): Worker {
  if (worker) return worker;
  const next = new Worker(new URL('./exportWorker.ts', import.meta.url), { type: 'module' });
  next.onerror = () => {
    next.terminate();
    worker = null;
    const waiting = [...pending.values()];
    pending.clear();
    waiting.forEach((finish) => finish());
  };
  worker = next;
  return next;
}

export function buildExportAsync(request: ExportRequest): Promise<ExportFile> {
  return new Promise((resolve) => {
    const finishOnMain = () => {
      void import('./exportEngine').then(({ buildExport }) => buildExport(request).then(resolve));
    };
    try {
      const job = ensureWorker();
      const id = ++nextId;
      pending.set(id, finishOnMain);
      const onMessage = (event: MessageEvent<{ id: number; file?: ExportFile; error?: string }>) => {
        if (event.data?.id !== id) return;
        pending.delete(id);
        job.removeEventListener('message', onMessage);
        if (!event.data.file) finishOnMain();
        else resolve(event.data.file);
      };
      job.addEventListener('message', onMessage);
      job.postMessage({ id, request });
    } catch {
      finishOnMain();
    }
  });
}
