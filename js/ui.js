// Interface: referências do DOM, quadros, tema, preferências, barra de status e toast.

const $ = (id) => document.getElementById(id);

export const els = {
  shell: $('shell'),
  tabsBar: $('tabsBar'),
  editor: $('editor'),
  boardTitle: $('boardTitle'),
  sidebarToggleBtn: $('sidebarToggleBtn'),
  copyCleanBtn: $('copyCleanBtn'),
  cleanFormattingBtn: $('cleanFormattingBtn'),
  highlightPhonesBtn: $('highlightPhonesBtn'),
  clearBoardBtn: $('clearBoardBtn'),
  exportBtn: $('exportBtn'),
  importBtn: $('importBtn'),
  fileImportInput: $('fileImportInput'),
  prefsBtn: $('prefsBtn'),
  prefsPanel: $('prefsPanel'),
  fontDecBtn: $('fontDecBtn'),
  fontIncBtn: $('fontIncBtn'),
  fontSizeOut: $('fontSizeOut'),
  readingWidth: $('readingWidth'),
  emptyHint: $('emptyHint'),
  statStats: $('statStats'),
  statCursor: $('statCursor'),
  statSaved: $('statSaved'),
  statNet: $('statNet'),
  toast: $('toast'),
  toastMessage: $('toastMessage'),
  undoBtn: $('undoBtn')
};

// ---------- Tema ----------
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

export function resolveTheme(mode) {
  return mode === 'auto' ? (darkQuery.matches ? 'dark' : 'light') : mode;
}

export function applyTheme(mode) {
  document.documentElement.setAttribute('data-theme', resolveTheme(mode));
  const radio = document.querySelector(`input[name="theme"][value="${mode}"]`);
  if (radio) radio.checked = true;
  // A cor da barra do navegador/janela instalada acompanha o tema
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg-side').trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
}

export function onSystemThemeChange(cb) {
  darkQuery.addEventListener('change', cb);
}

// ---------- Preferências de aparência ----------
export function applyPrefs(prefs) {
  document.documentElement.dataset.font = prefs.font;
  document.documentElement.style.setProperty('--editor-size', `${prefs.fontSize}px`);
  els.shell.classList.toggle('side-collapsed', !prefs.sidebar);
  els.shell.classList.toggle('narrow', prefs.narrow);
  els.sidebarToggleBtn.setAttribute('aria-expanded', String(prefs.sidebar));
  els.fontSizeOut.textContent = prefs.fontSize;
  els.readingWidth.checked = prefs.narrow;
  const radio = document.querySelector(`input[name="font"][value="${prefs.font}"]`);
  if (radio) radio.checked = true;
}

export function togglePrefsPanel(open) {
  const willOpen = open ?? els.prefsPanel.hidden;
  els.prefsPanel.hidden = !willOpen;
  els.prefsBtn.setAttribute('aria-expanded', String(willOpen));
}

document.addEventListener('pointerdown', (e) => {
  if (!els.prefsPanel.hidden && !e.target.closest('.prefs-wrap')) togglePrefsPanel(false);
});

els.prefsPanel.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    togglePrefsPanel(false);
    els.prefsBtn.focus();
  }
});

// ---------- Quadros (lista lateral) ----------
let handlers = null;

function previewOf(content) {
  const line = content.split('\n').find((l) => l.trim() !== '');
  return line ? line.trim().slice(0, 80) : '';
}

export function renderBoards(tabs, activeIndex, h) {
  handlers = h;
  const hadFocus = els.tabsBar.contains(document.activeElement);

  els.tabsBar.replaceChildren(...tabs.map((tab, i) => {
    const el = document.createElement('div');
    const isActive = i === activeIndex;
    el.className = `board${isActive ? ' active' : ''}`;
    el.setAttribute('role', 'tab');
    el.setAttribute('aria-selected', String(isActive));
    el.tabIndex = isActive ? 0 : -1;
    el.dataset.index = i;
    el.title = i < 9 ? `${tab.name} (Alt+${i + 1})` : tab.name;

    const name = document.createElement('span');
    name.className = 'board-name';
    name.textContent = tab.name;

    const preview = document.createElement('span');
    const text = previewOf(tab.content);
    preview.className = `board-preview${text ? '' : ' is-empty'}`;
    preview.textContent = text || 'Vazio';

    el.append(name, preview);
    el.addEventListener('click', () => handlers.onSwitch(i, { focusEditor: true }));
    el.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      handlers.onRename(i);
    });
    return el;
  }));

  els.boardTitle.textContent = tabs[activeIndex].name;
  if (hadFocus) els.tabsBar.children[activeIndex]?.focus();
}

// Navegação por teclado na lista (setas, Home, End) e F2 para renomear
els.tabsBar.addEventListener('keydown', (e) => {
  if (!handlers || e.target.matches('input')) return;
  const items = [...els.tabsBar.children];
  const current = items.indexOf(e.target.closest('.board'));
  if (current === -1) return;

  const moves = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: items.length - 1 };
  if (e.key in moves) {
    e.preventDefault();
    const next = Math.min(Math.max(moves[e.key], 0), items.length - 1);
    handlers.onSwitch(next, { focusEditor: false });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    els.editor.focus();
  } else if (e.key === 'F2') {
    e.preventDefault();
    handlers.onRename(current);
  }
});

// Renomear no próprio item. commit recebe o novo texto, ou null se cancelou.
export function beginRename(index, currentName, commit) {
  const board = els.tabsBar.children[index];
  const label = board?.querySelector('.board-name');
  if (!label) return;

  const input = document.createElement('input');
  input.className = 'board-rename';
  input.value = currentName;
  input.maxLength = 60;
  input.setAttribute('aria-label', 'Nome do quadro');
  label.replaceWith(input);
  input.focus();
  input.select();

  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    commit(save ? input.value : null);
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('dblclick', (e) => e.stopPropagation());
}

// ---------- Barra de status e estado vazio ----------
function statSpan(text) {
  const s = document.createElement('span');
  s.textContent = text;
  return s;
}

const plural = (n, one, many) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;

export function updateStats() {
  const text = els.editor.value;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const lines = text ? text.split('\n').length : 0;
  els.statStats.replaceChildren(
    statSpan(plural(text.length, 'caractere', 'caracteres')),
    statSpan(plural(words, 'palavra', 'palavras')),
    statSpan(plural(lines, 'linha', 'linhas'))
  );
  els.emptyHint.hidden = text.length > 0;
}

export function updateCursor() {
  const pos = els.editor.selectionStart;
  const before = els.editor.value.slice(0, pos).split('\n');
  els.statCursor.textContent = `Ln ${before.length}, Col ${before[before.length - 1].length + 1}`;
}

export function setSaveState(kind) {
  els.statSaved.classList.toggle('is-error', kind === 'error');
  if (kind === 'pending') els.statSaved.textContent = 'Salvando…';
  else if (kind === 'error') els.statSaved.textContent = 'Não salvo';
  else {
    const t = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    els.statSaved.textContent = `Salvo às ${t}`;
  }
}

export function setOnline(online) {
  els.statNet.hidden = online;
}

// ---------- Toast ----------
let toastTimeout = null;

export function showToast(msg, canUndo = false) {
  clearTimeout(toastTimeout);
  els.toastMessage.textContent = msg;
  els.undoBtn.classList.toggle('hidden', !canUndo);
  els.toast.classList.remove('hidden');
  // Quem pode desfazer precisa de mais tempo para reagir
  toastTimeout = setTimeout(() => els.toast.classList.add('hidden'), canUndo ? 8000 : 4000);
}

export function hideToast() {
  els.toast.classList.add('hidden');
}

// ---------- Editor ----------
// Troca o texto do editor preservando o Ctrl+Z nativo do navegador.
export function setEditorText(text) {
  const { editor } = els;
  editor.focus();
  editor.select();
  let done = false;
  try {
    done = text === ''
      ? document.execCommand('delete')
      : document.execCommand('insertText', false, text);
  } catch (_) { /* cai no fallback */ }

  if (!done || editor.value !== text) {
    editor.value = text;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
