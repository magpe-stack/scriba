import { tr } from './i18n.js';
// Snippets: menu "/" no editor e diálogo para criar, editar e excluir.
import { fold, expandSnippet } from './text.js';
import { visibleSnippets, addSnippet, updateSnippet, removeSnippet } from './state.js';
import { replaceRange, caretRect } from './ui.js';

const $ = (id) => document.getElementById(id);
const menu = $('slashMenu');

// ---------- Menu "/" ----------
let session = null; // { editor, start, query, shown: [snippet], index }

const SLASH_RE = /(^|\s)\/([\p{L}\p{N}-]*)$/u;

function closeMenu() {
  menu.hidden = true;
  menu.replaceChildren();
  session = null;
}

export const isSlashOpen = () => !!session;

function renderMenu() {
  menu.replaceChildren(
    ...session.shown.map((sn, i) => {
      const b = document.createElement('div');
      b.className = `menu-item${i === session.index ? ' active' : ''}`;
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', String(i === session.index));
      const name = document.createElement('span');
      name.textContent = `/${sn.trigger}`;
      name.className = 'slash-name';
      const preview = document.createElement('span');
      preview.className = 'menu-hint';
      preview.textContent = sn.text.replace(/\s+/g, ' ').slice(0, 40);
      b.append(name, preview);
      // pointerdown (e não click) para o editor não perder o foco antes de inserir
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        accept(i);
      });
      return b;
    })
  );
  menu.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
}

// Chamado a cada digitação ou movimento do cursor: abre, atualiza ou fecha o menu
export function updateSlash(editor) {
  if (editor.selectionStart !== editor.selectionEnd) return closeMenu();
  const caret = editor.selectionStart;
  const lineStart = editor.value.lastIndexOf('\n', caret - 1) + 1;
  const m = SLASH_RE.exec(editor.value.slice(lineStart, caret));
  if (!m) return closeMenu();

  const query = fold(m[2]);
  const shown = visibleSnippets()
    .filter((s) => s.trigger.startsWith(query))
    .slice(0, 8);
  if (!shown.length) return closeMenu();

  const start = caret - m[2].length - 1; // posição da "/"
  const keepIndex = session && session.editor === editor && session.start === start ? session.index : 0;
  session = { editor, start, query, shown, index: Math.min(keepIndex, shown.length - 1) };
  renderMenu();

  menu.hidden = false;
  const r = caretRect(editor);
  const { width, height } = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`;
  const below = r.top + r.height + 4;
  menu.style.top = `${below + height > window.innerHeight - 8 ? Math.max(8, r.top - height - 4) : below}px`;
}

function accept(i) {
  if (!session) return;
  const { editor, start, shown } = session;
  const sn = shown[i];
  const caret = editor.selectionStart;
  closeMenu();
  const { text, caret: offset } = expandSnippet(sn.text);
  replaceRange(editor, start, caret, text);
  editor.setSelectionRange(start + offset, start + offset);
}

// Teclas com o menu aberto. Devolve true se a tecla foi tratada.
export function handleSlashKey(e) {
  if (!session) return false;
  const n = session.shown.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    session.index = (session.index + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    renderMenu();
  } else if (e.key === 'Enter' || e.key === 'Tab') {
    accept(session.index);
  } else if (e.key === 'Escape') {
    closeMenu();
  } else {
    return false;
  }
  e.preventDefault();
  e.stopPropagation();
  return true;
}

export function closeSlash() {
  if (session) closeMenu();
}

// Insere um snippet na posição do cursor (usado pela paleta)
export function insertSnippet(editor, sn) {
  const { text, caret } = expandSnippet(sn.text);
  const start = editor.selectionStart;
  replaceRange(editor, start, editor.selectionEnd, text);
  editor.setSelectionRange(start + caret, start + caret);
}

// ---------- Diálogo de gerenciamento ----------
const dialog = $('snippetsDialog');
const form = $('snippetForm');
const trigger = $('snipTrigger');
const text = $('snipText');
const cancel = $('snipCancel');
const save = $('snipSave');
let editingId = null;
let onChange = () => {};

function resetForm() {
  editingId = null;
  form.reset();
  cancel.hidden = true;
  save.textContent = tr('Adicionar snippet');
}

function renderList() {
  const list = $('snippetsList');
  const items = visibleSnippets();
  list.replaceChildren(
    ...(items.length
      ? items.map((sn) => {
          const li = document.createElement('li');
          li.className = 'dlg-item';
          const box = document.createElement('div');
          box.className = 'dlg-item-text';
          const t = document.createElement('strong');
          t.textContent = `/${sn.trigger}`;
          const p = document.createElement('span');
          p.textContent = sn.text.replace(/\s+/g, ' ') || '(vazio)';
          box.append(t, p);

          const row = document.createElement('div');
          row.className = 'dlg-item-actions';
          const edit = document.createElement('button');
          edit.type = 'button';
          edit.className = 'text-btn';
          edit.textContent = tr('Editar');
          edit.addEventListener('click', () => {
            editingId = sn.id;
            trigger.value = sn.trigger;
            text.value = sn.text;
            cancel.hidden = false;
            save.textContent = tr('Salvar alterações');
            trigger.focus();
          });
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'text-btn danger';
          del.textContent = tr('Excluir');
          del.addEventListener('click', () => {
            removeSnippet(sn.id);
            if (editingId === sn.id) resetForm();
            onChange();
            renderList();
          });
          row.append(edit, del);
          li.append(box, row);
          return li;
        })
      : [
          Object.assign(document.createElement('li'), {
            className: 'dlg-empty',
            textContent: tr('Nenhum snippet ainda. Crie o primeiro abaixo.')
          })
        ])
  );
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (editingId) updateSnippet(editingId, { trigger: trigger.value, text: text.value });
  else addSnippet({ trigger: trigger.value, text: text.value });
  onChange();
  resetForm();
  renderList();
  trigger.focus();
});
cancel.addEventListener('click', resetForm);
dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dialog.close()));
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) dialog.close();
});

export function openSnippets(changed) {
  onChange = changed;
  resetForm();
  renderList();
  if (!dialog.open) dialog.showModal();
}
