import { tr } from './i18n.js';
// Backup automático em uma pasta do computador (File System Access API, Chrome/Edge).
// Guarda "Scriba_Backup_atual.json" e um arquivo por dia (os 14 mais recentes).
import { saveDirHandle, loadDirHandle, clearDirHandle } from './storage.js';

const MIN_GAP = globalThis.__SCRIBA_BACKUP_MS ?? 30000;
const KEEP_DAYS = 14;
const DAILY = /^Scriba_Backup_\d{4}-\d{2}-\d{2}\.json$/;

let handle = null;
let permission = 'prompt';
let lastAt = 0;
let lastError = '';
let timer = null;
let getData = null;
let listener = () => {};

export const isSupported = () => typeof globalThis.showDirectoryPicker === 'function';
export const onChange = (fn) => {
  listener = fn;
};

// off | on | needs-permission | error | unsupported
export function status() {
  if (!isSupported()) return { state: 'unsupported' };
  if (!handle) return { state: 'off' };
  if (lastError) return { state: 'error', name: handle.name, error: lastError, lastAt };
  return { state: permission === 'granted' ? 'on' : 'needs-permission', name: handle.name, lastAt };
}

async function queryPermission() {
  try {
    permission = (await handle.queryPermission?.({ mode: 'readwrite' })) ?? 'granted';
  } catch (_) {
    permission = 'denied';
  }
}

export async function init(provider) {
  getData = provider;
  if (!isSupported()) return;
  handle = await loadDirHandle();
  if (handle) await queryPermission();
  listener();
}

export async function choose() {
  const dir = await showDirectoryPicker({ id: 'scriba-backup', mode: 'readwrite' }); // lança AbortError se cancelar
  handle = dir;
  permission = 'granted';
  lastError = '';
  await saveDirHandle(dir);
  listener();
}

// Precisa ser chamado por um clique
export async function grant() {
  if (!handle) return;
  try {
    permission = (await handle.requestPermission?.({ mode: 'readwrite' })) ?? 'granted';
  } catch (_) {
    permission = 'denied';
  }
  listener();
}

export async function disable() {
  clearTimeout(timer);
  timer = null;
  handle = null;
  lastError = '';
  await clearDirHandle();
  listener();
}

const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function writeFile(name, text) {
  const fh = await handle.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(text);
  await w.close();
}

async function prune() {
  const names = [];
  for await (const [name] of handle.entries()) if (DAILY.test(name)) names.push(name);
  names.sort();
  for (const old of names.slice(0, Math.max(0, names.length - KEEP_DAYS))) await handle.removeEntry(old);
}

export async function runNow() {
  if (!handle || !getData) return false;
  await queryPermission();
  if (permission !== 'granted') {
    listener();
    return false;
  }
  try {
    const text = JSON.stringify(await getData(), null, 2);
    await writeFile('Scriba_Backup_atual.json', text);
    await writeFile(`Scriba_Backup_${localDate()}.json`, text);
    await prune();
    lastAt = Date.now();
    lastError = '';
    listener();
    return true;
  } catch (err) {
    lastError = err?.message || tr('Não foi possível gravar na pasta.');
    listener();
    return false;
  }
}

// Chamado depois de cada gravação: faz o backup no máximo uma vez por MIN_GAP
export function notify() {
  if (!handle || timer) return;
  const wait = Math.max(0, MIN_GAP - (Date.now() - lastAt));
  timer = setTimeout(() => {
    timer = null;
    runNow();
  }, wait);
}
