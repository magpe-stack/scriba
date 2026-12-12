import { tr } from './i18n.js';
// Localizar e substituir no painel de texto em foco.
import { findMatches, replacementFor, replaceAllIn } from './text.js';
import { replaceRange, revealSelection } from './ui.js';

const $ = (id) => document.getElementById(id);

// deps: { getEditor(), editors: [HTMLTextAreaElement], beforeBulk(editor), notify(msg, canUndo), onMatches(editor, matches, current) }
export function initFind(deps) {
  const bar = $('findBar');
  const findInput = $('findInput');
  const replaceInput = $('replaceInput');
  const count = $('findCount');
  const caseBtn = $('findCase');
  const regexBtn = $('findRegex');

  let matches = [];
  let current = -1;
  let error = null;

  const opts = () => ({
    caseSensitive: caseBtn.getAttribute('aria-pressed') === 'true',
    regex: regexBtn.getAttribute('aria-pressed') === 'true'
  });

  const isOpen = () => !bar.hidden;

  function updateCount() {
    findInput.classList.toggle('invalid', !!error);
    if (error) count.textContent = error;
    else if (!findInput.value) count.textContent = '';
    else if (!matches.length) count.textContent = tr('Sem resultados');
    else
      count.textContent =
        current >= 0
          ? tr('{a} de {b}', { a: current + 1, b: matches.length })
          : tr('{n} resultados', { n: matches.length });
  }

  // Recalcula as ocorrências; "from" escolhe qual fica como atual (a primeira a partir dessa posição)
  function recompute(from = null) {
    const editor = deps.getEditor();
    ({ matches, error } = findMatches(editor.value, findInput.value, opts()));
    if (from === null) {
      current = matches.length && current >= 0 ? Math.min(current, matches.length - 1) : -1;
    } else {
      const i = matches.findIndex((m) => m.start >= from);
      current = matches.length ? (i === -1 ? 0 : i) : -1;
    }
    updateCount();
    publish();
  }

  // Mostra os resultados no texto (só no painel em foco; os outros são limpos)
  function publish() {
    const focused = deps.getEditor();
    deps.editors.forEach((ed) => {
      if (ed === focused && isOpen() && !error) deps.onMatches(ed, matches, current);
      else deps.onMatches(ed, [], -1);
    });
  }

  function goTo(i, { focusEditor = false } = {}) {
    if (!matches.length) return;
    current = (i + matches.length) % matches.length;
    const m = matches[current];
    publish();
    const editor = deps.getEditor();
    const keep = focusEditor ? null : bar.contains(document.activeElement) ? document.activeElement : findInput;
    revealSelection(editor, m.start, m.end, { keepFocus: keep });
    updateCount();
  }

  function next(dir = 1) {
    const editor = deps.getEditor();
    recompute();
    if (!matches.length) return;
    if (current >= 0) return goTo(current + dir);
    // ainda sem ocorrência atual: parte da posição do cursor
    if (dir > 0) {
      const i = matches.findIndex((m) => m.start >= editor.selectionEnd);
      goTo(i === -1 ? 0 : i);
    } else {
      let i = -1;
      matches.forEach((m, idx) => {
        if (m.end <= editor.selectionStart) i = idx;
      });
      goTo(i === -1 ? matches.length - 1 : i);
    }
  }

  function replaceOne() {
    const editor = deps.getEditor();
    recompute();
    if (!matches.length) return;
    const m = current >= 0 ? matches[current] : null;
    const selected = m && editor.selectionStart === m.start && editor.selectionEnd === m.end;
    if (!selected) return next(1); // primeiro "Substituir" só leva até a próxima ocorrência

    const text = replacementFor(editor.value.slice(m.start, m.end), findInput.value, replaceInput.value, opts());
    const after = replaceRange(editor, m.start, m.end, text);
    recompute(after);
    if (matches.length) goTo(current);
    else {
      editor.setSelectionRange(after, after);
      (bar.contains(document.activeElement) ? document.activeElement : replaceInput).focus();
    }
  }

  function replaceAll() {
    const editor = deps.getEditor();
    if (!findInput.value) return;
    const { text, count: n } = replaceAllIn(editor.value, findInput.value, replaceInput.value, opts());
    if (!n) return deps.notify(tr('Nada para substituir.'));
    deps.beforeBulk(editor);
    replaceRange(editor, 0, editor.value.length, text);
    recompute(0);
    deps.notify(tr(n === 1 ? '{n} ocorrência substituída.' : '{n} ocorrências substituídas.', { n }), true);
    replaceInput.focus();
  }

  function open({ replace = false } = {}) {
    const editor = deps.getEditor();
    const sel = editor.value.slice(editor.selectionStart, editor.selectionEnd);
    bar.hidden = false;
    if (sel && !sel.includes('\n')) findInput.value = sel;
    recompute(editor.selectionStart);
    (replace ? replaceInput : findInput).focus();
    (replace ? replaceInput : findInput).select();
  }

  function close() {
    if (!isOpen()) return;
    bar.hidden = true;
    publish();
    const editor = deps.getEditor();
    editor.focus();
  }

  findInput.addEventListener('input', () => recompute(deps.getEditor().selectionStart));
  [caseBtn, regexBtn].forEach((b) =>
    b.addEventListener('click', () => {
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      recompute(deps.getEditor().selectionStart);
    })
  );

  $('findNext').addEventListener('click', () => next(1));
  $('findPrev').addEventListener('click', () => next(-1));
  $('findClose').addEventListener('click', close);
  $('replaceOne').addEventListener('click', replaceOne);
  $('replaceAllBtn').addEventListener('click', replaceAll);

  bar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Enter' && e.target === findInput) {
      e.preventDefault();
      next(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Enter' && e.target === replaceInput) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) replaceAll();
      else replaceOne();
    } else if (e.altKey && e.code === 'KeyC') {
      e.preventDefault();
      caseBtn.click();
    } else if (e.altKey && e.code === 'KeyR') {
      e.preventDefault();
      regexBtn.click();
    }
  });

  // O texto mudou enquanto a barra está aberta (digitação, desfazer, outra janela)
  deps.editors.forEach((ed) =>
    ed.addEventListener('input', () => {
      if (isOpen()) recompute();
    })
  );

  return {
    open,
    close,
    isOpen,
    refresh: () => {
      if (isOpen()) recompute();
    }
  };
}
