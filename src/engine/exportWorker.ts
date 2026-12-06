import { buildExport } from './exportEngine';
import type { ExportRequest } from './exportEngine';

interface ExportJob {
  id: number;
  request: ExportRequest;
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<ExportJob>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { id, request } = event.data;
  void buildExport(request).then((file) => {
    const bytes = new Uint8Array(file.bytes);
    scope.postMessage({ id, file: { filename: file.filename, mime: file.mime, bytes } }, [bytes.buffer]);
  }, (error: unknown) => {
    scope.postMessage({ id, error: error instanceof Error ? error.message : 'The export could not be built.' });
  });
};
