// ---------------------------------------------------------------
// Scriba - Lousa Rápida
// ---------------------------------------------------------------
const STORAGE_KEY = 'scriba_state';
const PREV_KEY = 'scriba_state_prev'; // cópia automática antes de importar backup
const MAX_HISTORY = 50;
const MAX_TAB_NAME = 60;
const PHONE_MARKER = '--- 📞 LISTA DE TELEFONES DESTE QUADRO ---';

const DEFAULT_STATE = {
  theme: 'light',
  activeTabIndex: 0,
  tabs: [1, 2, 3, 4, 5].map((n) => ({ name: `Quadro ${n}`, content: '' }))
};

// ---------- Estado ----------

// Garante que qualquer objeto vindo do disco/backup tenha a forma esperada
function normalizeState(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tabs) || raw.tabs.length === 0) {
    return null;
  }
  const tabs = raw.tabs
    .filter((t) => t && typeof t === 'object')
    .map((t, i) => ({
      name: (typeof t.name === 'string' && t.name.trim() ? t.name.trim() : `Quadro ${i + 1}`).slice(0, MAX_TAB_NAME),
      content: typeof t.content === 'string' ? t.content : ''
    }));
  if (tabs.length === 0) return null;

  const idx = Number.isInteger(raw.activeTabIndex) ? raw.activeTabIndex : 0;
  return {
    theme: raw.theme === 'dark' ? 'dark' : 'light',
    activeTabIndex: Math.min(Math.max(idx, 0), tabs.length - 1),
    tabs
  };
}

function loadState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const state = normalizeState(JSON.parse(stored));
      if (state) return state;
    }
  } catch (err) {
    console.warn('Estado salvo ilegível, usando o padrão.', err);
  }
  return structuredClone(DEFAULT_STATE);
}

let appState = loadState();
let historyStack = []; // [{ tab, content }] para a funcionalidade de Desfazer
let toastTimeout = null;
let storageWarned = false;

// ---------- DOM ----------
const tabsBar = document.getElementById('tabsBar');
const editor = document.getElementById('editor');
const themeToggleBtn = document.getElementById('themeToggleBtn');
const copyCleanBtn = document.getElementById('copyCleanBtn');
const cleanFormattingBtn = document.getElementById('cleanFormattingBtn');
const highlightPhonesBtn = document.getElementById('highlightPhonesBtn');
const clearBoardBtn = document.getElementById('clearBoardBtn');
const exportBtn = document.getElementById('exportBtn');
const importBtn = document.getElementById('importBtn');
const fileImportInput = document.getElementById('fileImportInput');
const toast = document.getElementById('toast');
const toastMessage = document.getElementById('toastMessage');
const undoBtn = document.getElementById('undoBtn');

// Salva o estado (avisa uma vez se o armazenamento falhar)
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    storageWarned = false;
    return true;
  } catch (err) {
    if (!storageWarned) {
      storageWarned = true;
      showToast('⚠️ Não foi possível salvar (armazenamento cheio ou bloqueado). Faça um backup!');
    }
    return false;
  }
}

const activeTab = () => appState.tabs[appState.activeTabIndex];

// ---------- Tema ----------
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const themeIcon = themeToggleBtn.querySelector('.theme-icon');
  const themeText = themeToggleBtn.querySelector('.theme-text');

  if (theme === 'dark') {
    themeIcon.textContent = '☀️';
    themeText.textContent = 'Modo Claro';
  } else {
    themeIcon.textContent = '🌙';
    themeText.textContent = 'Modo Escuro';
  }
}

// ---------- Abas ----------
function renderTabs() {
  tabsBar.innerHTML = '';
  appState.tabs.forEach((tab, index) => {
    const tabEl = document.createElement('div');
    tabEl.className = `tab-item ${index === appState.activeTabIndex ? 'active' : ''}`;
    tabEl.textContent = tab.name;

    tabEl.addEventListener('click', () => switchTab(index));
    tabEl.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      renameTab(index);
    });

    tabsBar.appendChild(tabEl);
  });
}

function switchTab(index) {
  appState.activeTabIndex = index;
  editor.value = activeTab().content;
  renderTabs();
  saveState();
  editor.focus();
}

function renameTab(index) {
  const currentName = appState.tabs[index].name;
  const newName = prompt('Digite o novo nome para o quadro:', currentName);
  if (newName && newName.trim() !== '') {
    appState.tabs[index].name = newName.trim().slice(0, MAX_TAB_NAME);
    renderTabs();
    saveState();
  }
}

// ---------- Toast ----------
function showToast(msg, canUndo = false) {
  clearTimeout(toastTimeout);
  toastMessage.textContent = msg;
  undoBtn.classList.toggle('hidden', !canUndo);
  toast.classList.remove('hidden');
  // Quem pode desfazer precisa de mais tempo para reagir
  toastTimeout = setTimeout(() => toast.classList.add('hidden'), canUndo ? 8000 : 4000);
}

// ---------- Histórico (Desfazer por aba) ----------
function pushHistory() {
  historyStack.push({ tab: appState.activeTabIndex, content: activeTab().content });
  if (historyStack.length > MAX_HISTORY) historyStack.shift();
}

// Troca o texto do editor preservando o Ctrl+Z nativo do navegador.
function setEditorText(text) {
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

// ---------- Funções de texto (puras) ----------
function cleanFormatting(text) {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, i, arr) => line !== '' || (i > 0 && arr[i - 1] !== ''))
    .join('\n')
    .trim();
}

// Telefones brasileiros: exige DDD ou hífen, para não confundir com datas/CEPs/valores.
const PHONE_REGEX = /(?<!\d)(?:(?:(?:\+|00)?55[\s.-]?)?(?:\(\d{2}\)|\d{2})[\s.-]?9?\d{4}[\s.-]?\d{4}|9?\d{4}-\d{4})(?!\d)/g;

function splitPhoneBlock(text) {
  const i = text.indexOf(PHONE_MARKER);
  return i === -1 ? { body: text, hadBlock: false } : { body: text.slice(0, i).replace(/\s+$/, ''), hadBlock: true };
}

function extractPhones(text) {
  const seen = new Map(); // dígitos normalizados -> primeira forma encontrada
  for (const m of text.match(PHONE_REGEX) || []) {
    let digits = m.replace(/\D/g, '');
    if (digits.length > 11 && digits.startsWith('55')) digits = digits.slice(2);
    else if (digits.length > 11 && digits.startsWith('0055')) digits = digits.slice(4);
    if (!seen.has(digits)) seen.set(digits, m.trim());
  }
  return [...seen.values()];
}

// ---------- Ações dos botões ----------
copyCleanBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(cleanFormatting(editor.value));
    showToast('Texto limpo copiado para a área de transferência!');
  } catch (err) {
    showToast('⚠️ Não foi possível copiar. Verifique a permissão da área de transferência.');
  }
});

cleanFormattingBtn.addEventListener('click', () => {
  const cleaned = cleanFormatting(editor.value);
  if (cleaned === editor.value) return showToast('O texto já está limpo.');
  pushHistory();
  setEditorText(cleaned);
  showToast('Formatação limpa!', true);
});

highlightPhonesBtn.addEventListener('click', () => {
  const { body, hadBlock } = splitPhoneBlock(editor.value);
  const phones = extractPhones(body);

  if (phones.length === 0) {
    return showToast('Nenhum número de telefone encontrado.');
  }

  const next = `${body}\n\n${PHONE_MARKER}\n${phones.join('\n')}`;
  if (next === editor.value) return showToast('A lista de telefones já está atualizada.');

  pushHistory();
  setEditorText(next);
  showToast(hadBlock ? 'Lista de telefones atualizada!' : 'Telefones destacados ao final do texto!', true);
});

function clearBoard() {
  if (!editor.value) return;
  pushHistory();
  setEditorText('');
  showToast('Quadro limpo!', true);
}
clearBoardBtn.addEventListener('click', clearBoard);

// Desfazer: restaura o quadro de onde a ação partiu, mesmo que você tenha trocado de aba
undoBtn.addEventListener('click', () => {
  const entry = historyStack.pop();
  if (!entry || !appState.tabs[entry.tab]) return;
  appState.tabs[entry.tab].content = entry.content;
  appState.activeTabIndex = entry.tab;
  editor.value = entry.content;
  renderTabs();
  saveState();
  toast.classList.add('hidden');
  editor.focus();
});

// Atualização de conteúdo em tempo real
editor.addEventListener('input', () => {
  activeTab().content = editor.value;
  saveState();
});

themeToggleBtn.addEventListener('click', () => {
  appState.theme = appState.theme === 'light' ? 'dark' : 'light';
  applyTheme(appState.theme);
  saveState();
});

// ---------- Atalhos ----------
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;

  // Ctrl/Cmd + Shift + C: copiar texto limpo
  if (mod && e.shiftKey && e.code === 'KeyC') {
    e.preventDefault();
    copyCleanBtn.click();
  }

  // Ctrl/Cmd + Shift + Backspace: limpar quadro (substitui o antigo Esc, fácil de apertar sem querer)
  if (mod && e.shiftKey && e.key === 'Backspace') {
    e.preventDefault();
    clearBoard();
  }
});

// ---------- Backup ----------
function exportScribaBackup() {
  try {
    const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Scriba_Backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup dos quadros salvo com sucesso!');
  } catch (err) {
    showToast('⚠️ Erro ao gerar o backup dos quadros.');
  }
}

function importScribaBackup(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const imported = normalizeState(JSON.parse(e.target.result));
      if (!imported) {
        showToast('⚠️ O arquivo selecionado não contém um backup válido do Scriba.');
        return;
      }
      const ok = confirm(
        `Restaurar este backup (${imported.tabs.length} quadros)?\n\n` +
        'Todo o conteúdo atual será substituído. Uma cópia do estado atual fica guardada automaticamente.'
      );
      if (!ok) return;

      try { localStorage.setItem(PREV_KEY, JSON.stringify(appState)); } catch (_) { /* melhor esforço */ }

      appState = imported;
      historyStack = [];
      saveState();
      applyTheme(appState.theme);
      renderTabs();
      editor.value = activeTab().content;
      showToast('✅ Quadros restaurados com sucesso!');
    } catch (err) {
      showToast('⚠️ Ocorreu um erro ao ler o arquivo de backup.');
    } finally {
      fileImportInput.value = ''; // permite escolher o mesmo arquivo de novo
    }
  };
  reader.readAsText(file);
}

exportBtn.addEventListener('click', exportScribaBackup);
importBtn.addEventListener('click', () => fileImportInput.click());
fileImportInput.addEventListener('change', importScribaBackup);

// ---------- Service Worker (PWA) ----------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => {
      console.log('Falha ao registrar ServiceWorker:', err);
    });
  });
}

// ---------- Inicialização ----------
applyTheme(appState.theme);
renderTabs();
editor.value = activeTab().content;
