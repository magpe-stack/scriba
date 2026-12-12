import { tr, dateLocale } from './i18n.js';
// Interface: referências do DOM, quadros, tema, preferências, barra de status e toast.

import { countTasks } from './text.js';

const $ = (id) => document.getElementById(id);

export const els = {
  shell: $('shell'),
  tabsBar: $('tabsBar'),
  editor: $('editor'),
  editor2: $('editor2'),
  paneMain: $('paneMain'),
  paneMainHead: $('paneMainHead'),
  paneMainName: $('paneMainName'),
  paneSide: $('paneSide'),
  sideSelect: $('sideSelect'),
  closeSplitBtn: $('closeSplitBtn'),
  splitBtn: $('splitBtn'),
  historyBtn: $('historyBtn'),
  newBoardBtn: $('newBoardBtn'),
  paletteBtn: $('paletteBtn'),
  pasteClean: $('pasteClean'),
  trashBtn: $('trashBtn'),
  trashCount: $('trashCount'),
  boardTitle: $('boardTitle'),
  sidebarToggleBtn: $('sidebarToggleBtn'),
  copyCleanBtn: $('copyCleanBtn'),
  cleanFormattingBtn: $('cleanFormattingBtn'),
  extractBtn: $('extractBtn'),
  clearBoardBtn: $('clearBoardBtn'),
  exportBtn: $('exportBtn'),
  autoBackupBtn: $('autoBackupBtn'),
  statReady: $('statReady'),
  updateBar: $('updateBar'),
  updateBtn: $('updateBtn'),
  updateLater: $('updateLater'),
  textImportInput: $('textImportInput'),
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
  els.pasteClean.checked = prefs.pasteClean;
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

const PIN_SVG =
  '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/></svg>';
const MORE_SVG =
  '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg>';

const LOCK_SVG =
  '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const CLOCK_SVG =
  '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>';

export function previewOf(content) {
  const line = content.split('\n').find((l) => l.trim() !== '');
  return line ? line.trim().slice(0, 80) : '';
}

export function setPreview(id, content) {
  const el = els.tabsBar.querySelector(`.board[data-id="${CSS.escape(id)}"] .board-preview`);
  if (!el || el.dataset.locked) return;
  const text = previewOf(content);
  el.textContent = text || tr('Vazio');
  el.classList.toggle('is-empty', !text);
}

function clearDropMarks() {
  els.tabsBar
    .querySelectorAll('.drop-before, .drop-after, .dragging')
    .forEach((n) => n.classList.remove('drop-before', 'drop-after', 'dragging'));
}

export function renderBoards(tabs, activeId, secondaryId, h) {
  handlers = h;
  const hadFocus = els.tabsBar.contains(document.activeElement);
  const ids = tabs.map((t) => t.id);
  let dragId = null;

  els.tabsBar.replaceChildren(
    ...tabs.map((tab, i) => {
      const el = document.createElement('div');
      const isActive = tab.id === activeId;
      el.className = `board${isActive ? ' active' : ''}${tab.id === secondaryId ? ' secondary' : ''}`;
      el.setAttribute('role', 'tab');
      el.setAttribute('aria-selected', String(isActive));
      el.tabIndex = isActive ? 0 : -1;
      el.dataset.id = tab.id;
      el.draggable = true;
      el.title = i < 9 ? `${tab.name} (Alt+${i + 1})` : tab.name;

      const top = document.createElement('span');
      top.className = 'board-top';

      if (tab.color) {
        const dot = document.createElement('span');
        dot.className = 'board-dot';
        dot.dataset.color = tab.color;
        top.append(dot);
      }

      const name = document.createElement('span');
      name.className = 'board-name';
      name.textContent = tab.name;
      top.append(name);

      if (tab.locked) {
        const lock = document.createElement('span');
        lock.className = 'board-flag';
        lock.title = tr('Protegido por senha');
        lock.innerHTML = LOCK_SVG;
        top.append(lock);
      }
      if (tab.expiresAt) {
        const clock = document.createElement('span');
        clock.className = 'board-flag';
        clock.title = tr('Será limpo automaticamente');
        clock.innerHTML = CLOCK_SVG;
        top.append(clock);
      }

      if (tab.pinned) {
        const pin = document.createElement('span');
        pin.className = 'board-pin';
        pin.title = tr('Fixado');
        pin.innerHTML = PIN_SVG;
        top.append(pin);
      }

      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'board-more';
      more.tabIndex = -1;
      more.setAttribute('aria-label', tr('Opções de {name}', { name: tab.name }));
      more.setAttribute('aria-haspopup', 'menu');
      more.innerHTML = MORE_SVG;
      more.addEventListener('click', (e) => {
        e.stopPropagation();
        handlers.onMenu(tab.id, { anchor: more });
      });
      top.append(more);

      const preview = document.createElement('span');
      const text = tab.locked ? '' : previewOf(tab.content);
      preview.className = `board-preview${text || tab.locked ? '' : ' is-empty'}`;
      preview.textContent = tab.locked ? tr('Protegido por senha') : text || tr('Vazio');
      if (tab.locked) preview.dataset.locked = '1';

      el.append(top, preview);
      el.addEventListener('click', () => handlers.onSwitch(tab.id, { focusEditor: true }));
      el.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        handlers.onRename(tab.id);
      });
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        handlers.onMenu(tab.id, { x: e.clientX, y: e.clientY, anchor: el });
      });

      // Arrastar para reordenar
      el.addEventListener('dragstart', (e) => {
        if (e.target.closest('input')) return e.preventDefault();
        dragId = tab.id;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', tab.id);
        el.classList.add('dragging');
      });
      el.addEventListener('dragover', (e) => {
        if (!dragId || dragId === tab.id) return;
        e.preventDefault();
        const r = el.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        els.tabsBar
          .querySelectorAll('.drop-before, .drop-after')
          .forEach((n) => n.classList.remove('drop-before', 'drop-after'));
        el.classList.add(after ? 'drop-after' : 'drop-before');
      });
      el.addEventListener('drop', (e) => {
        if (!dragId || dragId === tab.id) return;
        e.preventDefault();
        const r = el.getBoundingClientRect();
        let to = i + (e.clientY > r.top + r.height / 2 ? 1 : 0);
        if (ids.indexOf(dragId) < to) to--;
        const moving = dragId;
        dragId = null;
        clearDropMarks();
        handlers.onMove(moving, to);
      });
      el.addEventListener('dragend', () => {
        dragId = null;
        clearDropMarks();
      });
      return el;
    })
  );

  const active = tabs.find((t) => t.id === activeId);
  els.boardTitle.textContent = active ? active.name : '';
  els.paneMainName.textContent = active ? active.name : '';
  if (hadFocus) els.tabsBar.querySelector('.board.active')?.focus();
}

export function boardElement(id) {
  return els.tabsBar.querySelector(`.board[data-id="${CSS.escape(id)}"]`);
}

// Navegação por teclado na lista
els.tabsBar.addEventListener('keydown', (e) => {
  if (!handlers || e.target.matches('input')) return;
  const items = [...els.tabsBar.children];
  const el = e.target.closest('.board');
  const current = items.indexOf(el);
  if (current === -1) return;
  const id = el.dataset.id;

  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.altKey && e.shiftKey) {
    e.preventDefault();
    handlers.onMove(id, current + (e.key === 'ArrowDown' ? 1 : -1));
    return;
  }

  const moves = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: items.length - 1 };
  if (e.key in moves && !e.altKey) {
    e.preventDefault();
    const next = Math.min(Math.max(moves[e.key], 0), items.length - 1);
    handlers.onSwitch(items[next].dataset.id, { focusEditor: false });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    focusedEditor.focus();
  } else if (e.key === 'F2') {
    e.preventDefault();
    handlers.onRename(id);
  } else if (e.key === 'Delete') {
    e.preventDefault();
    handlers.onDelete(id);
  } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
    e.preventDefault();
    handlers.onMenu(id, { anchor: el });
  }
});

// Renomear no próprio item. commit recebe o novo texto, ou null se cancelou.
export function beginRename(id, currentName, commit) {
  const label = boardElement(id)?.querySelector('.board-name');
  if (!label) return;

  const input = document.createElement('input');
  input.className = 'board-rename';
  input.value = currentName;
  input.maxLength = 60;
  input.setAttribute('aria-label', tr('Nome do quadro'));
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
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true);
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('dblclick', (e) => e.stopPropagation());
}

export function setTrashCount(n) {
  els.trashCount.textContent = n;
  els.trashCount.hidden = n === 0;
}

// ---------- Divisão em dois painéis ----------
export function renderSplit(visibleTabs, activeId, split) {
  const on = !!split;
  els.paneSide.hidden = !on;
  els.paneMainHead.hidden = !on;
  els.splitBtn.setAttribute('aria-pressed', String(on));
  els.shell.classList.toggle('split', on);

  els.sideSelect.replaceChildren(
    ...visibleTabs
      .filter((t) => t.id !== activeId)
      .map((t) => {
        const o = document.createElement('option');
        o.value = t.id;
        o.textContent = t.name;
        return o;
      })
  );
  if (split) els.sideSelect.value = split.id;
  if (!on && focusedEditor === els.editor2) focusEditor(els.editor);
}

// Painel com foco: as ferramentas da barra agem sobre ele
let focusedEditor = els.editor;
export const getFocusedEditor = () => focusedEditor;

function focusEditor(el) {
  focusedEditor = el;
  els.paneMain.classList.toggle('focused', el === els.editor);
  els.paneSide.classList.toggle('focused', el === els.editor2);
}
els.editor.addEventListener('focus', () => {
  focusEditor(els.editor);
  updateStats();
  updateCursor();
});
els.editor2.addEventListener('focus', () => {
  focusEditor(els.editor2);
  updateStats();
  updateCursor();
});

// ---------- Barra de status e estado vazio ----------
function statSpan(text) {
  const s = document.createElement('span');
  s.textContent = text;
  return s;
}

const plural = (n, one, many) => `${n.toLocaleString(dateLocale)} ${tr(n === 1 ? one : many)}`;

export function updateStats() {
  const text = focusedEditor.value;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const lines = text ? text.split('\n').length : 0;
  els.statStats.replaceChildren(
    statSpan(plural(text.length, 'caractere', 'caracteres')),
    statSpan(plural(words, 'palavra', 'palavras')),
    statSpan(plural(lines, 'linha', 'linhas'))
  );
  const tasks = countTasks(text);
  if (tasks.total)
    els.statStats.append(statSpan(`${tasks.done} de ${tasks.total} ${tasks.total === 1 ? 'tarefa' : 'tarefas'}`));
  els.emptyHint.hidden = els.editor.value.length > 0 || els.shell.classList.contains('split');
}

export function updateCursor() {
  const pos = focusedEditor.selectionStart;
  const before = focusedEditor.value.slice(0, pos).split('\n');
  els.statCursor.textContent = `Ln ${before.length}, Col ${before[before.length - 1].length + 1}`;
}

export function setSaveState(kind) {
  els.statSaved.classList.toggle('is-error', kind === 'error');
  if (kind === 'pending') els.statSaved.textContent = tr('Salvando…');
  else if (kind === 'error') els.statSaved.textContent = tr('Não salvo');
  else {
    const t = new Date().toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
    els.statSaved.textContent = tr('Salvo às {t}', { t });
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
export function setEditorText(text, editor = focusedEditor) {
  editor.focus();
  editor.select();
  let done = false;
  try {
    done = text === '' ? document.execCommand('delete') : document.execCommand('insertText', false, text);
  } catch (_) {
    /* cai no fallback */
  }

  if (!done || editor.value !== text) {
    editor.value = text;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

// Troca o trecho [start, end) por text mantendo o desfazer nativo. Devolve a posição logo após o texto.
export function replaceRange(editor, start, end, text, { select = false } = {}) {
  editor.focus();
  editor.setSelectionRange(start, end);
  let done = false;
  try {
    done = text === '' ? document.execCommand('delete') : document.execCommand('insertText', false, text);
  } catch (_) {
    /* cai no fallback */
  }

  if (!done) {
    editor.setRangeText(text, start, end, 'end');
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const after = start + text.length;
  if (select) editor.setSelectionRange(start, after);
  return after;
}

// Rola o textarea até o trecho selecionado e devolve o foco a quem estava com ele
export function revealSelection(editor, start, end, { keepFocus = null } = {}) {
  editor.focus();
  editor.setSelectionRange(start, end);
  // Rolagem: leva a linha para a parte de cima do painel quando estiver fora da vista
  const line = editor.value.slice(0, start).split('\n').length - 1;
  const lh = parseFloat(getComputedStyle(editor).lineHeight) || 24;
  const y = line * lh;
  if (y < editor.scrollTop || y > editor.scrollTop + editor.clientHeight - lh * 3) {
    editor.scrollTop = Math.max(0, y - editor.clientHeight / 3);
  }
  if (keepFocus) keepFocus.focus();
}

// Posição do cursor na tela (para posicionar o menu de snippets), usando uma cópia espelhada do textarea
export function caretRect(editor) {
  const cs = getComputedStyle(editor);
  const mirror = document.createElement('div');
  [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'lineHeight',
    'letterSpacing',
    'tabSize',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'borderTopWidth',
    'borderLeftWidth'
  ].forEach((k) => {
    mirror.style[k] = cs[k];
  });
  Object.assign(mirror.style, {
    position: 'absolute',
    visibility: 'hidden',
    top: '0',
    left: '-9999px',
    width: `${editor.clientWidth}px`,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
    boxSizing: 'content-box'
  });
  mirror.style.width = `${editor.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)}px`;
  mirror.textContent = editor.value.slice(0, editor.selectionStart);
  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.append(marker);
  document.body.append(mirror);
  const lineH = parseFloat(cs.lineHeight) || 24;
  const box = editor.getBoundingClientRect();
  const rect = {
    left: box.left + marker.offsetLeft + parseFloat(cs.paddingLeft) - editor.scrollLeft,
    top: box.top + marker.offsetTop + parseFloat(cs.paddingTop) - editor.scrollTop,
    height: lineH
  };
  mirror.remove();
  return rect;
}
