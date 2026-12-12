import { tr } from './i18n.js';
// Arquivos de texto: exportar um quadro (.txt/.md), ler arquivos e arrastar e soltar.
const MAX_BYTES = 1024 * 1024;

// Só letras, números, espaço e . _ -
export function safeName(name, fallback = tr('Quadro')) {
  const clean = String(name)
    .replace(/[^\p{L}\p{N} ._-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  return (clean || fallback).slice(0, 80);
}

export const exportFileName = (tab, kind) => `${safeName(tab.name)}.${kind}`;

export function exportBoard(tab, kind) {
  const body = kind === 'md' ? `# ${tab.name}\n\n${tab.content}\n` : tab.content;
  const blob = new Blob([body], { type: kind === 'md' ? 'text/markdown' : 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = exportFileName(tab, kind);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return a.download;
}

// Devolve { text } ou { error }
export async function readTextFile(file) {
  if (file.size > MAX_BYTES) return { error: tr('“{name}” passa de 1 MB.', { name: file.name }) };
  try {
    const text = await file.text();
    if (text.includes('\u0000'))
      return { error: tr('“{name}” não parece ser um arquivo de texto.', { name: file.name }) };
    return { text: text.replace(/\r\n?/g, '\n') };
  } catch (_) {
    return { error: tr('Não foi possível ler “{name}”.', { name: file.name }) };
  }
}

export const boardNameFromFile = (file) => safeName(file.name.replace(/\.[^.]+$/, ''), tr('Arquivo'));
export const isBackupFile = (file) => /\.json$/i.test(file.name);

const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');

// handlers: { onInsert(editor, file), onBoards(files), onBackup(file) }
export function initDrop(handlers) {
  let depth = 0;
  const hint = (on) => document.body.classList.toggle('dropping', on);

  document.addEventListener('dragenter', (e) => {
    if (hasFiles(e)) {
      depth++;
      hint(true);
    }
  });
  document.addEventListener('dragleave', (e) => {
    if (hasFiles(e) && --depth <= 0) {
      depth = 0;
      hint(false);
    }
  });
  document.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); // sem isso o navegador abriria o arquivo
    e.dataTransfer.dropEffect = 'copy';
  });
  document.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    hint(false);
    const files = [...e.dataTransfer.files];
    if (!files.length) return;
    const editor = e.target.closest?.('.pane')?.querySelector('textarea');
    if (files.length === 1 && isBackupFile(files[0])) handlers.onBackup(files[0]);
    else if (files.length === 1 && editor && !editor.readOnly) handlers.onInsert(editor, files[0]);
    else handlers.onBoards(files.slice(0, 10));
  });
}
