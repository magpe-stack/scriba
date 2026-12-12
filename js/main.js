import { tr, dateLocale, setLang, lang, translateDom } from './i18n.js';
// Ponto de entrada: liga estado, armazenamento e interface.
import {
  cleanFormatting,
  TRANSFORMS,
  applyTransform,
  cleanPasted,
  toggleTaskLine,
  continueList,
  fold
} from './text.js';
import {
  MAX_TAB_NAME,
  FONT_SIZE_MIN,
  FONT_SIZE_MAX,
  createDefaultState,
  getState,
  setState,
  activeTab,
  splitTab,
  tabById,
  visibleTabs,
  trashedTabs,
  visibleSnippets,
  touch,
  mergeStates,
  addTab,
  duplicateTab,
  removeTab,
  restoreTab,
  purgeTab,
  moveTab,
  setPinned,
  setColor,
  setExpiry,
  expiredTabs
} from './state.js';
import {
  loadStoredState,
  createStore,
  savePreviousState,
  requestPersistence,
  addSnapshot,
  listSnapshots,
  deleteSnapshots
} from './storage.js';
import { exportBackup, readBackupFile } from './backup.js';
import * as privacy from './privacy.js';
import { exportBoard, readTextFile, boardNameFromFile, initDrop } from './files.js';
import * as autobackup from './autobackup.js';
import {
  els,
  applyTheme,
  applyPrefs,
  onSystemThemeChange,
  togglePrefsPanel,
  renderBoards,
  renderSplit,
  beginRename,
  setPreview,
  setTrashCount,
  boardElement,
  getFocusedEditor,
  updateStats,
  updateCursor,
  setSaveState,
  setOnline,
  showToast,
  hideToast,
  setEditorText,
  replaceRange,
  revealSelection,
  previewOf
} from './ui.js';
import { openBoardMenu, openTrash, openHistory } from './panels.js';
import { initFind } from './find.js';
import { initHighlight } from './highlight.js';
import { initExtractUI } from './extract-ui.js';
import { EXTRACTORS, extractorById, uniqueValues, upsertBlock } from './extract.js';
import { openPalette } from './palette.js';
import { updateSlash, handleSlashKey, closeSlash, insertSnippet, openSnippets } from './snippets.js';

translateDom(); // idioma do HTML estático

// ---------- Service Worker (PWA) ----------
// Registrado antes de qualquer await: o evento "load" pode passar enquanto o estado carrega.
let swRegistration = null;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Só recarrega quando o usuário pediu a atualização (a primeira instalação também troca o controlador)
    if (!globalThis.__scribaUpdating) return;
    globalThis.__scribaUpdating = false;
    location.reload();
  });
  navigator.serviceWorker
    .register('sw.js')
    .then((reg) => {
      swRegistration = reg;
      const announce = () => {
        if (reg.waiting && navigator.serviceWorker.controller) globalThis.__scribaUpdateReady?.();
      };
      announce();
      reg.addEventListener('updatefound', () => {
        reg.installing?.addEventListener('statechange', () => {
          if (reg.installing?.state === 'installed' || reg.waiting) announce();
        });
      });
      navigator.serviceWorker.ready.then(() => globalThis.__scribaOfflineReady?.());
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
      setInterval(() => reg.update().catch(() => {}), globalThis.__SCRIBA_SW_CHECK_MS ?? 60 * 60 * 1000);
    })
    .catch((err) => console.log('Falha ao registrar ServiceWorker:', err));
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
    showToast(tr('⚠️ Não foi possível salvar (armazenamento cheio ou bloqueado). Faça um backup!'));
  },
  onSaved: () => {
    setSaveState('saved');
    autobackup.notify();
  },
  onRemoteChange: handleRemoteChange,
  serialize: privacy.serializeState,
  serializeSync: privacy.serializeSync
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
  renderLocks();
}

// ---------- Quadros com senha: tela de bloqueio em cada painel ----------
const panes = () => [
  { editor: els.editor, tab: activeTab() },
  { editor: els.editor2, tab: splitTab() }
];

function buildLockScreen(tab, editor) {
  const box = document.createElement('div');
  box.className = 'lock-screen';
  box.dataset.id = tab.id;
  box.innerHTML =
    '<svg class="lock-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const h = document.createElement('h3');
  h.textContent = tr('Quadro protegido');
  const p = document.createElement('p');
  p.textContent = tr('Digite a senha para abrir “{name}”.', { name: tab.name });
  const form = document.createElement('form');
  form.className = 'lock-form';
  const input = document.createElement('input');
  input.type = 'password';
  input.placeholder = tr('Senha');
  input.autocomplete = 'off';
  input.setAttribute('aria-label', tr('Senha do quadro {name}', { name: tab.name }));
  const btn = document.createElement('button');
  btn.type = 'submit';
  btn.textContent = tr('Abrir');
  form.append(input, btn);
  const err = document.createElement('p');
  err.className = 'form-error';
  err.setAttribute('role', 'alert');
  err.hidden = true;
  box.append(h, p, form, err);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!input.value) return;
    btn.disabled = true;
    const ok = await privacy.unlock(tab, input.value);
    btn.disabled = false;
    if (!ok) {
      err.textContent = tr('Senha incorreta.');
      err.hidden = false;
      input.select();
      return;
    }
    noteActivity();
    editor.value = tab.content;
    renderLocks();
    renderBoardList();
    updateStats();
    highlighter.refresh();
    editor.focus();
  });
  return box;
}

function renderLocks() {
  for (const { editor, tab } of panes()) {
    const body = editor.parentElement;
    const locked = !!tab && privacy.isLockedView(tab);
    body.classList.toggle('is-locked', locked);
    editor.readOnly = locked;
    let box = body.querySelector('.lock-screen');
    if (box && (!locked || box.dataset.id !== tab.id)) {
      box.remove();
      box = null;
    }
    if (locked && !box) body.append(buildLockScreen(tab, editor));
  }
}

// Foca o painel principal: se estiver bloqueado, o campo da senha
function focusMain() {
  const input = els.editor.parentElement.querySelector('.lock-screen input');
  (input || els.editor).focus();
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
  if (focusEditor) focusMain();
}

function newBoard({ name, content } = {}) {
  const tab = addTab({ name, content });
  if (!tab) return showToast(tr('Limite de quadros atingido.'));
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
  showToast(tr('Quadro “{name}” movido para a lixeira.', { name }), true);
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
  openBoardMenu(
    pos,
    { tab, index, count: visible.length, split: splitTab()?.id === id },
    {
      rename: () => renameTab(id),
      pin: () => {
        setPinned(id, !tab.pinned);
        renderBoardList();
        save();
      },
      duplicate: () => {
        const copy = duplicateTab(id);
        if (copy) switchTab(copy.id);
        save();
      },
      openBeside: () =>
        splitTab()?.id === id ? toggleSplit() : id === getState().activeId ? toggleSplit() : toggleSplit(id),
      move: (dir) => moveBoard(id, index + dir),
      color: (c) => {
        setColor(id, c);
        renderBoardList();
        save();
      },
      privacy: () => openPrivacy(id),
      exportTxt: () => exportOne(id, 'txt'),
      exportMd: () => exportOne(id, 'md'),
      remove: () => deleteBoard(id)
    }
  );
}

const boardHandlers = {
  onSwitch: switchTab,
  onRename: renameTab,
  onDelete: deleteBoard,
  onMove: moveBoard,
  onMenu: showBoardMenu
};

// ---------- Outra janela alterou os dados ----------
async function handleRemoteChange(remote) {
  const merged = mergeStates(getState(), remote);
  const before = [els.editor.value, els.editor2.value];
  setState(merged);
  sanitizeSplit();
  await reconcileKeys();

  const after = [activeTab().content, splitTab()?.content ?? ''];
  const changed = after[0] !== before[0] || after[1] !== before[1];
  if (changed) {
    [
      [els.editor, after[0]],
      [els.editor2, after[1]]
    ].forEach(([ed, text]) => {
      if (ed.value === text) return;
      const { selectionStart, selectionEnd } = ed;
      ed.value = text;
      ed.setSelectionRange(Math.min(selectionStart, text.length), Math.min(selectionEnd, text.length));
    });
    updateStats();
    showToast(tr('Quadro atualizado a partir de outra janela.'));
  }
  renderLocks();
  find?.refresh();
  highlighter.refresh();
  // Não interrompe quem está renomeando um quadro
  if (!els.tabsBar.querySelector('input')) renderBoardList();
  else setTrashCount(trashedTabs().length);
}

// Depois de trocar os dados (outra janela, backup): alinha as chaves em memória com os quadros
async function reconcileKeys({ all = false } = {}) {
  for (const t of getState().tabs) {
    const remote = t.__remote;
    delete t.__remote;
    if (!privacy.hasKey(t.id)) continue;
    if (!t.locked)
      privacy.removeLock(t); // a senha foi removida em outra janela
    else if (remote || all) await privacy.refreshFromCipher(t);
  }
}

// ---------- Desfazer e versões ----------
function pushUndo(fn) {
  undoStack.push(fn);
  if (undoStack.length > MAX_UNDO) undoStack.shift();
}

// Guarda o texto atual do quadro para poder voltar (Desfazer) e como versão no histórico
function pushContentUndo(tab, reason) {
  const { id, content } = tab;
  if (!tab.locked) addSnapshot(id, content, reason);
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
  if (!tab || tab.locked || !tab.content.trim()) return;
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
  if (tab.locked) return showToast(tr('Quadros com senha não guardam versões anteriores.'));
  const editor = editorFor(tab);
  openHistory(tab.name, await listSnapshots(tab.id), {
    onRestore: (snap) => {
      if (snap.content === tab.content) return showToast(tr('Esta já é a versão atual.'));
      pushContentUndo(tab, 'restaurar');
      tab.content = snap.content;
      touch(tab);
      editor.value = snap.content;
      setPreview(tab.id, snap.content);
      updateStats();
      save();
      showToast(tr('Versão restaurada.'), true);
    }
  });
});

// ---------- Editores ----------
function onEditorInput(editor) {
  const tab = tabFor(editor);
  if (!tab || privacy.isLockedView(tab)) return;
  noteActivity();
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
  if (ed) {
    updateCursor();
    updateSlash(ed);
  }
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
  if (out === src) return showToast(tr('Nada para alterar.'));
  pushContentUndo(tabFor(editor), 'transformar');
  replaceRange(editor, a, b, out, { select: hasSel });
  showToast(hasSel ? tr('{label} na seleção.', { label }) : `${label}.`, true);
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
    { label: tr('Novo quadro'), hint: 'Alt+N', keys: tr('criar adicionar'), run: () => newBoard() },
    {
      label: tr('Dividir a tela em dois quadros'),
      hint: 'Ctrl+\\',
      keys: tr('lado a lado painel'),
      run: () => toggleSplit()
    },
    {
      label: tr('Localizar e substituir'),
      hint: 'Ctrl+F',
      keys: tr('buscar procurar trocar regex'),
      run: () => find.open({ replace: true })
    },
    { label: tr('Copiar texto limpo'), hint: 'Ctrl+Shift+C', run: () => els.copyCleanBtn.click() },
    { label: tr('Limpar formatação'), run: () => els.cleanFormattingBtn.click() },
    { label: tr('Limpar quadro'), hint: 'Ctrl+Shift+Backspace', keys: 'apagar', run: () => clearBoard() },
    {
      label: tr('Alternar item de tarefa'),
      hint: 'Ctrl+Enter',
      keys: tr('checklist caixa marcar lista'),
      run: () => toggleTask(getFocusedEditor())
    },
    { label: tr('Versões anteriores do quadro'), keys: tr('historico restaurar'), run: () => els.historyBtn.click() },
    { label: tr('Abrir a lixeira'), run: () => els.trashBtn.click() },
    { label: tr('Gerenciar snippets'), keys: tr('atalhos de texto modelos'), run: () => openSnippets(save) },
    { label: tr('Salvar backup no computador'), keys: 'exportar', run: () => els.exportBtn.click() },
    { label: tr('Carregar backup'), keys: tr('importar restaurar'), run: () => els.importBtn.click() },
    {
      label: tr('Privacidade do quadro…'),
      keys: tr('senha proteger cifrar limpeza automatica expirar'),
      run: () => openPrivacy(getState().activeId)
    },
    { label: tr('Bloquear quadro agora'), keys: tr('senha trancar'), run: () => lockBoard(activeTab()) },
    {
      label: tr('Exportar quadro como .txt'),
      keys: tr('salvar arquivo texto'),
      run: () => exportOne(getState().activeId, 'txt')
    },
    {
      label: tr('Exportar quadro como .md'),
      keys: tr('salvar arquivo markdown'),
      run: () => exportOne(getState().activeId, 'md')
    },
    {
      label: tr('Importar arquivo de texto…'),
      keys: tr('abrir arquivo txt md'),
      run: () => els.textImportInput.click()
    },
    { label: tr('Instalar o Scriba como aplicativo'), keys: tr('pwa desktop atalho'), run: installApp },
    {
      label: tr('Backup automático em pasta…'),
      keys: tr('pasta copia seguranca'),
      run: () => els.autoBackupBtn.click()
    },
    {
      label: tr('Mostrar ou ocultar a lista de quadros'),
      hint: 'Ctrl+B',
      keys: tr('barra lateral'),
      run: () => els.sidebarToggleBtn.click()
    },
    {
      label: tr('Abrir aparência'),
      keys: tr('tema fonte tamanho'),
      run: () => {
        togglePrefsPanel(true);
        els.prefsBtn.focus();
      }
    },
    ...[
      ['auto', tr('automático (segue o sistema)')],
      ['light', tr('claro')],
      ['dark', tr('escuro')]
    ].map(([v, n]) => ({
      label: tr('Tema {name}', { name: n }),
      keys: tr('aparencia cor'),
      run: () => document.querySelector(`input[name="theme"][value="${v}"]`).click()
    }))
  ];
  const extractors = EXTRACTORS.flatMap((ex) => [
    {
      label: tr('Destacar {x} no texto', { x: tr(ex.plural) }),
      keys: tr('marcar realcar extrair'),
      run: () => toggleHighlight(ex.id)
    },
    {
      label: tr('Listar {x} no fim do quadro', { x: tr(ex.plural) }),
      keys: tr('extrair'),
      run: () => listExtract(ex.id)
    },
    { label: tr('Copiar {x} do quadro', { x: tr(ex.plural) }), keys: tr('extrair'), run: () => copyExtract(ex.id) }
  ]);
  const texts = TRANSFORMS.map((t) => ({
    label: tr('Texto: {name}', { name: t.label }),
    keys: tr('transformar converter'),
    run: () => applyTextTransform(t.id, t.label)
  }));
  const snippets = visibleSnippets().map((sn) => ({
    label: tr('Inserir snippet /{name}', { name: sn.trigger }),
    keys: sn.text,
    run: () => insertSnippet(getFocusedEditor(), sn)
  }));
  return [...base, ...extractors, ...texts, ...snippets];
}

function paletteSearch(query) {
  const q = fold(query.trim());
  const boards = visibleTabs();
  if (!q)
    return boards.map((t) => ({
      label: t.name,
      detail: t.locked ? tr('Protegido por senha') : previewOf(t.content) || tr('Vazio'),
      run: () => switchTab(t.id)
    }));

  const out = [];
  for (const t of boards) {
    if (fold(t.name).includes(q))
      out.push({
        label: t.name,
        detail: t.locked ? tr('Protegido por senha') : previewOf(t.content) || tr('Vazio'),
        run: () => switchTab(t.id)
      });
    const folded = fold(t.content);
    let from = 0;
    for (let n = 0; n < 3 && out.length < 40; n++) {
      const i = folded.indexOf(q, from);
      if (i === -1) break;
      const ls = t.content.lastIndexOf('\n', i - 1) + 1;
      let le = t.content.indexOf('\n', i);
      if (le === -1) le = t.content.length;
      out.push({
        label: t.name,
        detail: t.content.slice(ls, le).trim().slice(0, 100),
        run: () => openAt(t.id, i, i + q.length)
      });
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
    showToast(tr('Texto limpo copiado para a área de transferência!'));
  } catch (_) {
    showToast(tr('⚠️ Não foi possível copiar. Verifique a permissão da área de transferência.'));
  }
});

els.cleanFormattingBtn.addEventListener('click', () => {
  const editor = getFocusedEditor();
  const cleaned = cleanFormatting(editor.value);
  if (cleaned === editor.value) return showToast(tr('O texto já está limpo.'));
  pushContentUndo(tabFor(editor), 'formatar');
  setEditorText(cleaned, editor);
  showToast(tr('Formatação limpa!'), true);
});

// ---------- Extrair dados (telefones, e-mails, links, CPF/CNPJ, valores, datas) ----------
function listExtract(id) {
  const ex = extractorById(id);
  const editor = getFocusedEditor();
  const values = uniqueValues(editor.value, id);
  if (!values.length) return showToast(tr('Nenhum {x} encontrado.', { x: tr(ex.singular) }));

  const { text, replaced } = upsertBlock(editor.value, id, values);
  if (text === editor.value) return showToast(tr('A lista de {x} já está atualizada.', { x: tr(ex.plural) }));

  pushContentUndo(tabFor(editor), 'extrair');
  setEditorText(text, editor);
  showToast(
    replaced
      ? tr('Lista de {x} atualizada!', { x: tr(ex.plural) })
      : tr('Lista de {x} criada no fim do quadro!', { x: tr(ex.plural) }),
    true
  );
}

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch (_) {
    showToast(tr('⚠️ Não foi possível copiar. Verifique a permissão da área de transferência.'));
  }
}

function copyExtract(id) {
  const ex = extractorById(id);
  const values = uniqueValues(getFocusedEditor().value, id);
  if (!values.length) return showToast(tr('Nenhum {x} encontrado.', { x: tr(ex.singular) }));
  copyText(
    values.join('\n'),
    tr('Copiado: {n} {x}.', { n: values.length, x: tr(values.length === 1 ? ex.singular : ex.plural) })
  );
}

function toggleHighlight(id) {
  const ex = extractorById(id);
  const on = new Set(getState().prefs.highlight);
  if (on.has(id)) on.delete(id);
  else on.add(id);
  setPrefs({ highlight: EXTRACTORS.map((e) => e.id).filter((x) => on.has(x)) });
  showToast(
    on.has(id)
      ? tr('Destacando {x} no texto.', { x: tr(ex.plural) })
      : tr('Destaque de {x} desligado.', { x: tr(ex.plural) })
  );
}

function clearBoard() {
  const editor = getFocusedEditor();
  if (!editor.value) return;
  pushContentUndo(tabFor(editor), 'limpar');
  setEditorText('', editor);
  showToast(tr('Quadro limpo!'), true);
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
      showToast(tr('Quadro “{name}” restaurado.', { name: t.name }));
    },
    onPurge: (id) => {
      purgeTab(id);
      deleteSnapshots(id);
      setTrashCount(trashedTabs().length);
      save();
    },
    onEmpty: () => {
      const items = trashedTabs();
      if (
        !items.length ||
        !confirm(tr('Excluir definitivamente {n} quadro(s)? Isso não pode ser desfeito.', { n: items.length }))
      )
        return false;
      items.forEach((t) => {
        purgeTab(t.id);
        deleteSnapshots(t.id);
      });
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

document.querySelectorAll('input[name="lang"]').forEach((r) => {
  r.checked = r.value === lang;
  r.addEventListener('change', async () => {
    if (!r.checked || r.value === lang) return;
    await store.flush();
    setLang(r.value);
    location.reload();
  });
});

document
  .querySelectorAll('input[name="font"]')
  .forEach((r) => r.addEventListener('change', () => r.checked && setPrefs({ font: r.value })));

document.querySelectorAll('input[name="theme"]').forEach((r) =>
  r.addEventListener('change', () => {
    if (!r.checked) return;
    getState().theme = r.value;
    applyTheme(r.value);
    save();
  })
);

onSystemThemeChange(() => {
  if (getState().theme === 'auto') applyTheme('auto');
});

window.addEventListener('online', () => setOnline(true));
window.addEventListener('offline', () => setOnline(false));
setOnline(navigator.onLine);

// ---------- Backup ----------
els.exportBtn.addEventListener('click', async () => {
  try {
    exportBackup(await privacy.serializeState(getState()));
    showToast(tr('Backup dos quadros salvo com sucesso!'));
  } catch (_) {
    showToast(tr('⚠️ Erro ao gerar o backup dos quadros.'));
  }
});

els.importBtn.addEventListener('click', () => els.fileImportInput.click());

els.fileImportInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  els.fileImportInput.value = '';
  if (file) importBackupFile(file);
});

async function importBackupFile(file) {
  const parsed = await readBackupFile(file);
  if (!parsed) return showToast(tr('⚠️ O arquivo selecionado não contém um backup válido do Scriba.'));
  const imported = parsed.state;
  const count = imported.tabs.filter((t) => !t.deletedAt).length;
  const ok = confirm(
    tr('Restaurar este backup ({n} quadros)?', { n: count }) +
      '\n\n' +
      tr('Todo o conteúdo atual será substituído. Uma cópia do estado atual fica guardada automaticamente.')
  );
  if (!ok) return;

  const current = getState();
  await savePreviousState(await privacy.serializeState(current));
  const now = Date.now();
  imported.tabs.forEach(touch); // o backup restaurado vence em outras janelas abertas
  // Quadros que não estão no backup viram "excluídos de vez", para sumirem também das outras janelas
  const keep = new Set(imported.tabs.map((t) => t.id));
  current.tabs
    .filter((t) => !keep.has(t.id) && !t.purged)
    .forEach((t) => {
      imported.tabs.push({
        ...t,
        content: '',
        locked: false,
        cipher: null,
        purged: true,
        deletedAt: t.deletedAt || now,
        updatedAt: now + 1
      });
    });
  imported.orderAt = now + 1;
  // Backups antigos não têm snippets: mantém os atuais. Os do backup passam a valer em todas as janelas.
  if (parsed.hasSnippets)
    imported.snippets.forEach((sn) => {
      sn.updatedAt = Math.max(sn.updatedAt, now) + 1;
    });
  else imported.snippets = current.snippets;
  imported.theme = current.theme;
  imported.prefs = { ...current.prefs, splitId: null };
  setState(imported);
  undoStack.length = 0;
  await reconcileKeys({ all: true });
  renderAll();
  save();
  showToast(tr('✅ Quadros restaurados com sucesso!'));
}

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
    setTimeout(() => {
      forceCleanPaste = false;
    }, 800);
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
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      setFontSize(size + 1);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      setFontSize(size - 1);
    } else if (e.key === '0') {
      e.preventDefault();
      setFontSize(16);
    }
  }
});

// ---------- Exportar quadro e importar arquivos de texto ----------
function exportOne(id, kind) {
  const tab = tabById(id);
  if (!tab) return;
  if (privacy.isLockedView(tab)) return showToast(tr('Abra o quadro com a senha antes de exportar.'));
  showToast(tr('Quadro salvo como {name}.', { name: exportBoard(tab, kind) }));
}

async function importTextFiles(files, { into } = {}) {
  let made = 0;
  for (const file of files) {
    const r = await readTextFile(file);
    if (r.error) {
      showToast(`⚠️ ${r.error}`);
      continue;
    }
    if (into) {
      const tab = tabFor(into);
      if (!tab || privacy.isLockedView(tab)) continue;
      const pos = into.selectionStart;
      pushContentUndo(tab, 'substituir');
      into.focus();
      replaceRange(into, pos, into.selectionEnd, r.text);
      showToast(tr('Texto de “{name}” inserido.', { name: file.name }), true);
      return;
    }
    if (!newBoard({ name: boardNameFromFile(file), content: r.text })) break;
    made++;
  }
  if (made)
    showToast(
      made === 1 ? tr('Arquivo aberto em um novo quadro.') : tr('{n} arquivos abertos em novos quadros.', { n: made })
    );
}

els.textImportInput.addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  await importTextFiles(files);
});

initDrop({
  onInsert: (editor, file) => importTextFiles([file], { into: editor }),
  onBoards: (files) => importTextFiles(files),
  onBackup: (file) => importBackupFile(file)
});

// ---------- Privacidade: senha, bloqueio automático e limpeza automática ----------
const LOCK_MS = globalThis.__SCRIBA_LOCK_MS ?? 10 * 60 * 1000;
let lastActivity = Date.now();
function noteActivity() {
  lastActivity = Date.now();
}
['keydown', 'pointerdown'].forEach((t) => document.addEventListener(t, noteActivity, true));

async function lockBoard(tab, { onlyIfIdle = false } = {}) {
  if (!tab || !tab.locked || !privacy.hasKey(tab.id)) return false;
  const started = lastActivity;
  await store.flush();
  await privacy.serializeState(getState()); // deixa o texto cifrado atualizado antes de esquecer a chave
  if (onlyIfIdle && lastActivity !== started) return false;
  const t = tabById(tab.id);
  if (!t) return false;
  privacy.lockNow(t);
  undoStack.length = 0;
  lastAuto.delete(t.id);
  syncEditors();
  updateStats();
  renderBoardList();
  focusMain();
  return true;
}

async function lockIdle() {
  if (Date.now() - lastActivity < LOCK_MS) return;
  let any = false;
  for (const id of privacy.unlockedIds()) {
    if (await lockBoard(tabById(id), { onlyIfIdle: true })) any = true;
  }
  if (any) showToast(tr('Quadros com senha bloqueados por inatividade.'));
}
setInterval(lockIdle, Math.min(15000, Math.max(200, LOCK_MS / 2)));

const priv = {
  dialog: document.getElementById('privacyDialog'),
  form: document.getElementById('privForm'),
  id: null
};
const pv = (id) => document.getElementById(id);

function renderPrivacy() {
  const tab = tabById(priv.id);
  if (!tab) return;
  pv('privBoard').textContent = tr('Quadro “{name}”.', { name: tab.name });
  pv('privState').textContent = tab.locked
    ? tr('Este quadro está protegido por senha.')
    : tr('Este quadro não tem senha.');
  pv('privSave').textContent = tab.locked ? tr('Trocar senha') : tr('Definir senha');
  pv('privLockNow').hidden = !tab.locked;
  pv('privRemove').hidden = !tab.locked;
  pv('privNew').value = '';
  pv('privConfirm').value = '';
  pv('privError').hidden = true;
  const left = tab.expiresAt ? tab.expiresAt - Date.now() : 0;
  document.querySelectorAll('input[name="expiry"]').forEach((r) => {
    r.checked = r.value === '0' && !left;
  });
  pv('privExpiryNote').textContent =
    left > 0
      ? tr('O texto será apagado em {when}, sem lixeira e sem versões anteriores.', {
          when:
            left < 3600000
              ? tr('{n} min', { n: Math.max(1, Math.round(left / 60000)) })
              : left < 86400000 * 2
                ? tr('{n} h', { n: Math.round(left / 3600000) })
                : tr('{n} dias', { n: Math.round(left / 86400000) })
        })
      : tr('O texto do quadro é apagado depois desse prazo, sem lixeira e sem versões anteriores.');
}

function openPrivacy(id) {
  const tab = tabById(id);
  if (!tab) return;
  if (privacy.isLockedView(tab)) return showToast(tr('Abra o quadro com a senha primeiro.'));
  priv.id = id;
  renderPrivacy();
  if (!priv.dialog.open) priv.dialog.showModal();
}

function privError(msg) {
  const e = pv('privError');
  e.textContent = msg;
  e.hidden = false;
}

priv.dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => priv.dialog.close()));
priv.dialog.addEventListener('click', (e) => {
  if (e.target === priv.dialog) priv.dialog.close();
});

priv.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const tab = tabById(priv.id);
  if (!tab) return;
  const a = pv('privNew').value;
  if (a.length < 4) return privError(tr('Use pelo menos 4 caracteres.'));
  if (a !== pv('privConfirm').value) return privError(tr('As senhas não são iguais.'));
  const wasLocked = tab.locked;
  await privacy.setPassword(tab, a);
  touch(tab);
  if (!wasLocked) {
    await deleteSnapshots(tab.id);
    undoStack.length = 0;
  }
  save();
  renderBoardList();
  renderPrivacy();
  showToast(wasLocked ? tr('Senha trocada.') : tr('Senha definida. O texto agora fica cifrado.'));
});

pv('privRemove').addEventListener('click', () => {
  const tab = tabById(priv.id);
  if (!tab || !privacy.hasKey(tab.id)) return;
  privacy.removeLock(tab);
  touch(tab);
  save();
  renderBoardList();
  renderPrivacy();
  showToast(tr('Senha removida.'));
});

pv('privLockNow').addEventListener('click', async () => {
  const tab = tabById(priv.id);
  priv.dialog.close();
  await lockBoard(tab);
});

document.querySelectorAll('input[name="expiry"]').forEach((r) =>
  r.addEventListener('change', () => {
    if (!r.checked || !tabById(priv.id)) return;
    const ms = Number(r.value);
    setExpiry(priv.id, ms ? Date.now() + ms : 0);
    save();
    renderBoardList();
    renderPrivacy();
    if (ms) document.querySelector(`input[name="expiry"][value="${r.value}"]`).checked = true;
  })
);

function runExpiry() {
  const due = expiredTabs();
  if (!due.length) return;
  for (const tab of due) {
    if (tab.locked) privacy.removeLock(tab);
    tab.content = '';
    tab.expiresAt = 0;
    touch(tab);
    deleteSnapshots(tab.id);
    lastAuto.delete(tab.id);
    showToast(tr('Quadro “{name}” limpo automaticamente.', { name: tab.name }));
  }
  undoStack.length = 0;
  syncEditors();
  updateStats();
  renderBoardList();
  save();
}
runExpiry();
setInterval(runExpiry, globalThis.__SCRIBA_EXPIRY_MS ?? 30000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') runExpiry();
});

// ---------- Backup automático em pasta ----------
const ab = { dialog: document.getElementById('backupDialog') };
const abEl = (id) => document.getElementById(id);

function renderBackupState() {
  const st = autobackup.status();
  const folderName = st.name || tr('selecionada');
  els.autoBackupBtn.dataset.state = st.state;
  const when = st.lastAt
    ? new Date(st.lastAt).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' })
    : null;
  const text = {
    unsupported: tr(
      'Este navegador não permite escolher uma pasta para o backup automático. Use Chrome ou Edge no computador, ou o botão de backup manual.'
    ),
    off: tr('Desligado. Escolha uma pasta e o Scriba salva uma cópia dos quadros sempre que algo muda.'),
    'needs-permission': tr('Pasta “{name}”. O navegador pediu uma nova autorização para continuar gravando.', {
      name: folderName
    }),
    on:
      tr('Ligado: pasta “{name}”.', { name: folderName }) +
      (when ? tr(' Último backup às {t}.', { t: when }) : tr(' Ainda sem backup nesta sessão.')),
    error: tr('Pasta “{name}”. Não foi possível gravar: {err}', { name: folderName, err: st.error })
  }[st.state];
  abEl('abStatus').textContent = text;
  abEl('abChoose').hidden = st.state === 'unsupported';
  abEl('abChoose').textContent = st.state === 'off' ? tr('Escolher pasta') : tr('Trocar pasta');
  abEl('abGrant').hidden = st.state !== 'needs-permission';
  abEl('abNow').hidden = !['on', 'error'].includes(st.state);
  abEl('abOff').hidden = ['off', 'unsupported'].includes(st.state);
}
autobackup.onChange(renderBackupState);
await autobackup.init(() => privacy.serializeState(getState()));
renderBackupState();

els.autoBackupBtn.addEventListener('click', () => {
  renderBackupState();
  if (!ab.dialog.open) ab.dialog.showModal();
});
ab.dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => ab.dialog.close()));
ab.dialog.addEventListener('click', (e) => {
  if (e.target === ab.dialog) ab.dialog.close();
});
abEl('abChoose').addEventListener('click', async () => {
  try {
    await autobackup.choose();
    await autobackup.runNow();
    showToast(tr('Backup automático ligado.'));
  } catch (err) {
    if (err?.name !== 'AbortError') showToast(tr('⚠️ Não foi possível usar essa pasta.'));
  }
});
abEl('abGrant').addEventListener('click', async () => {
  await autobackup.grant();
  await autobackup.runNow();
});
abEl('abNow').addEventListener('click', async () => {
  showToast((await autobackup.runNow()) ? tr('Backup feito na pasta.') : tr('⚠️ Não foi possível fazer o backup.'));
});
abEl('abOff').addEventListener('click', () => autobackup.disable());

// ---------- PWA: nova versão, selo offline, instalação, atalhos e arquivos abertos pelo sistema ----------
globalThis.__scribaUpdateReady = () => {
  els.updateBar.hidden = false;
};
globalThis.__scribaOfflineReady = () => {
  els.statReady.hidden = false;
};
els.updateBtn.addEventListener('click', async () => {
  await store.flush();
  globalThis.__scribaUpdating = true;
  els.updateBar.hidden = true;
  (swRegistration?.waiting || (await navigator.serviceWorker.getRegistration())?.waiting)?.postMessage('SKIP_WAITING');
});
els.updateLater.addEventListener('click', () => {
  els.updateBar.hidden = true;
});
// o registro pode ter terminado antes de este trecho rodar
if (swRegistration?.waiting && navigator.serviceWorker.controller) els.updateBar.hidden = false;
navigator.serviceWorker?.ready.then(() => {
  els.statReady.hidden = false;
});

let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
});
window.addEventListener('appinstalled', () => {
  installEvent = null;
  showToast(tr('Scriba instalado.'));
});
function installApp() {
  if (!installEvent)
    return showToast(tr('A instalação não está disponível agora. Use o menu do navegador, se ele oferecer.'));
  installEvent.prompt();
  installEvent = null;
}

// Arquivos de texto abertos com o Scriba pelo sistema operacional
if ('launchQueue' in globalThis) {
  launchQueue.setConsumer(async (params) => {
    const files = (await Promise.all((params.files || []).map((h) => h.getFile().catch(() => null)))).filter(Boolean);
    if (files.length) importTextFiles(files.slice(0, 10));
  });
}

// Atalhos do ícone do app (?action=new / ?action=search)
{
  const url = new URL(location.href);
  const action = url.searchParams.get('action');
  if (action) {
    history.replaceState(null, '', url.pathname);
    if (action === 'new') newBoard();
    else if (action === 'search') setTimeout(openPaletteNow, 0);
  }
}

// Expõe estatísticas de gravação para depuração e testes
window.__scriba = { stats: () => store.stats(), flush: () => store.flush() };

renderAll();
setSaveState('saved');
