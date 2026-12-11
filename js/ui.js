// Interface: referências do DOM, abas, tema, toast e escrita no editor.

export const els = {
  tabsBar: document.getElementById('tabsBar'),
  editor: document.getElementById('editor'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  copyCleanBtn: document.getElementById('copyCleanBtn'),
  cleanFormattingBtn: document.getElementById('cleanFormattingBtn'),
  highlightPhonesBtn: document.getElementById('highlightPhonesBtn'),
  clearBoardBtn: document.getElementById('clearBoardBtn'),
  exportBtn: document.getElementById('exportBtn'),
  importBtn: document.getElementById('importBtn'),
  fileImportInput: document.getElementById('fileImportInput'),
  toast: document.getElementById('toast'),
  toastMessage: document.getElementById('toastMessage'),
  undoBtn: document.getElementById('undoBtn')
};

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const icon = els.themeToggleBtn.querySelector('.theme-icon');
  const text = els.themeToggleBtn.querySelector('.theme-text');
  icon.textContent = theme === 'dark' ? '☀️' : '🌙';
  text.textContent = theme === 'dark' ? 'Modo Claro' : 'Modo Escuro';
}

export function renderTabs(tabs, activeIndex, { onSwitch, onRename }) {
  els.tabsBar.innerHTML = '';
  tabs.forEach((tab, index) => {
    const el = document.createElement('div');
    el.className = `tab-item ${index === activeIndex ? 'active' : ''}`;
    el.textContent = tab.name;
    el.addEventListener('click', () => onSwitch(index));
    el.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      onRename(index);
    });
    els.tabsBar.appendChild(el);
  });
}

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
