// Persistência: IndexedDB (com debounce), migração do localStorage antigo,
// pedido de armazenamento persistente e sincronização entre janelas.
import { normalizeState } from './state.js';

const DB_NAME = 'scriba';
const STORE = 'kv';
const SNAPSHOTS = 'snapshots';
const MAX_SNAPSHOTS = 40; // por quadro
const STATE_KEY = 'state';
const PREV_KEY = 'state_prev';
const LEGACY_KEY = 'scriba_state';
const UNSAVED_KEY = 'scriba_unsaved'; // cópia síncrona gravada ao fechar a janela com alterações pendentes
const SAVE_DELAY = 400;

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in globalThis)) return reject(new Error('IndexedDB indisponível'));
      const req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        if (!db.objectStoreNames.contains(SNAPSHOTS)) {
          db.createObjectStore(SNAPSHOTS, { keyPath: 'id', autoIncrement: true }).createIndex('board', 'boardId');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

async function idbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// ---------- Histórico de versões (snapshots por quadro) ----------
const reqToPromise = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

// Devolve do mais novo para o mais antigo
export async function listSnapshots(boardId) {
  try {
    const db = await openDb();
    const all = await reqToPromise(db.transaction(SNAPSHOTS).objectStore(SNAPSHOTS).index('board').getAll(boardId));
    return all.sort((a, b) => b.at - a.at || b.id - a.id);
  } catch (_) {
    return [];
  }
}

// Guarda uma versão (ignora se for igual à última) e mantém só as MAX_SNAPSHOTS mais recentes
export async function addSnapshot(boardId, content, reason = 'auto') {
  if (!content || !content.trim()) return false;
  try {
    const existing = await listSnapshots(boardId);
    if (existing[0]?.content === content) return false;

    const db = await openDb();
    const tx = db.transaction(SNAPSHOTS, 'readwrite');
    const store = tx.objectStore(SNAPSHOTS);
    store.add({ boardId, at: Date.now(), content, reason });
    existing.slice(MAX_SNAPSHOTS - 1).forEach((old) => store.delete(old.id));
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch (_) {
    return false;
  }
}

export async function deleteSnapshots(boardId) {
  try {
    const existing = await listSnapshots(boardId);
    if (!existing.length) return;
    const db = await openDb();
    const tx = db.transaction(SNAPSHOTS, 'readwrite');
    existing.forEach((s) => tx.objectStore(SNAPSHOTS).delete(s.id));
    await new Promise((resolve) => {
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = resolve;
    });
  } catch (_) {
    /* melhor esforço */
  }
}

function readLegacy() {
  try {
    return normalizeState(JSON.parse(localStorage.getItem(LEGACY_KEY)));
  } catch (_) {
    return null;
  }
}

const lastChange = (state) => Math.max(0, ...state.tabs.map((t) => t.updatedAt));

function readUnsaved() {
  try {
    return normalizeState(JSON.parse(localStorage.getItem(UNSAVED_KEY)));
  } catch (_) {
    return null;
  }
}

function clearUnsaved() {
  try {
    localStorage.removeItem(UNSAVED_KEY);
  } catch (_) {
    /* ignora */
  }
}

// Lê o estado salvo. Ordem: IndexedDB -> localStorage antigo (migração) -> null.
// Se a janela foi fechada antes do IndexedDB terminar de gravar, recupera a cópia de segurança.
export async function loadStoredState() {
  let result = { state: null, source: 'none' };
  try {
    const fromDb = normalizeState(await idbGet(STATE_KEY));
    if (fromDb) result = { state: fromDb, source: 'indexeddb' };
  } catch (err) {
    console.warn('IndexedDB indisponível, usando localStorage.', err);
  }
  if (!result.state) {
    const legacy = readLegacy();
    if (legacy) result = { state: legacy, source: 'legacy' };
  }
  const unsaved = readUnsaved();
  if (unsaved && (!result.state || lastChange(unsaved) > lastChange(result.state))) {
    result = { state: unsaved, source: 'recovered' };
  }
  return result;
}

async function writeState(state) {
  try {
    await idbSet(STATE_KEY, state);
  } catch (err) {
    // Fallback: se o IndexedDB falhar, continua salvando no localStorage
    localStorage.setItem(LEGACY_KEY, JSON.stringify(state));
  }
}

// Cópia de segurança do estado anterior (antes de restaurar um backup)
export async function savePreviousState(state) {
  try {
    await idbSet(PREV_KEY, state);
  } catch (_) {
    /* melhor esforço */
  }
}

// Pasta escolhida para o backup automático (o handle é guardado no IndexedDB)
const DIR_KEY = 'backupDir';
export const saveDirHandle = (h) => idbSet(DIR_KEY, h);
export const loadDirHandle = async () => {
  try {
    return (await idbGet(DIR_KEY)) || null;
  } catch (_) {
    return null;
  }
};
export const clearDirHandle = async () => {
  try {
    await idbSet(DIR_KEY, null);
  } catch (_) {
    /* ignora */
  }
};

// Pede ao navegador que não apague os dados do app quando faltar espaço
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      return await navigator.storage.persist();
    }
  } catch (_) {
    /* ignora */
  }
  return false;
}

// Salvamento com debounce + sincronização entre janelas
// serialize(state) -> Promise<state> e serializeSync(state): versões do estado próprias para gravar (quadros com senha cifrados)
export function createStore({
  getState,
  onError,
  onSaved,
  onRemoteChange,
  serialize = async (s) => s,
  serializeSync = (s) => s
}) {
  const id = Math.random().toString(36).slice(2);
  const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('scriba-sync') : null;
  let timer = null;
  let pending = false;
  let failed = false;
  let writes = 0;

  async function flush() {
    clearTimeout(timer);
    timer = null;
    if (!pending) return;
    pending = false;
    try {
      await writeState(await serialize(getState()));
      writes++;
      failed = false;
      if (!pending) {
        clearUnsaved();
        onSaved?.();
      }
      channel?.postMessage({ from: id });
    } catch (err) {
      pending = true;
      if (!failed) {
        failed = true;
        onError(err);
      }
    }
  }

  function schedule() {
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY);
  }

  // Não perder a última digitação ao fechar ou esconder a janela.
  // A gravação no IndexedDB é assíncrona e pode não terminar a tempo: guarda antes uma cópia síncrona.
  function saveOnLeave() {
    if (pending) {
      try {
        localStorage.setItem(UNSAVED_KEY, JSON.stringify(serializeSync(getState())));
      } catch (_) {
        /* ignora */
      }
    }
    flush();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveOnLeave();
  });
  window.addEventListener('pagehide', saveOnLeave);

  if (channel) {
    channel.onmessage = async (e) => {
      if (e.data?.from === id) return;
      const { state } = await loadStoredState();
      if (state) onRemoteChange(state);
    };
  }

  return { schedule, flush, stats: () => ({ writes, pending }) };
}
