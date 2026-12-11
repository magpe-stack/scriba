// Estado da aplicação: forma dos dados, normalização e mesclagem entre janelas.

export const MAX_TAB_NAME = 60;

export const FONT_SIZE_MIN = 12;
export const FONT_SIZE_MAX = 28;

export function defaultPrefs() {
  return { sidebar: true, font: 'sans', fontSize: 16, narrow: false };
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
    narrow: typeof raw.narrow === 'boolean' ? raw.narrow : d.narrow
  };
}

export function createDefaultState() {
  return {
    theme: 'auto', // 'auto' segue o sistema
    prefs: defaultPrefs(),
    activeTabIndex: 0,
    tabs: [1, 2, 3, 4, 5].map((n) => ({ name: `Quadro ${n}`, content: '', updatedAt: 0 }))
  };
}

// Garante que qualquer objeto vindo do disco/backup tenha a forma esperada
export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tabs)) return null;

  const tabs = raw.tabs
    .filter((t) => t && typeof t === 'object')
    .map((t, i) => ({
      name: (typeof t.name === 'string' && t.name.trim() ? t.name.trim() : `Quadro ${i + 1}`).slice(0, MAX_TAB_NAME),
      content: typeof t.content === 'string' ? t.content : '',
      updatedAt: Number.isFinite(t.updatedAt) ? t.updatedAt : 0
    }));
  if (tabs.length === 0) return null;

  const idx = Number.isInteger(raw.activeTabIndex) ? raw.activeTabIndex : 0;
  return {
    theme: ['light', 'dark', 'auto'].includes(raw.theme) ? raw.theme : 'auto',
    prefs: normalizePrefs(raw.prefs),
    activeTabIndex: Math.min(Math.max(idx, 0), tabs.length - 1),
    tabs
  };
}

let state = createDefaultState();

export const getState = () => state;
export const setState = (next) => { state = next; };
export const activeTab = () => state.tabs[state.activeTabIndex];

// Marca o quadro como alterado agora (usado para resolver conflitos entre janelas)
export function touch(tab) {
  tab.updatedAt = Date.now();
}

// Mescla o estado local com o de outra janela: vence, quadro a quadro, quem mudou por último.
// A aba ativa, o tema e as preferências de aparência continuam sendo escolhas desta janela.
export function mergeStates(local, remote) {
  const count = Math.max(local.tabs.length, remote.tabs.length);
  const tabs = [];
  for (let i = 0; i < count; i++) {
    const a = local.tabs[i];
    const b = remote.tabs[i];
    tabs.push(!a ? b : !b ? a : (b.updatedAt > a.updatedAt ? b : a));
  }
  return {
    theme: local.theme,
    prefs: local.prefs,
    activeTabIndex: Math.min(local.activeTabIndex, tabs.length - 1),
    tabs: tabs.map((t) => ({ ...t }))
  };
}
