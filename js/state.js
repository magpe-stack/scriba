import { tr } from './i18n.js';
// Estado da aplicação: forma dos dados, operações sobre quadros e mesclagem entre janelas.
//
import { fold } from './text.js';
import { EXTRACTOR_IDS } from './extract.js';

// Cada quadro tem um id estável. Excluir é "soft": o quadro ganha deletedAt e vai para a
// lixeira por 30 dias. Isso permite mesclar janelas por id (adicionar, excluir, reordenar).

export const MAX_TAB_NAME = 60;
export const MAX_TABS = 200;
export const MAX_SNIPPET_TEXT = 2000;
export const TRASH_DAYS = 30;
export const COLORS = ['amber', 'teal', 'blue', 'rose', 'violet'];
export const FONT_SIZE_MIN = 12;
export const FONT_SIZE_MAX = 28;

const DAY = 24 * 60 * 60 * 1000;

export function uid() {
  return `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function defaultPrefs() {
  return { sidebar: true, font: 'sans', fontSize: 16, narrow: false, splitId: null, pasteClean: false, highlight: [] };
}

function normalizePrefs(raw) {
  const d = defaultPrefs();
  if (!raw || typeof raw !== 'object') return d;
  return {
    sidebar: typeof raw.sidebar === 'boolean' ? raw.sidebar : d.sidebar,
    font: ['sans', 'serif', 'mono'].includes(raw.font) ? raw.font : d.font,
    fontSize: Number.isFinite(raw.fontSize)
      ? Math.min(Math.max(Math.round(raw.fontSize), FONT_SIZE_MIN), FONT_SIZE_MAX)
      : d.fontSize,
    narrow: typeof raw.narrow === 'boolean' ? raw.narrow : d.narrow,
    splitId: typeof raw.splitId === 'string' ? raw.splitId : null,
    pasteClean: typeof raw.pasteClean === 'boolean' ? raw.pasteClean : d.pasteClean,
    highlight: Array.isArray(raw.highlight) ? EXTRACTOR_IDS.filter((id) => raw.highlight.includes(id)) : d.highlight
  };
}

const isVisible = (t) => !t.deletedAt;

// Um quadro só conta como bloqueado se tiver o texto cifrado completo
function normalizeLock(t) {
  const c = t.cipher;
  const ok =
    t.locked === true &&
    c &&
    typeof c === 'object' &&
    ['salt', 'iv', 'data'].every((k) => typeof c[k] === 'string' && c[k]) &&
    Number.isFinite(c.iter);
  return ok
    ? { locked: true, cipher: { v: 1, salt: c.salt, iter: c.iter, iv: c.iv, data: c.data }, content: '' }
    : { locked: false, cipher: null };
}

// ---------- Snippets ----------
export const cleanTrigger = (v) =>
  fold(String(v || ''))
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 24);

function defaultSnippets() {
  return [
    ['data', '{data}'],
    ['hora', '{hora}'],
    ['tarefa', '- [ ] '],
    ['retorno', 'Retornar a ligação para {cursor} em {data} às {hora}.']
  ].map(([id, text]) => ({
    id: `snip-${id}`,
    trigger: cleanTrigger(tr(id)) || id,
    text: tr(text),
    updatedAt: 0,
    deletedAt: 0
  }));
}

function normalizeSnippets(raw) {
  if (!Array.isArray(raw)) return defaultSnippets();
  const seen = new Set();
  const out = [];
  for (const sn of raw) {
    if (!sn || typeof sn !== 'object' || typeof sn.id !== 'string' || seen.has(sn.id)) continue;
    seen.add(sn.id);
    out.push({
      id: sn.id,
      trigger: cleanTrigger(sn.trigger) || 'snippet',
      text: typeof sn.text === 'string' ? sn.text.slice(0, MAX_SNIPPET_TEXT) : '',
      updatedAt: Number.isFinite(sn.updatedAt) ? sn.updatedAt : 0,
      deletedAt: Number.isFinite(sn.deletedAt) && sn.deletedAt > 0 ? sn.deletedAt : 0
    });
  }
  return pruneTombstones(out);
}

function freshTab(name, content = '') {
  return {
    id: uid(),
    name,
    content,
    updatedAt: Date.now(),
    color: null,
    pinned: false,
    deletedAt: 0,
    purged: false,
    locked: false,
    cipher: null,
    expiresAt: 0
  };
}

// Fixados sempre vêm primeiro (ordem estável)
function enforcePinned(tabs) {
  const pinned = (t) => t.pinned && isVisible(t);
  return [...tabs.filter(pinned), ...tabs.filter((t) => !pinned(t))];
}

// Remove da memória quadros excluídos há mais de 30 dias
function pruneTombstones(tabs) {
  const limit = Date.now() - TRASH_DAYS * DAY;
  return tabs.filter((t) => !t.deletedAt || t.deletedAt > limit);
}

export function createDefaultState() {
  return {
    theme: 'auto', // 'auto' segue o sistema
    prefs: defaultPrefs(),
    activeId: 'legacy-0',
    orderAt: 0,
    snippets: defaultSnippets(),
    tabs: [1, 2, 3, 4, 5].map((n, i) => ({
      id: `legacy-${i}`,
      name: tr('Quadro {n}', { n }),
      content: '',
      updatedAt: 0,
      color: null,
      pinned: false,
      deletedAt: 0,
      purged: false
    }))
  };
}

// Garante que qualquer objeto vindo do disco/backup tenha a forma esperada.
// Estados antigos (sem id) recebem ids determinísticos, iguais em todas as janelas.
export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tabs)) return null;

  const seen = new Set();
  let tabs = [];
  raw.tabs.forEach((t, i) => {
    if (!t || typeof t !== 'object') return;
    let id = typeof t.id === 'string' && t.id ? t.id : `legacy-${i}`;
    if (seen.has(id)) id = uid();
    seen.add(id);
    tabs.push({
      id,
      name: (typeof t.name === 'string' && t.name.trim() ? t.name.trim() : tr('Quadro {n}', { n: i + 1 })).slice(
        0,
        MAX_TAB_NAME
      ),
      content: typeof t.content === 'string' ? t.content : '',
      updatedAt: Number.isFinite(t.updatedAt) ? t.updatedAt : 0,
      color: COLORS.includes(t.color) ? t.color : null,
      pinned: t.pinned === true,
      deletedAt: Number.isFinite(t.deletedAt) && t.deletedAt > 0 ? t.deletedAt : 0,
      purged: t.purged === true,
      ...normalizeLock(t),
      expiresAt: Number.isFinite(t.expiresAt) && t.expiresAt > 0 ? t.expiresAt : 0
    });
  });
  if (tabs.length === 0) return null;

  tabs = pruneTombstones(tabs);
  if (!tabs.some(isVisible)) tabs.push(freshTab(tr('Quadro {n}', { n: 1 })));
  tabs = enforcePinned(tabs);

  const visible = tabs.filter(isVisible);
  let activeId = typeof raw.activeId === 'string' && visible.some((t) => t.id === raw.activeId) ? raw.activeId : null;
  if (!activeId) {
    const idx = Number.isInteger(raw.activeTabIndex) ? raw.activeTabIndex : 0;
    activeId = visible[Math.min(Math.max(idx, 0), visible.length - 1)].id;
  }

  return {
    theme: ['light', 'dark', 'auto'].includes(raw.theme) ? raw.theme : 'auto',
    prefs: normalizePrefs(raw.prefs),
    activeId,
    orderAt: Number.isFinite(raw.orderAt) ? raw.orderAt : 0,
    snippets: normalizeSnippets(raw.snippets),
    tabs
  };
}

// ---------- Estado atual e consultas ----------
let state = createDefaultState();

export const getState = () => state;
export const setState = (next) => {
  state = next;
};

export const visibleTabs = () => state.tabs.filter(isVisible);
export const trashedTabs = () =>
  state.tabs.filter((t) => t.deletedAt && !t.purged).sort((a, b) => b.deletedAt - a.deletedAt);
export const tabById = (id) => state.tabs.find((t) => t.id === id);
export const activeTab = () => tabById(state.activeId) || visibleTabs()[0];
export const splitTab = () => {
  const t = state.prefs.splitId && tabById(state.prefs.splitId);
  return t && isVisible(t) && t.id !== state.activeId ? t : null;
};

// Marca o quadro como alterado agora (resolve conflitos entre janelas)
export function touch(tab) {
  tab.updatedAt = Math.max(Date.now(), (tab.updatedAt || 0) + 1);
}

const touchOrder = () => {
  state.orderAt = Math.max(Date.now(), state.orderAt + 1);
};

// ---------- Snippets: consulta e operações ----------
export const visibleSnippets = () =>
  (state.snippets || []).filter((x) => !x.deletedAt).sort((a, b) => a.trigger.localeCompare(b.trigger));

export function addSnippet({ trigger, text }) {
  const sn = {
    id: uid(),
    trigger: cleanTrigger(trigger) || 'snippet',
    text: String(text || '').slice(0, MAX_SNIPPET_TEXT),
    updatedAt: Date.now(),
    deletedAt: 0
  };
  state.snippets = [...(state.snippets || []), sn];
  return sn;
}

export function updateSnippet(id, { trigger, text }) {
  const sn = (state.snippets || []).find((x) => x.id === id);
  if (!sn) return null;
  sn.trigger = cleanTrigger(trigger) || sn.trigger;
  sn.text = String(text ?? sn.text).slice(0, MAX_SNIPPET_TEXT);
  sn.updatedAt = Math.max(Date.now(), sn.updatedAt + 1);
  return sn;
}

export function removeSnippet(id) {
  const sn = (state.snippets || []).find((x) => x.id === id);
  if (!sn) return;
  sn.deletedAt = Date.now();
  sn.updatedAt = Math.max(Date.now(), sn.updatedAt + 1);
}

// ---------- Operações sobre quadros ----------
export function nextBoardName() {
  const names = new Set(visibleTabs().map((t) => t.name));
  let n = 1;
  while (names.has(tr('Quadro {n}', { n }))) n++;
  return tr('Quadro {n}', { n });
}

export function addTab({ name, content = '', afterId } = {}) {
  if (visibleTabs().length >= MAX_TABS) return null;
  const tab = freshTab((name || nextBoardName()).slice(0, MAX_TAB_NAME), content);
  const at = afterId ? state.tabs.findIndex((t) => t.id === afterId) : -1;
  state.tabs.splice(at === -1 ? state.tabs.length : at + 1, 0, tab);
  state.tabs = enforcePinned(state.tabs);
  touchOrder();
  return tab;
}

export function duplicateTab(id) {
  const src = tabById(id);
  return src ? addTab({ name: tr('{name} (cópia)', { name: src.name }), content: src.content, afterId: id }) : null;
}

export function removeTab(id) {
  const tab = tabById(id);
  if (!tab || !isVisible(tab)) return;
  const visible = visibleTabs();
  const idx = visible.findIndex((t) => t.id === id);

  tab.deletedAt = Date.now();
  touch(tab);
  touchOrder();

  if (visibleTabs().length === 0) addTab({ name: tr('Quadro {n}', { n: 1 }) });
  if (state.activeId === id) {
    const after = visibleTabs();
    state.activeId = (after[Math.min(idx, after.length - 1)] || after[0]).id;
  }
  if (state.prefs.splitId === id || state.prefs.splitId === state.activeId) state.prefs.splitId = null;
}

export function restoreTab(id) {
  const tab = tabById(id);
  if (!tab || !tab.deletedAt || tab.purged) return null;
  tab.deletedAt = 0;
  touch(tab);
  state.tabs = enforcePinned(state.tabs);
  touchOrder();
  return tab;
}

// Exclusão definitiva: o texto some, mas fica um registro para que outras janelas também esqueçam
export function purgeTab(id) {
  const tab = tabById(id);
  if (!tab) return;
  tab.purged = true;
  tab.content = '';
  tab.deletedAt = tab.deletedAt || Date.now();
  touch(tab);
}

// Move para a posição (na lista visível, sem contar o próprio quadro), respeitando os fixados
export function moveTab(id, toIndex) {
  const tab = tabById(id);
  if (!tab || !isVisible(tab)) return;
  const rest = visibleTabs().filter((t) => t.id !== id);
  const pinnedCount = rest.filter((t) => t.pinned).length;
  const min = tab.pinned ? 0 : pinnedCount;
  const max = tab.pinned ? pinnedCount : rest.length;
  rest.splice(Math.min(Math.max(toIndex, min), max), 0, tab);
  state.tabs = [...rest, ...state.tabs.filter((t) => !isVisible(t))];
  touchOrder();
}

export function setPinned(id, pinned) {
  const tab = tabById(id);
  if (!tab) return;
  tab.pinned = pinned;
  touch(tab);
  state.tabs = enforcePinned(state.tabs);
  if (!pinned) {
    // ao desafixar, vai para o início dos não fixados
    const rest = visibleTabs().filter((t) => t.id !== id);
    const pinnedCount = rest.filter((t) => t.pinned).length;
    rest.splice(pinnedCount, 0, tab);
    state.tabs = [...rest, ...state.tabs.filter((t) => !isVisible(t))];
  }
  touchOrder();
}

export function setExpiry(id, expiresAt) {
  const tab = tabById(id);
  if (!tab) return;
  tab.expiresAt = expiresAt > 0 ? expiresAt : 0;
  touch(tab);
}

export const expiredTabs = (now = Date.now()) =>
  state.tabs.filter((t) => !t.deletedAt && t.expiresAt && t.expiresAt <= now);

export function setColor(id, color) {
  const tab = tabById(id);
  if (!tab) return;
  tab.color = COLORS.includes(color) ? color : null;
  touch(tab);
}

// ---------- Mesclagem entre janelas ----------
// Quadro a quadro, por id: vence a versão alterada por último (inclusive exclusões).
// A ordem vem do estado que reorganizou por último. Aba ativa, tema e preferências são desta janela.
export function mergeStates(local, remote) {
  const byId = new Map();
  for (const [from, list] of [
    ['remote', remote.tabs],
    ['local', local.tabs]
  ]) {
    for (const t of list) {
      const cur = byId.get(t.id);
      if (!cur || t.updatedAt >= cur.tab.updatedAt) byId.set(t.id, { tab: t, from });
    }
  }

  const base = local.orderAt >= remote.orderAt ? local : remote;
  const other = base === local ? remote : local;
  const ids = [
    ...base.tabs.map((t) => t.id),
    ...other.tabs.map((t) => t.id).filter((id) => !base.tabs.some((t) => t.id === id))
  ];

  // __remote: quadro com senha que chegou cifrado de outra janela (quem chamou decide se abre)
  let tabs = ids.map((id) => {
    const { tab, from } = byId.get(id);
    return from === 'remote' && tab.locked ? { ...tab, __remote: true } : { ...tab };
  });
  tabs = pruneTombstones(tabs);
  if (!tabs.some(isVisible)) tabs.push(freshTab(tr('Quadro {n}', { n: 1 })));
  tabs = enforcePinned(tabs);

  const visible = tabs.filter(isVisible);
  const activeId = visible.some((t) => t.id === local.activeId) ? local.activeId : visible[0].id;

  const snippets = new Map();
  for (const sn of [...(remote.snippets || []), ...(local.snippets || [])]) {
    const cur = snippets.get(sn.id);
    if (!cur || sn.updatedAt >= cur.updatedAt) snippets.set(sn.id, sn);
  }

  return {
    theme: local.theme,
    prefs: { ...local.prefs },
    activeId,
    orderAt: Math.max(local.orderAt, remote.orderAt),
    snippets: pruneTombstones([...snippets.values()].map((x) => ({ ...x }))),
    tabs
  };
}
