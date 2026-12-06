import { runningInTauri } from '../db/database';

export async function saveBytes(filename: string, bytes: Uint8Array, mime: string, extension: string): Promise<boolean> {
  if (runningInTauri()) {
    const dialog = await import('@tauri-apps/plugin-dialog');
    const fs = await import('@tauri-apps/plugin-fs');
    const path = await dialog.save({
      defaultPath: filename,
      filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
    });
    if (typeof path !== 'string') return false;
    await fs.writeFile(path, bytes);
    return true;
  }
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return true;
}

export function pickBytes(accept: string): Promise<Uint8Array | null> {
  if (runningInTauri()) return pickTauriBytes(accept);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      void file.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)));
    };
    input.click();
  });
}

export function pickTextFile(accept: string): Promise<string | null> {
  if (runningInTauri()) {
    return pickTauriText(accept);
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      void file.text().then(resolve);
    };
    input.click();
  });
}

async function pickTauriBytes(accept: string): Promise<Uint8Array | null> {
  const dialog = await import('@tauri-apps/plugin-dialog');
  const fs = await import('@tauri-apps/plugin-fs');
  const extension = accept.includes('csv') ? 'csv' : accept.includes('json') ? 'json' : 'xlsx';
  const picked = await dialog.open({
    multiple: false,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  });
  if (typeof picked !== 'string') return null;
  return fs.readFile(picked);
}

async function pickTauriText(accept: string): Promise<string | null> {
  const dialog = await import('@tauri-apps/plugin-dialog');
  const fs = await import('@tauri-apps/plugin-fs');
  const extension = accept.includes('json') ? 'json' : 'csv';
  const picked = await dialog.open({
    multiple: false,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  });
  if (typeof picked !== 'string') return null;
  return fs.readTextFile(picked);
}
