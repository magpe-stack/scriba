// Quadros protegidos por senha. Em memória, um quadro desbloqueado guarda o texto puro e a chave fica em "keys".
// No disco (IndexedDB, backups) só vai o texto cifrado: tab.content = '' e tab.cipher = { v, salt, iter, iv, data }.
import { deriveKey, encryptText, decryptText, randomBytes, toB64, fromB64, ITERATIONS } from './crypto.js';

const keys = new Map(); // id -> { key, salt, iter }

export const hasKey = (id) => keys.has(id);
// Bloqueado nesta janela: tem senha e a chave não está na memória
export const isLockedView = (tab) => Boolean(tab && tab.locked === true && !keys.has(tab.id));
export const unlockedIds = () => [...keys.keys()];

async function sealWith(tab, entry) {
  const { iv, data } = await encryptText(entry.key, tab.content);
  tab.cipher = { v: 1, salt: entry.salt, iter: entry.iter, iv, data };
}

// Liga (ou troca) a senha de um quadro que está com o texto aberto
export async function setPassword(tab, password) {
  const salt = randomBytes(16);
  const entry = { key: await deriveKey(password, salt), salt: toB64(salt), iter: ITERATIONS };
  await sealWith(tab, entry); // já deixa um cifrado válido antes de marcar como bloqueado
  keys.set(tab.id, entry);
  tab.locked = true;
}

// Tenta abrir o quadro. Em caso de sucesso, o texto puro vai para tab.content.
export async function unlock(tab, password) {
  const c = tab.cipher;
  if (!c) return false;
  try {
    const key = await deriveKey(password, fromB64(c.salt), c.iter);
    tab.content = await decryptText(key, c.iv, c.data);
    keys.set(tab.id, { key, salt: c.salt, iter: c.iter });
    return true;
  } catch (_) {
    return false;
  }
}

// Texto novo veio de outra janela (cifrado): abre com a chave que já temos. false = a senha mudou.
export async function refreshFromCipher(tab) {
  const entry = keys.get(tab.id);
  const c = tab.cipher;
  if (!entry || !c || !c.data) return false;
  if (c.salt !== entry.salt) {
    keys.delete(tab.id);
    return false;
  }
  try {
    tab.content = await decryptText(entry.key, c.iv, c.data);
    return true;
  } catch (_) {
    keys.delete(tab.id);
    return false;
  }
}

export function removeLock(tab) {
  keys.delete(tab.id);
  tab.locked = false;
  tab.cipher = null;
}

// Esquece a chave e o texto puro. O cifrado em tab.cipher precisa estar atualizado (veja serializeState).
export function lockNow(tab) {
  keys.delete(tab.id);
  tab.content = '';
}

// Cópia do estado própria para gravar: quadros com senha vão só cifrados.
// Atualiza tab.cipher do quadro vivo, para que ele continue válido depois de bloquear.
export async function serializeState(state) {
  const tabs = await Promise.all(
    state.tabs.map(async (t) => {
      if (!t.locked) return { ...t };
      const entry = keys.get(t.id);
      if (entry) await sealWith(t, entry);
      return { ...t, content: '', cipher: t.cipher };
    })
  );
  return { ...state, tabs };
}

// Versão síncrona (para o fechamento da janela): usa o último cifrado conhecido
export function serializeSync(state) {
  return {
    ...state,
    tabs: state.tabs.map((t) => (t.locked ? { ...t, content: '', cipher: t.cipher } : { ...t }))
  };
}
