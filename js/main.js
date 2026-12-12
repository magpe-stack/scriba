// Ponto de entrada: liga estado, armazenamento e interface.
import {
  cleanFormatting,
  TRANSFORMS, applyTransform, cleanPasted, toggleTaskLine, continueList, fold
} from './text.js';
import {
  MAX_TAB_NAME, FONT_SIZE_MIN, FONT_SIZE_MAX,
  createDefaultState, getState, setState, activeTab, splitTab, tabById, visibleTabs, trashedTabs, visibleSnippets,
  touch, mergeStates, addTab, duplicateTab, removeTab, restoreTab, purgeTab, moveTab, setPinned, setColor
} from './state.js';
import {
  loadStoredState, createStore, savePreviousState, requestPersistence,
  addSnapshot, listSnapshots, deleteSnapshots
} from './storage.js';
import { exportBackup, readBackupFile } from './backup.js';
import {
  els, applyTheme, applyPrefs, onSystemThemeChange, togglePrefsPanel,
  renderBoards, renderSplit, beginRename, setPreview, setTrashCount, boardElement, getFocusedEditor,
  updateStats, updateCursor, setSaveState, setOnline, showToast, hideToast, setEditorText,
  replaceRange, revealSelection, previewOf
} from './ui.js';
import { openBoardMenu, openTrash, openHistory } from './panels.js';
import { initFind } from './find.js';
import { initHighlight } from './highlight.js';
import { initExtractUI } from './extract-ui.js';
import { EXTRACTORS, extractorById, uniqueValues, upsertBlock } from './extract.js';
import { openPalette } from './palette.js';
import { updateSlash, handleSlashKey, closeSlash, insertSnippet, openSnippets } from './snippets.js';

// ---------- Service Worker (PWA) ----------
// Registrado antes de qualquer await: o evento "load" pode passar enquanto o estado carrega.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((err) => console.log('Falha ao registrar ServiceWorker:', err));
}

const MAX_UNDO = 50;
const AUTO_SNAPSHOT_MS = globalThis.__SCRIBA_SNAPSHOT_MS ?? 5 * 60 * 1000;
const undoStack = []; // funções que desfazem a última ação (conteúdo, exclusão...)

// ---------- Estado inicial (com migração do localStorage antigo) ----------
const { state: stored, source } = await loadStoredState();
setState(stored || createDefaultState());

const store = createStore({
  getState,
  onError: () => {
    setSaveState('error');
    showToast('⚠️ Não foi possível salvar (armazenamento cheio ou bloqueado). Faça um backup!');
  },
  onSaved: () => setSaveState('saved'),
  onRemoteChange: handleRemoteChange
});

if (source === 'legacy' || source === 'recovered') store.schedule(); // grava no IndexedDB (migração ou recuperação)
requestPersistence();

function save() {
  setSaveState('pending');
  store.schedule();
}

// ---------- Painéis e quadros ----------
const editorFor = (tab) => (splitTab() && tab.id === splitTab().id ? els.editor2 : els.editor);
const tabFor = (editor) => (editor === els.editor2 ? splitTab() : activeTab());

// Mantém a divisão válida (quadro existe, está visível e não é o ativo)
function sanitizeSplit() {
  const s = getState();
  if (s.prefs.splitId && !splitTab()) s.prefs.splitId = null;
}

function renderBoardList() {
  sanitizeSplit();
  const s = getState();
  const visible = visibleTabs();
  renderBoards(visible, s.activeId, splitTab()?.id ?? null, boardHandlers);
  renderSplit(visible, s.activeId, splitTab());
  setTrashCount(trashedTabs().length);
}

function syncEditors() {
  els.editor.value = activeTab().content;
  els.editor2.value = splitTab()?.content ?? '';
  highlighter.refresh();
}

function renderAll() {
  const s = getState();
  applyTheme(s.theme);
  applyPrefs(s.prefs);
  renderBoardList();
  syncEditors();
  updateStats();
  updateCursor();
}

function switchTab(id, { focusEditor = true } = {}) {
  const s = getState();
  const target = tabById(id);
  if (!target || target.deletedAt) return;
  if (id !== s.activeId) {
    // Escolher o quadro que está ao lado troca os dois de lugar
    if (s.prefs.splitId === id) s.prefs.splitId = s.activeId;
    s.activeId = id;
    renderBoardList();
    syncEditors();
    updateStats();
    updateCursor();
    save();
  }
  if (focusEditor) els.editor.focus();
}

function newBoard({ name, content } = {}) {
  const tab = addTab({ name, content });
  if (!tab) return showToast('Limite de quadros atingido.');
  getState().activeId = tab.id;
  renderBoardList();
  syncEditors();
  updateStats();
  save();
  els.editor.focus();
  return tab;
}

function renameTab(id) {
  const tab = tabById(id);
  if (!tab) return;
  beginRename(id, tab.name, (newName) => {
    if (newName && newName.trim() !== '' && newName.trim() !== tab.name) {
      tab.name = newName.trim().slice(0, MAX_TAB_NAME);
      touch(tab);
      save();
    }
    renderBoardList();
    if (document.activeElement === document.body) getFocusedEditor().focus();
  });
}

function deleteBoard(id) {
  const tab = tabById(id);
  if (!tab) return;
  const wasActive = getState().activeId === id;
  const name = tab.name;
  removeTab(id);
  pushUndo(() => {
    const t = restoreTab(id);
    if (t && wasActive) getState().activeId = id;
  });
  renderBoardList();
  syncEditors();
  updateStats();
  save();
  showToast(`Quadro “${name}” movido para a lixeira.`, true);
}

function moveBoard(id, toIndex) {
  moveTab(id, toIndex);
  renderBoardList();
  save();
  boardElement(id)?.focus({ preventScroll: false });
}

function toggleSplit(forceId) {
  const s = getState();
  if (!forceId && splitTab()) {
    s.prefs.splitId = null;
  } else {
    let id = forceId;
    if (!id) {
      const visible = visibleTabs();
      const i = visible.findIndex((t) => t.id === s.activeId);
      id = visible.length > 1 ? visible[(i + 1) % visible.length].id : addTab()?.id;
    }
    if (!id) return;
    s.prefs.splitId = id;
  }
  renderBoardList();
  syncEditors();
  updateStats();
  save();
  (splitTab() ? els.editor2 : els.editor).focus();
}

function showBoardMenu(id, pos) {
  const tab = tabById(id);
  if (!tab) return;
  const visible = visibleTabs();
  const index = visible.findIndex((t) => t.id === id);
  openBoardMenu(pos, { tab, index, count: visible.length, split: splitTab()?.id === id }, {
    rename: () => renameTab(id),
    pin: () => { setPinned(id, !tab.pinned); renderBoardList(); save(); },
    duplicate: () => {
      const copy = duplicateTab(id);
      if (copy) switchTab(copy.id);
      save();
    },
    openBeside: () => (splitTab()?.id === id ? toggleSplit() : id === getState().activeId ? toggleSplit() : toggleSplit(id)),
    move: (dir) => moveBoard(id, index + dir),
    color: (c) => { setColor(id, c); renderBoardList(); save(); },
    remove: () => deleteBoard(id)
  });
}

const boardHandlers = {
  onSwitch: switchTab,
  onRename: renameTab,
  onDelete: deleteBoard,
  onMove: moveBoard,
  onMenu: showBoardMenu
};

// ---------- Outra janela alterou os dados ----------
function handleRemoteChange(remote) {
  const merged = mergeStates(getState(), remote);
  const before = [els.editor.value, els.editor2.value];
  setState(merged);
  sanitizeSplit();

  const after = [activeTab().content, splitTab()?.content ?? ''];
  const changed = after[0] !== before[0] || after[1] !== before[1];
  if (changed) {
    [[els.editor, after[0]], [els.editor2, after[1]]].forEach(([ed, text]) => {
      if (ed.value === text) return;
      const { selectionStart, selectionEnd } = ed;
      ed.value = text;
      ed.setSelectionRange(Math.min(selectionStart, text.length), Math.min(selectionEnd, text.length));
    });
    updateStats();
    showToast('Quadro atualizado a partir de outra janela.');
  }
  find?.refresh();
  highlighter.refresh();
  // Não interrompe quem está renomeando um quadro
  if (!els.tabsBar.querySelector('input')) renderBoardList();
  else setTrashCount(trashedTabs().length);
}

// ---------- Desfazer e versões ----------
function pushUndo(fn) {
  undoStack.push(fn);
  if (undoStack.length > MAX_UNDO) undoStack.shift();
}

// Guarda o texto atual do quadro para poder voltar (Desfazer) e como versão no histórico
function pushContentUndo(tab, reason) {
  const { id, content } = tab;
  addSnapshot(id, content, reason);
  pushUndo(() => {
    const t = tabById(id);
    if (!t || t.deletedAt) return;
    t.content = content;
    touch(t);
    getState().activeId = id;
  });
}

els.undoBtn.addEventListener('click', () => {
  const fn = undoStack.pop();
  if (!fn) return;
  fn();
  sanitizeSplit();
  renderAll();
  save();
  hideToast();
  getFocusedEditor().focus();
});

// Versão automática a cada poucos minutos de edição
const lastAuto = new Map(); // id -> { at, content }
function maybeAutoSnapshot(tab) {
  if (!tab || !tab.content.trim()) return;
  const now = Date.now();
  const last = lastAuto.get(tab.id);
  if (!last) return lastAuto.set(tab.id, { at: now, content: tab.content });
  if (now - last.at >= AUTO_SNAPSHOT_MS && last.content !== tab.content) {
    addSnapshot(tab.id, tab.content, 'auto');
    lastAuto.set(tab.id, { at: now, content: tab.content });
  }
}

els.historyBtn.addEventListener('click', async () => {
  const tab = tabFor(getFocusedEditor());
  if (!tab) return;
  const editor = editorFor(tab);
  openHistory(tab.name, await listSnapshots(tab.id), {
    onRestore: (snap) => {
      if (snap.content === tab.content) return showToast('Esta já é a versão atual.');
      pushContentUndo(tab, 'restaurar');
      tab.content = snap.content;
      touch(tab);
      editor.value = snap.content;
      setPreview(tab.id, snap.content);
      updateStats();
      save();
      showToast('Versão restaurada.', true);
    }
  });
});

// ---------- Editores ----------
function onEditorInput(editor) {
  const tab = tabFor(editor);
  if (!tab) return;
  tab.content = editor.value;
  touch(tab);
  setPreview(tab.id, tab.content);
  updateStats();
  updateCursor();
  save();
  maybeAutoSnapshot(tab);
}
els.editor.addEventListener('input', () => onEditorInput(els.editor));
els.editor2.addEventListener('input', () => onEditorInput(els.editor2));

document.addEventListener('selectionchange', () => {
  const ed = [els.editor, els.editor2].find((x) => x === document.activeElement);
  if (ed) { updateCursor(); updateSlash(ed); }
});

// ---------- Teclado do editor: snippets, listas e tarefas ----------
function lineBounds(editor, from, to = from) {
  const start = editor.value.lastIndexOf('\n', from - 1) + 1;
  let end = editor.value.indexOf('\n', to);
  if (end === -1) end = editor.value.length;
  return { start, end };
}

function toggleTask(editor) {
  const { start, end } = lineBounds(editor, editor.selectionStart, editor.selectionEnd);
  const caret = editor.selectionStart;
  const lines = editor.value.slice(start, end).split('\n');
  const results = lines.map(toggleTaskLine);
  const next = results.map((r) => r.line).join('\n');
  replaceRange(editor, start, end, next);
  if (lines.length === 1) {
    const pos = Math.max(start, caret + results[0].delta);
    editor.setSelectionRange(pos, pos);
  } else {
    editor.setSelectionRange(start, start + next.length);
  }
}

function onEditorKeydown(e, editor) {
  if (e.isComposing) return;
  if (handleSlashKey(e)) return;

  const plainEnter = e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
  if (plainEnter && editor.selectionStart === editor.selectionEnd) {
    const pos = editor.selectionStart;
    const { start, end } = lineBounds(editor, pos);
    const action = pos === end ? continueList(editor.value.slice(start, end)) : null; // só no fim da linha
    if (action) {
      e.preventDefault();
      if (action.type === 'end') replaceRange(editor, start, pos, '');
      else replaceRange(editor, pos, pos, `\n${action.prefix}`);
    }
  } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    toggleTask(editor);
  }
}

// ---------- Colar ----------
let forceCleanPaste = false;
function onEditorPaste(e, editor) {
  const clean = getState().prefs.pasteClean || forceCleanPaste;
  forceCleanPaste = false;
  const raw = e.clipboardData?.getData('text/plain');
  if (!clean || raw == null) return;
  e.preventDefault();
  replaceRange(editor, editor.selectionStart, editor.selectionEnd, cleanPasted(raw));
}

[els.editor, els.editor2].forEach((ed) => {
  ed.addEventListener('keydown', (e) => onEditorKeydown(e, ed));
  ed.addEventListener('paste', (e) => onEditorPaste(e, ed));
  ed.addEventListener('input', () => updateSlash(ed)); // na hora, sem esperar o selectionchange
  ed.addEventListener('blur', closeSlash);
});

// ---------- Transformações de texto (na seleção, ou no quadro todo) ----------
function applyTextTransform(id, label) {
  const editor = getFocusedEditor();
  const hasSel = editor.selectionStart !== editor.selectionEnd;
  const [a, b] = hasSel ? [editor.selectionStart, editor.selectionEnd] : [0, editor.value.length];
  const src = editor.value.slice(a, b);
  const out = applyTransform(id, src);
  if (out === src) return showToast('Nada para alterar.');
  pushContentUndo(tabFor(editor), 'transformar');
  replaceRange(editor, a, b, out, { select: hasSel });
  showToast(`${label}${hasSel ? ' na seleção' : ''}.`, true);
}

// ---------- Destaque no texto e ações sobre os dados ----------
const highlighter = initHighlight({
  editors: [els.editor, els.editor2],
  getTypes: () => getState().prefs.highlight
});

initExtractUI({
  editors: [els.editor, els.editor2],
  getEditor: getFocusedEditor,
  getTypes: () => getState().prefs.highlight,
  setTypes: (ids) => setPrefs({ highlight: ids }),
  copyValues: copyExtract,
  listValues: listExtract,
  copyText
});

// ---------- Localizar e substituir ----------
const find = initFind({
  onMatches: (ed, matches, current) => highlighter.setFind(ed, matches, current),
  getEditor: getFocusedEditor,
  editors: [els.editor, els.editor2],
  beforeBulk: (editor) => pushContentUndo(tabFor(editor), 'substituir'),
  notify: showToast
});

// ---------- Paleta de comandos ----------
function openAt(id, start, end) {
  switchTab(id, { focusEditor: false });
  revealSelection(els.editor, start, end);
}

function paletteCommands() {
  const base = [
    { label: 'Novo quadro', hint: 'Alt+N', keys: 'criar adicionar', run: () => newBoard() },
    { label: 'Dividir a tela em dois quadros', hint: 'Ctrl+\\', keys: 'lado a lado painel', run: () => toggleSplit() },
    { label: 'Localizar e substituir', hint: 'Ctrl+F', keys: 'buscar procurar trocar regex', run: () => find.open({ replace: true }) },
    { label: 'Copiar texto limpo', hint: 'Ctrl+Shift+C', run: () => els.copyCleanBtn.click() },
    { label: 'Limpar formatação', run: () => els.cleanFormattingBtn.click() },
    { label: 'Limpar quadro', hint: 'Ctrl+Shift+Backspace', keys: 'apagar', run: () => clearBoard() },
    { label: 'Alternar item de tarefa', hint: 'Ctrl+Enter', keys: 'checklist caixa marcar lista', run: () => toggleTask(getFocusedEditor()) },
    { label: 'Versões anteriores do quadro', keys: 'historico restaurar', run: () => els.historyBtn.click() },
    { label: 'Abrir a lixeira', run: () => els.trashBtn.click() },
    { label: 'Gerenciar snippets', keys: 'atalhos de texto modelos', run: () => openSnippets(save) },
    { label: 'Salvar backup no computador', keys: 'exportar', run: () => els.exportBtn.click() },
    { label: 'Carregar backup', keys: 'importar restaurar', run: () => els.importBtn.click() },
    { label: 'Mostrar ou ocultar a lista de quadros', hint: 'Ctrl+B', keys: 'barra lateral', run: () => els.sidebarToggleBtn.click() },
    { label: 'Abrir aparência', keys: 'tema fonte tamanho', run: () => { togglePrefsPanel(true); els.prefsBtn.focus(); } },
    ...[['auto', 'automático (segue o sistema)'], ['light', 'claro'], ['dark', 'escuro']].map(([v, n]) => ({
      label: `Tema ${n}`, keys: 'aparencia cor', run: () => document.querySelector(`input[name="theme"][value="${v}"]`).click()
    }))
  ];
  const extractors = EXTRACTORS.flatMap((ex) => [
    { label: `Destacar ${ex.plural} no texto`, keys: 'marcar realcar extrair', run: () => toggleHighlight(ex.id) },
    { label: `Listar ${ex.plural} no fim do quadro`, keys: 'extrair', run: () => listExtract(ex.id) },
    { label: `Copiar ${ex.plural} do quadro`, keys: 'extrair', run: () => copyExtract(ex.id) }
  ]);
  const texts = TRANSFORMS.map((t) => ({ label: `Texto: ${t.label}`, keys: 'transformar converter', run: () => applyTextTransform(t.id, t.label) }));
  const snippets = visibleSnippets().map((sn) => ({ label: `Inserir snippet /${sn.trigger}`, keys: sn.text, run: () => insertSnippet(getFocusedEditor(), sn) }));
  return [...base, ...extractors, ...texts, ...snippets];
}

function paletteSearch(query) {
  const q = fold(query.trim());
  const boards = visibleTabs();
  if (!q) return boards.map((t) => ({ label: t.name, detail: previewOf(t.content) || 'Vazio', run: () => switchTab(t.id) }));

  const out = [];
  for (const t of boards) {
    if (fold(t.name).includes(q)) out.push({ label: t.name, detail: previewOf(t.content) || 'Vazio', run: () => switchTab(t.id) });
    const folded = fold(t.content);
    let from = 0;
    for (let n = 0; n < 3 && out.length < 40; n++) {
      const i = folded.indexOf(q, from);
      if (i === -1) break;
      const ls = t.content.lastIndexOf('\n', i - 1) + 1;
      let le = t.content.indexOf('\n', i);
      if (le === -1) le = t.content.length;
      out.push({ label: t.name, detail: t.content.slice(ls, le).trim().slice(0, 100), run: () => openAt(t.id, i, i + q.length) });
      from = le + 1;
    }
  }
  return out;
}

const openPaletteNow = () => openPalette({ commands: paletteCommands, searchText: paletteSearch });
els.paletteBtn.addEventListener('click', openPaletteNow);

// ---------- Ações de texto (agem sobre o painel em foco) ----------
els.copyCleanBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(cleanFormatting(getFocusedEditor().value));
    showToast('Texto limpo copiado para a área de transferência!');
  } catch (_) {
    showToast('⚠️ Não foi possível copiar. Verifique a permissão da área de transferência.');
  }
});

els.cleanFormattingBtn.addEventListener('click', () => {
  const editor = getFocusedEditor();
  const cleaned = cleanFormatting(editor.value);
  if (cleaned === editor.value) return showToast('O texto já está limpo.');
  pushContentUndo(tabFor(editor), 'formatar');
  setEditorText(cleaned, editor);
  showToast('Formatação limpa!', true);
});

// ---------- Extrair dados (telefones, e-mails, links, CPF/CNPJ, valores, datas) ----------
function listExtract(id) {
  const ex = extractorById(id);
  const editor = getFocusedEditor();
  const values = uniqueValues(editor.value, id);
  if (!values.length) return showToast(`Nenhum ${ex.singular} encontrado.`);

  const { text, replaced } = upsertBlock(editor.value, id, values);
  if (text === editor.value) return showToast(`A lista de ${ex.plural} já está atualizada.`);

  pushContentUndo(tabFor(editor), 'extrair');
  setEditorText(text, editor);
  showToast(replaced ? `Lista de ${ex.plural} atualizada!` : `Lista de ${ex.plural} criada no fim do quadro!`, true);
}

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch (_) {
    showToast('⚠️ Não foi possível copiar. Verifique a permissão da área de transferência.');
  }
}

function copyExtract(id) {
  const ex = extractorById(id);
  const values = uniqueValues(getFocusedEditor().value, id);
  if (!values.length) return showToast(`Nenhum ${ex.singular} encontrado.`);
  copyText(values.join('\n'), `Copiado: ${values.length} ${values.length === 1 ? ex.singular : ex.plural}.`);
}

function toggleHighlight(id) {
  const ex = extractorById(id);
  const on = new Set(getState().prefs.highlight);
  if (on.has(id)) on.delete(id); else on.add(id);
  setPrefs({ highlight: EXTRACTORS.map((e) => e.id).filter((x) => on.has(x)) });
  showToast(on.has(id) ? `Destacando ${ex.plural} no texto.` : `Destaque de ${ex.plural} desligado.`);
}

function clearBoard() {
  const editor = getFocusedEditor();
  if (!editor.value) return;
  pushContentUndo(tabFor(editor), 'limpar');
  setEditorText('', editor);
  showToast('Quadro limpo!', true);
}
els.clearBoardBtn.addEventListener('click', clearBoard);

// ---------- Barra lateral, divisão e lixeira ----------
els.newBoardBtn.addEventListener('click', () => newBoard());
els.splitBtn.addEventListener('click', () => toggleSplit());
els.closeSplitBtn.addEventListener('click', () => toggleSplit());
els.sideSelect.addEventListener('change', () => {
  getState().prefs.splitId = els.sideSelect.value;
  renderBoardList();
  syncEditors();
  updateStats();
  save();
});

els.trashBtn.addEventListener('click', () => {
  openTrash(trashedTabs, {
    onRestore: (id) => {
      const t = restoreTab(id);
      if (!t) return;
      getState().activeId = id;
      renderBoardList();
      syncEditors();
      updateStats();
      save();
      showToast(`Quadro “${t.name}” restaurado.`);
    },
    onPurge: (id) => {
      purgeTab(id);
      deleteSnapshots(id);
      setTrashCount(trashedTabs().length);
      save();
    },
    onEmpty: () => {
      const items = trashedTabs();
      if (!items.length || !confirm(`Excluir definitivamente ${items.length} quadro(s)? Isso não pode ser desfeito.`)) return false;
      items.forEach((t) => { purgeTab(t.id); deleteSnapshots(t.id); });
      setTrashCount(0);
      save();
      return true;
    }
  });
});

// ---------- Aparência ----------
function setPrefs(patch) {
  const s = getState();
  s.prefs = { ...s.prefs, ...patch };
  applyPrefs(s.prefs);
  highlighter.refresh();
  save();
}

const setFontSize = (n) => setPrefs({ fontSize: Math.min(Math.max(n, FONT_SIZE_MIN), FONT_SIZE_MAX) });

els.prefsBtn.addEventListener('click', () => togglePrefsPanel());
els.sidebarToggleBtn.addEventListener('click', () => setPrefs({ sidebar: !getState().prefs.sidebar }));
els.fontDecBtn.addEventListener('click', () => setFontSize(getState().prefs.fontSize - 1));
els.fontIncBtn.addEventListener('click', () => setFontSize(getState().prefs.fontSize + 1));
els.readingWidth.addEventListener('change', (e) => setPrefs({ narrow: e.target.checked }));
els.pasteClean.addEventListener('change', (e) => setPrefs({ pasteClean: e.target.checked }));

document.querySelectorAll('input[name="font"]').forEach((r) =>
  r.addEventListener('change', () => r.checked && setPrefs({ font: r.value })));

document.querySelectorAll('input[name="theme"]').forEach((r) =>
  r.addEventListener('change', () => {
    if (!r.checked) return;
    getState().theme = r.value;
    applyTheme(r.value);
    save();
  }));

onSystemThemeChange(() => {
  if (getState().theme === 'auto') applyTheme('auto');
});

window.addEventListener('online', () => setOnline(true));
window.addEventListener('offline', () => setOnline(false));
setOnline(navigator.onLine);

// ---------- Backup ----------
els.exportBtn.addEventListener('click', () => {
  try {
    exportBackup(getState());
    showToast('Backup dos quadros salvo com sucesso!');
  } catch (_) {
    showToast('⚠️ Erro ao gerar o backup dos quadros.');
  }
});

els.importBtn.addEventListener('click', () => els.fileImportInput.click());

els.fileImportInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const parsed = await readBackupFile(file);
  els.fileImportInput.value = ''; // permite escolher o mesmo arquivo de novo

  if (!parsed) return showToast('⚠️ O arquivo selecionado não contém um backup válido do Scriba.');
  const imported = parsed.state;
  const count = imported.tabs.filter((t) => !t.deletedAt).length;
  const ok = confirm(
    `Restaurar este backup (${count} quadros)?\n\n` +
    'Todo o conteúdo atual será substituído. Uma cópia do estado atual fica guardada automaticamente.'
  );
  if (!ok) return;

  const current = getState();
  await savePreviousState(current);
  const now = Date.now();
  imported.tabs.forEach(touch); // o backup restaurado vence em outras janelas abertas
  // Quadros que não estão no backup viram "excluídos de vez", para sumirem também das outras janelas
  const keep = new Set(imported.tabs.map((t) => t.id));
  current.tabs.filter((t) => !keep.has(t.id) && !t.purged).forEach((t) => {
    imported.tabs.push({ ...t, content: '', purged: true, deletedAt: t.deletedAt || now, updatedAt: now + 1 });
  });
  imported.orderAt = now + 1;
  // Backups antigos não têm snippets: mantém os atuais. Os do backup passam a valer em todas as janelas.
  if (parsed.hasSnippets) imported.snippets.forEach((sn) => { sn.updatedAt = Math.max(sn.updatedAt, now) + 1; });
  else imported.snippets = current.snippets;
  imported.theme = current.theme;
  imported.prefs = { ...current.prefs, splitId: null };
  setState(imported);
  undoStack.length = 0;
  renderAll();
  save();
  showToast('✅ Quadros restaurados com sucesso!');
});

// ---------- Atalhos ----------
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const inField = e.target.matches?.('input, select');
  const dialogOpen = !!document.querySelector('dialog[open]');

  if (mod && !e.shiftKey && !e.altKey && e.code === 'KeyK') {
    e.preventDefault();
    if (!document.getElementById('paletteDialog').open) openPaletteNow();
  } else if (mod && !e.shiftKey && !e.altKey && (e.code === 'KeyF' || e.code === 'KeyH') && !dialogOpen) {
    e.preventDefault();
    find.open({ replace: e.code === 'KeyH' });
  } else if (mod && e.shiftKey && e.code === 'KeyV') {
    forceCleanPaste = true; // o navegador cola como texto puro; aqui também limpamos
    setTimeout(() => { forceCleanPaste = false; }, 800);
  } else if (mod && e.shiftKey && e.code === 'KeyC') {
    e.preventDefault();
    els.copyCleanBtn.click();
  } else if (mod && e.shiftKey && e.key === 'Backspace') {
    e.preventDefault();
    clearBoard();
  } else if (mod && !e.shiftKey && !e.altKey && e.code === 'KeyB') {
    e.preventDefault();
    els.sidebarToggleBtn.click();
  } else if (mod && !e.shiftKey && !e.altKey && e.code === 'Backslash') {
    e.preventDefault();
    toggleSplit();
  } else if (e.altKey && !mod && !e.shiftKey && e.code === 'KeyN') {
    e.preventDefault();
    newBoard();
  } else if (e.altKey && !mod && !e.shiftKey && /^Digit[1-9]$/.test(e.code)) {
    const tab = visibleTabs()[Number(e.code.slice(5)) - 1];
    if (tab) {
      e.preventDefault();
      switchTab(tab.id);
    }
  } else if (e.key === 'F2' && !inField) {
    e.preventDefault();
    renameTab(getState().activeId);
  } else if (mod && [els.editor, els.editor2].includes(document.activeElement) && !e.altKey) {
    // Zoom do texto só dentro do editor (fora dele vale o zoom do navegador)
    const size = getState().prefs.fontSize;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); setFontSize(size + 1); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); setFontSize(size - 1); }
    else if (e.key === '0') { e.preventDefault(); setFontSize(16); }
  }
});

// Expõe estatísticas de gravação para depuração e testes
window.__scriba = { stats: () => store.stats(), flush: () => store.flush() };

renderAll();
setSaveState('saved');
