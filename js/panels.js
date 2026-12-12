import { tr, dateLocale } from './i18n.js';
// Menu de opções do quadro e diálogos (lixeira e versões anteriores).
import { COLORS } from './state.js';
import { previewOf } from './ui.js';

const $ = (id) => document.getElementById(id);

export const COLOR_NAMES = {
  amber: tr('Amarelo'),
  teal: tr('Verde'),
  blue: tr('Azul'),
  rose: tr('Rosa'),
  violet: tr('Violeta')
};

const fmtDate = (ms) =>
  new Date(ms).toLocaleString(dateLocale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// ---------- Menu de opções do quadro ----------
const menu = $('boardMenu');
let menuTrigger = null;

export function closeBoardMenu({ restoreFocus = true } = {}) {
  if (menu.hidden) return;
  menu.hidden = true;
  menu.replaceChildren();
  if (restoreFocus && menuTrigger?.isConnected) menuTrigger.focus();
  menuTrigger = null;
}

function item(label, onClick, { danger = false, hint = '' } = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `menu-item${danger ? ' danger' : ''}`;
  b.setAttribute('role', 'menuitem');
  b.tabIndex = -1;
  const l = document.createElement('span');
  l.textContent = label;
  b.append(l);
  if (hint) {
    const h = document.createElement('span');
    h.className = 'menu-hint';
    h.textContent = hint;
    b.append(h);
  }
  b.addEventListener('click', () => {
    closeBoardMenu({ restoreFocus: false });
    onClick();
  });
  return b;
}

// info: { tab, index, count, split }; actions: { rename, pin, duplicate, openBeside, move, color, remove }
export function openBoardMenu({ x, y, anchor }, info, actions) {
  closeBoardMenu({ restoreFocus: false });
  menuTrigger = anchor || null;
  const { tab, index, count, split } = info;

  const swatches = document.createElement('div');
  swatches.className = 'menu-swatches';
  swatches.setAttribute('role', 'group');
  swatches.setAttribute('aria-label', tr('Cor do quadro'));
  [null, ...COLORS].forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `swatch${tab.color === c ? ' selected' : ''}`;
    b.tabIndex = -1;
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(tab.color === c));
    b.setAttribute('aria-label', c ? COLOR_NAMES[c] : tr('Sem cor'));
    b.title = c ? COLOR_NAMES[c] : tr('Sem cor');
    if (c) b.dataset.color = c;
    else b.classList.add('none');
    b.addEventListener('click', () => {
      closeBoardMenu({ restoreFocus: false });
      actions.color(c);
    });
    swatches.append(b);
  });

  const sep = () => Object.assign(document.createElement('div'), { className: 'menu-sep', role: 'separator' });

  menu.replaceChildren(
    item(tr('Renomear'), actions.rename, { hint: 'F2' }),
    item(tab.pinned ? tr('Desafixar') : tr('Fixar no topo'), actions.pin),
    ...(tab.locked ? [] : [item(tr('Duplicar'), actions.duplicate)]),
    item(split ? tr('Fechar divisão') : tr('Abrir ao lado'), actions.openBeside),
    ...(index > 0 ? [item(tr('Mover para cima'), () => actions.move(-1), { hint: 'Alt+Shift+↑' })] : []),
    ...(index < count - 1 ? [item(tr('Mover para baixo'), () => actions.move(1), { hint: 'Alt+Shift+↓' })] : []),
    sep(),
    swatches,
    sep(),
    item(tr('Privacidade…'), actions.privacy),
    item(tr('Exportar como .txt'), actions.exportTxt),
    item(tr('Abrir arquivo .txt…'), actions.openTxt),
    sep(),
    item(tr('Excluir'), actions.remove, { danger: true, hint: 'Del' })
  );
  menu.hidden = false;

  // Posição: junto ao clique ou ao botão, sem sair da janela
  const rect = anchor?.getBoundingClientRect();
  let left = x ?? (rect ? rect.right - 8 : 0);
  let top = y ?? (rect ? rect.bottom : 0);
  const { width, height } = menu.getBoundingClientRect();
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
  top = Math.max(8, Math.min(top, window.innerHeight - height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  menu.querySelector('.menu-item')?.focus();
}

menu.addEventListener('keydown', (e) => {
  const focusables = [...menu.querySelectorAll('.menu-item, .swatch')];
  const i = focusables.indexOf(document.activeElement);
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeBoardMenu();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    focusables[(i + step + focusables.length) % focusables.length]?.focus();
  } else if (e.key === 'Tab') {
    e.preventDefault();
    closeBoardMenu();
  }
});

document.addEventListener('pointerdown', (e) => {
  if (!menu.hidden && !e.target.closest('#boardMenu') && !e.target.closest('.board-more')) {
    closeBoardMenu({ restoreFocus: false });
  }
});
window.addEventListener('blur', () => closeBoardMenu({ restoreFocus: false }));

// ---------- Diálogos ----------
function wireDialog(dialog) {
  dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dialog.close()));
  // Clicar fora (no fundo) fecha
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
}

const trashDialog = $('trashDialog');
const historyDialog = $('historyDialog');
wireDialog(trashDialog);
wireDialog(historyDialog);

function listItem({ title, meta, actions }) {
  const li = document.createElement('li');
  li.className = 'dlg-item';

  const text = document.createElement('div');
  text.className = 'dlg-item-text';
  const t = document.createElement('strong');
  t.textContent = title;
  text.append(t);
  [].concat(meta).forEach((line) => {
    const m = document.createElement('span');
    m.textContent = line;
    text.append(m);
  });

  const row = document.createElement('div');
  row.className = 'dlg-item-actions';
  actions.forEach(({ label, onClick, danger }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `text-btn${danger ? ' danger' : ''}`;
    b.textContent = label;
    b.addEventListener('click', onClick);
    row.append(b);
  });

  li.append(text, row);
  return li;
}

function emptyItem(text) {
  const li = document.createElement('li');
  li.className = 'dlg-empty';
  li.textContent = text;
  return li;
}

// Lixeira: getItems() devolve os quadros excluídos (é chamado de novo após cada ação)
export function openTrash(getItems, { onRestore, onPurge, onEmpty }) {
  const list = $('trashList');
  const render = () => {
    const items = getItems();
    $('emptyTrashBtn').hidden = items.length === 0;
    list.replaceChildren(
      ...(items.length
        ? items.map((t) =>
            listItem({
              title: t.name,
              meta: [
                t.locked ? tr('Protegido por senha') : previewOf(t.content) || tr('Vazio'),
                tr('Excluído em {date}', { date: fmtDate(t.deletedAt) })
              ],
              actions: [
                {
                  label: tr('Restaurar'),
                  onClick: () => {
                    onRestore(t.id);
                    render();
                  }
                },
                {
                  label: tr('Excluir de vez'),
                  danger: true,
                  onClick: () => {
                    onPurge(t.id);
                    render();
                  }
                }
              ]
            })
          )
        : [emptyItem(tr('A lixeira está vazia.'))])
    );
  };
  $('emptyTrashBtn').onclick = () => {
    if (onEmpty()) render();
  };
  render();
  if (!trashDialog.open) trashDialog.showModal();
}

export function openHistory(boardName, snapshots, { onRestore }) {
  $('historyNote').textContent = snapshots.length
    ? tr('Quadro “{name}”. O Scriba guarda versões a cada poucos minutos de edição e antes de ações como limpar.', {
        name: boardName
      })
    : tr('Quadro “{name}”. Ainda não há versões anteriores. Elas aparecem conforme você escreve.', { name: boardName });

  const reasonLabel = {
    auto: tr('Automática'),
    limpar: tr('Antes de limpar'),
    formatar: tr('Antes de limpar formatação'),
    telefones: tr('Antes de listar telefones'),
    restaurar: tr('Antes de restaurar'),
    backup: tr('Antes de restaurar backup'),
    substituir: tr('Antes de substituir tudo'),
    transformar: tr('Antes de transformar o texto'),
    extrair: tr('Antes de listar dados do texto')
  };

  $('historyList').replaceChildren(
    ...(snapshots.length
      ? snapshots.map((s) =>
          listItem({
            title: fmtDate(s.at),
            meta: [
              reasonLabel[s.reason] || tr('Automática'),
              tr('{preview} ({n} caracteres)', {
                preview: previewOf(s.content),
                n: s.content.length.toLocaleString(dateLocale)
              })
            ],
            actions: [
              {
                label: tr('Restaurar'),
                onClick: () => {
                  historyDialog.close();
                  onRestore(s);
                }
              }
            ]
          })
        )
      : [emptyItem(tr('Nada para restaurar ainda.'))])
  );

  if (!historyDialog.open) historyDialog.showModal();
}
