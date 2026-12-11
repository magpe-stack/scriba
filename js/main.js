// Ponto de entrada: liga estado, armazenamento e interface.
import { cleanFormatting, splitPhoneBlock, extractPhones, buildPhoneBlock } from './text.js';
import {
  MAX_TAB_NAME, FONT_SIZE_MIN, FONT_SIZE_MAX,
  createDefaultState, getState, setState, activeTab, touch, mergeStates
} from './state.js';
import { loadStoredState, createStore, savePreviousState, requestPersistence } from './storage.js';
import { exportBackup, readBackupFile } from './backup.js';
import {
  els, applyTheme, applyPrefs, onSystemThemeChange, togglePrefsPanel,
  renderBoards, beginRename, updateStats, updateCursor, setSaveState, setOnline,
  showToast, hideToast, setEditorText
} from './ui.js';

// ---------- Service Worker (PWA) ----------
// Registrado antes de qualquer await: o evento "load" pode passar enquanto o estado carrega.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((err) => console.log('Falha ao registrar ServiceWorker:', err));
}

const MAX_HISTORY = 50;
let historyStack = []; // [{ tab, content }] para a funcionalidade de Desfazer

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

// ---------- Render ----------
const boardHandlers = { onSwitch: switchTab, onRename: renameTab };

function renderAll() {
  const s = getState();
  applyTheme(s.theme);
  applyPrefs(s.prefs);
  renderBoards(s.tabs, s.activeTabIndex, boardHandlers);
  els.editor.value = activeTab().content;
  updateStats();
  updateCursor();
}

function switchTab(index, { focusEditor = true } = {}) {
  if (index === getState().activeTabIndex) {
    if (focusEditor) els.editor.focus();
    return;
  }
  getState().activeTabIndex = index;
  els.editor.value = activeTab().content;
  renderBoards(getState().tabs, index, boardHandlers);
  updateStats();
  updateCursor();
  save();
  if (focusEditor) els.editor.focus();
}

function renameTab(index) {
  const tab = getState().tabs[index];
  beginRename(index, tab.name, (newName) => {
    if (newName && newName.trim() !== '' && newName.trim() !== tab.name) {
      tab.name = newName.trim().slice(0, MAX_TAB_NAME);
      touch(tab);
      save();
    }
    renderBoards(getState().tabs, getState().activeTabIndex, boardHandlers);
    if (document.activeElement === document.body) els.editor.focus();
  });
}

// ---------- Outra janela alterou os dados ----------
function handleRemoteChange(remote) {
  const merged = mergeStates(getState(), remote);
  const before = els.editor.value;
  setState(merged);
  const after = activeTab().content;
  if (after !== before) {
    const { selectionStart, selectionEnd } = els.editor;
    els.editor.value = after;
    els.editor.setSelectionRange(Math.min(selectionStart, after.length), Math.min(selectionEnd, after.length));
    updateStats();
    showToast('Quadro atualizado a partir de outra janela.');
  }
  // Não interrompe quem está renomeando um quadro
  if (!els.tabsBar.querySelector('input')) renderBoards(merged.tabs, merged.activeTabIndex, boardHandlers);
}

// ---------- Histórico (Desfazer por aba) ----------
function pushHistory() {
  historyStack.push({ tab: getState().activeTabIndex, content: activeTab().content });
  if (historyStack.length > MAX_HISTORY) historyStack.shift();
}

els.undoBtn.addEventListener('click', () => {
  const entry = historyStack.pop();
  const tab = entry && getState().tabs[entry.tab];
  if (!tab) return;
  tab.content = entry.content;
  touch(tab);
  getState().activeTabIndex = entry.tab;
  renderAll();
  save();
  hideToast();
  els.editor.focus();
});

// ---------- Editor ----------
els.editor.addEventListener('input', () => {
  const tab = activeTab();
  tab.content = els.editor.value;
  touch(tab);
  updateStats();
  updateCursor();
  save();
  // A prévia na lista lateral acompanha o que se digita
  const preview = els.tabsBar.children[getState().activeTabIndex]?.querySelector('.board-preview');
  if (preview) {
    const line = tab.content.split('\n').find((l) => l.trim() !== '');
    preview.textContent = line ? line.trim().slice(0, 80) : 'Vazio';
    preview.classList.toggle('is-empty', !line);
  }
});

document.addEventListener('selectionchange', () => {
  if (document.activeElement === els.editor) updateCursor();
});

// ---------- Ações ----------
els.copyCleanBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(cleanFormatting(els.editor.value));
    showToast('Texto limpo copiado para a área de transferência!');
  } catch (_) {
    showToast('⚠️ Não foi possível copiar. Verifique a permissão da área de transferência.');
  }
});

els.cleanFormattingBtn.addEventListener('click', () => {
  const cleaned = cleanFormatting(els.editor.value);
  if (cleaned === els.editor.value) return showToast('O texto já está limpo.');
  pushHistory();
  setEditorText(cleaned);
  showToast('Formatação limpa!', true);
});

els.highlightPhonesBtn.addEventListener('click', () => {
  const { body, hadBlock } = splitPhoneBlock(els.editor.value);
  const phones = extractPhones(body);
  if (phones.length === 0) return showToast('Nenhum número de telefone encontrado.');

  const next = buildPhoneBlock(body, phones);
  if (next === els.editor.value) return showToast('A lista de telefones já está atualizada.');

  pushHistory();
  setEditorText(next);
  showToast(hadBlock ? 'Lista de telefones atualizada!' : 'Telefones listados ao final do texto!', true);
});

function clearBoard() {
  if (!els.editor.value) return;
  pushHistory();
  setEditorText('');
  showToast('Quadro limpo!', true);
}
els.clearBoardBtn.addEventListener('click', clearBoard);

// ---------- Aparência ----------
function setPrefs(patch) {
  const s = getState();
  s.prefs = { ...s.prefs, ...patch };
  applyPrefs(s.prefs);
  save();
}

const setFontSize = (n) => setPrefs({ fontSize: Math.min(Math.max(n, FONT_SIZE_MIN), FONT_SIZE_MAX) });

els.prefsBtn.addEventListener('click', () => togglePrefsPanel());
els.sidebarToggleBtn.addEventListener('click', () => setPrefs({ sidebar: !getState().prefs.sidebar }));
els.fontDecBtn.addEventListener('click', () => setFontSize(getState().prefs.fontSize - 1));
els.fontIncBtn.addEventListener('click', () => setFontSize(getState().prefs.fontSize + 1));
els.readingWidth.addEventListener('change', (e) => setPrefs({ narrow: e.target.checked }));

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
  const imported = await readBackupFile(file);
  els.fileImportInput.value = ''; // permite escolher o mesmo arquivo de novo

  if (!imported) return showToast('⚠️ O arquivo selecionado não contém um backup válido do Scriba.');
  const ok = confirm(
    `Restaurar este backup (${imported.tabs.length} quadros)?\n\n` +
    'Todo o conteúdo atual será substituído. Uma cópia do estado atual fica guardada automaticamente.'
  );
  if (!ok) return;

  await savePreviousState(getState());
  imported.tabs.forEach(touch); // o backup restaurado vence em outras janelas abertas
  setState(imported);
  historyStack = [];
  renderAll();
  save();
  showToast('✅ Quadros restaurados com sucesso!');
});

// ---------- Atalhos ----------
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const inField = e.target.matches?.('input, select');

  if (mod && e.shiftKey && e.code === 'KeyC') {
    e.preventDefault();
    els.copyCleanBtn.click();
  } else if (mod && e.shiftKey && e.key === 'Backspace') {
    e.preventDefault();
    clearBoard();
  } else if (mod && !e.shiftKey && !e.altKey && e.code === 'KeyB') {
    e.preventDefault();
    els.sidebarToggleBtn.click();
  } else if (e.altKey && !mod && /^Digit[1-9]$/.test(e.code)) {
    const index = Number(e.code.slice(5)) - 1;
    if (index < getState().tabs.length) {
      e.preventDefault();
      switchTab(index);
    }
  } else if (e.key === 'F2' && !inField) {
    e.preventDefault();
    renameTab(getState().activeTabIndex);
  } else if (mod && document.activeElement === els.editor && !e.altKey) {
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
