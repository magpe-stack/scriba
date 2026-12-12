// Backup manual em arquivo JSON.
import { normalizeState } from './state.js';

export function exportBackup(state) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Scriba_Backup_${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Lê e valida um arquivo de backup. Devolve { state, hasSnippets } ou null.
export async function readBackupFile(file) {
  try {
    const raw = JSON.parse(await file.text());
    const state = normalizeState(raw);
    return state ? { state, hasSnippets: Array.isArray(raw.snippets) } : null;
  } catch (_) {
    return null;
  }
}
