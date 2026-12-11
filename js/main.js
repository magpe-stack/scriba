// Ponto de entrada: liga estado, armazenamento e interface.
import { cleanFormatting, splitPhoneBlock, extractPhones, buildPhoneBlock } from './text.js';
import { MAX_TAB_NAME, createDefaultState, getState, setState, activeTab, touch, mergeStates } from './state.js';
import { loadStoredState, createStore, savePreviousState, requestPersistence } from './storage.js';
import { exportBackup, readBackupFile } from './backup.js';
import { els, applyTheme, renderTabs, showToast, hideToast, setEditorText } from './ui.js';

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
  onError: () => showToast('⚠️ Não foi possível salvar (armazenamento cheio ou bloqueado). Faça um backup!'),
  onRemoteChange: handleRemoteChange
});

if (source === 'legacy' || source === 'recovered') store.schedule(); // grava no IndexedDB (migração ou recuperação)
requestPersistence();

// ---------- Render ----------
function render() {
  const s = getState();
  applyTheme(s.theme);
  renderTabs(s.tabs, s.activeTabIndex, { onSwitch: switchTab, onRename: renameTab });
  els.editor.value = activeTab().content;
}

function switchTab(index) {
  getState().activeTabIndex = index;
  els.editor.value = activeTab().content;
  renderTabs(getState().tabs, index, { onSwitch: switchTab, onRename: renameTab });
  store.schedule();
  els.editor.focus();
}

function renameTab(index) {
  const tab = getState().tabs[index];
  const newName = prompt('Digite o novo nome para o quadro:', tab.name);
  if (newName && newName.trim() !== '') {
    tab.name = newName.trim().slice(0, MAX_TAB_NAME);
    touch(tab);
    renderTabs(getState().tabs, getState().activeTabIndex, { onSwitch: switchTab, onRename: renameTab });
    store.schedule();
  }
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
    showToast('Quadro atualizado a partir de outra janela.');
  }
  renderTabs(merged.tabs, merged.activeTabIndex, { onSwitch: switchTab, onRename: renameTab });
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
  render();
  store.schedule();
  hideToast();
  els.editor.focus();
});

// ---------- Editor ----------
els.editor.addEventListener('input', () => {
  const tab = activeTab();
  tab.content = els.editor.value;
  touch(tab);
  store.schedule();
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
  showToast(hadBlock ? 'Lista de telefones atualizada!' : 'Telefones destacados ao final do texto!', true);
});

function clearBoard() {
  if (!els.editor.value) return;
  pushHistory();
  setEditorText('');
  showToast('Quadro limpo!', true);
}
els.clearBoardBtn.addEventListener('click', clearBoard);

els.themeToggleBtn.addEventListener('click', () => {
  const s = getState();
  s.theme = s.theme === 'light' ? 'dark' : 'light';
  applyTheme(s.theme);
  store.schedule();
});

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
  render();
  store.schedule();
  showToast('✅ Quadros restaurados com sucesso!');
});

// ---------- Atalhos ----------
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.shiftKey && e.code === 'KeyC') {
    e.preventDefault();
    els.copyCleanBtn.click();
  }
  if (mod && e.shiftKey && e.key === 'Backspace') {
    e.preventDefault();
    clearBoard();
  }
});

// Expõe estatísticas de gravação para depuração e testes
window.__scriba = { stats: () => store.stats(), flush: () => store.flush() };

render();
