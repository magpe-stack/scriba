// Backup em uma pasta escolhida pelo usuário (File System Access API, Chrome/Edge).
// Um arquivo por dia: Scriba_AAAA-MM-DD.json. No mesmo dia o arquivo é substituído;
// no dia seguinte nasce um arquivo novo e os anteriores ficam guardados.
import { saveDirHandle, loadDirHandle } from './storage.js';

let handle = null;

export const isSupported = () =>
  typeof globalThis.showDirectoryPicker === 'function' && typeof globalThis.showOpenFilePicker === 'function';

export function backupFileName(date = new Date()) {
  const d = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `Scriba_${d}.json`;
}

export async function init() {
  if (isSupported()) handle = await loadDirHandle();
}

export const folderName = () => handle?.name || '';

// Garante uma pasta com permissão de escrita. Precisa ser chamado direto de um clique.
// Devolve true se pode gravar, false se o usuário cancelou ou negou.
export async function ensureFolder({ choose = false } = {}) {
  try {
    if (!handle || choose) {
      handle = await showDirectoryPicker({ id: 'scriba-backup', mode: 'readwrite' });
      await saveDirHandle(handle);
      return true;
    }
    const opts = { mode: 'readwrite' };
    if ((await handle.queryPermission?.(opts)) === 'granted') return true;
    return (await handle.requestPermission?.(opts)) === 'granted';
  } catch (err) {
    if (err?.name !== 'AbortError') throw err;
    return false;
  }
}

// Grava o backup de hoje. Devolve { name, replaced }.
export async function saveToday(text) {
  const name = backupFileName();
  let replaced = true;
  try {
    await handle.getFileHandle(name);
  } catch (_) {
    replaced = false;
  }
  const file = await handle.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  await w.write(text);
  await w.close();
  return { name, replaced };
}

// Abre o seletor de arquivo já na pasta do backup. Devolve o File, ou null se cancelou.
export async function pickBackupFile() {
  try {
    const opts = {
      id: 'scriba-backup-open',
      types: [{ description: 'Backup do Scriba', accept: { 'application/json': ['.json'] } }]
    };
    if (handle) opts.startIn = handle;
    const [fh] = await showOpenFilePicker(opts);
    return await fh.getFile();
  } catch (err) {
    if (err?.name === 'AbortError') return null;
    throw err;
  }
}
