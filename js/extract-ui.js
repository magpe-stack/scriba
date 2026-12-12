import { tr } from './i18n.js';
// Interface dos extratores: painel "Extrair e destacar" na barra e menu de ações sobre um dado (Ctrl+clique).
import {
  EXTRACTORS,
  EXTRACTOR_IDS,
  extractorById,
  findEntities,
  stripBlocks,
  phoneInfo,
  dateIso,
  moneyNumber,
  onlyDigits,
  normalizeUrl
} from './extract.js';
import { caretRect } from './ui.js';

const $ = (id) => document.getElementById(id);

const COPY_SVG =
  '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
const LIST_SVG =
  '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>';

// deps: { editors, getEditor(), getTypes(), setTypes(ids), copyValues(id), listValues(id), copyText(text, label) }
export function initExtractUI(deps) {
  const btn = $('extractBtn');
  const panel = $('extractPanel');

  // ---------- Painel da barra ----------
  function counts() {
    const ents = findEntities(stripBlocks(deps.getEditor().value));
    const c = Object.fromEntries(EXTRACTOR_IDS.map((id) => [id, new Set()]));
    ents.forEach((e) => c[e.type].add(e.key));
    return Object.fromEntries(EXTRACTOR_IDS.map((id) => [id, c[id].size]));
  }

  // focusId: tipo cujo botão deve receber o foco depois de redesenhar (o painel recria seus botões)
  function renderPanel(focusId = null) {
    const active = new Set(deps.getTypes());
    const c = counts();
    const rows = EXTRACTORS.map((ex) => {
      const row = document.createElement('div');
      row.className = 'ex-row';

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'ex-toggle';
      toggle.setAttribute('role', 'switch');
      toggle.setAttribute('aria-checked', String(active.has(ex.id)));
      toggle.title = active.has(ex.id) ? tr('Parar de destacar no texto') : tr('Destacar no texto');
      const dot = Object.assign(document.createElement('span'), { className: 'ex-dot' });
      dot.dataset.type = ex.id;
      const name = Object.assign(document.createElement('span'), { className: 'ex-name', textContent: tr(ex.label) });
      const count = Object.assign(document.createElement('span'), {
        className: 'ex-count',
        textContent: String(c[ex.id])
      });
      toggle.append(dot, name, count);
      toggle.addEventListener('click', () => {
        const next = new Set(deps.getTypes());
        if (next.has(ex.id)) next.delete(ex.id);
        else next.add(ex.id);
        deps.setTypes(EXTRACTOR_IDS.filter((id) => next.has(id)));
        renderPanel(ex.id);
      });

      const mk = (svg, label, onClick) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn ex-act';
        b.innerHTML = svg;
        b.title = label;
        b.setAttribute('aria-label', label);
        b.disabled = c[ex.id] === 0;
        b.addEventListener('click', () => {
          closePanel();
          onClick();
        });
        return b;
      };

      row.append(
        toggle,
        mk(COPY_SVG, tr('Copiar {x}', { x: tr(ex.plural) }), () => deps.copyValues(ex.id)),
        mk(LIST_SVG, tr('Listar {x} no fim do quadro', { x: tr(ex.plural) }), () => deps.listValues(ex.id))
      );
      return row;
    });

    const hint = document.createElement('p');
    hint.className = 'ex-hint';
    hint.textContent = tr('Ctrl+clique em um dado destacado abre ações como ligar, WhatsApp e abrir link.');
    panel.replaceChildren(...rows, hint);
    if (focusId) panel.querySelector(`.ex-dot[data-type="${focusId}"]`)?.closest('button')?.focus();
  }

  function closePanel() {
    panel.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  }

  function openPanel() {
    renderPanel();
    panel.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
  }

  btn.addEventListener('click', () => (panel.hidden ? openPanel() : closePanel()));
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closePanel();
      btn.focus();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !e.target.closest('.extract-wrap')) closePanel();
  });

  // ---------- Menu de ações sobre um dado ----------
  const menu = document.createElement('div');
  menu.className = 'menu entity-menu';
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  document.body.append(menu);
  let returnTo = null;

  function closeEntityMenu({ restoreFocus = true } = {}) {
    if (menu.hidden) return;
    menu.hidden = true;
    menu.replaceChildren();
    if (restoreFocus && returnTo?.isConnected) returnTo.focus();
    returnTo = null;
  }

  const action = (label, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'menu-item';
    b.setAttribute('role', 'menuitem');
    b.tabIndex = -1;
    b.textContent = label;
    b.addEventListener('click', () => {
      closeEntityMenu();
      onClick();
    });
    return b;
  };

  const link = (label, href, external = false) => {
    const a = document.createElement('a');
    a.className = 'menu-item';
    a.setAttribute('role', 'menuitem');
    a.tabIndex = -1;
    a.href = href;
    a.textContent = label;
    if (external) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    a.addEventListener('click', () => closeEntityMenu({ restoreFocus: false }));
    return a;
  };

  function itemsFor(e) {
    const copy = (label, text, what) => action(label, () => deps.copyText(text, what));
    switch (e.type) {
      case 'phone': {
        const info = phoneInfo(e.value);
        return [
          copy(tr('Copiar número'), e.value, tr('Número copiado.')),
          link(tr('Ligar'), `tel:${info.tel}`),
          ...(info.whatsapp ? [link(tr('Abrir no WhatsApp'), `https://wa.me/${info.whatsapp}`, true)] : [])
        ];
      }
      case 'email':
        return [
          copy(tr('Copiar e-mail'), e.value, tr('E-mail copiado.')),
          link(tr('Escrever e-mail'), `mailto:${e.value}`)
        ];
      case 'url':
        return [
          copy(tr('Copiar link'), e.value, tr('Link copiado.')),
          link(tr('Abrir link'), normalizeUrl(e.value), true)
        ];
      case 'doc':
        return [
          copy(tr('Copiar'), e.value, tr('Documento copiado.')),
          copy(tr('Copiar só os números'), onlyDigits(e.value), tr('Números copiados.'))
        ];
      case 'money':
        return [
          copy(tr('Copiar valor'), e.value, tr('Valor copiado.')),
          copy(tr('Copiar só o número'), moneyNumber(e.value), tr('Número copiado.'))
        ];
      default:
        return [
          copy(tr('Copiar data'), e.value, tr('Data copiada.')),
          copy(tr('Copiar como AAAA-MM-DD'), dateIso(e.value), tr('Data copiada.'))
        ];
    }
  }

  function openEntityMenu(editor, entity) {
    closeEntityMenu({ restoreFocus: false });
    returnTo = editor;
    const head = document.createElement('div');
    head.className = 'menu-title';
    head.textContent = `${extractorById(entity.type).singular[0].toUpperCase()}${extractorById(entity.type).singular.slice(1)}: ${entity.value}`;
    menu.replaceChildren(head, ...itemsFor(entity));
    menu.hidden = false;

    const r = caretRect(editor);
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`;
    const below = r.top + r.height + 4;
    menu.style.top = `${below + height > window.innerHeight - 8 ? Math.max(8, r.top - height - 4) : below}px`;
    menu.querySelector('.menu-item')?.focus();
  }

  menu.addEventListener('keydown', (e) => {
    const items = [...menu.querySelectorAll('.menu-item')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      closeEntityMenu();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !e.target.closest('.entity-menu')) closeEntityMenu({ restoreFocus: false });
  });

  // Dado sob o cursor (em qualquer tipo, mesmo sem destaque ligado)
  function entityAtCaret(editor) {
    const idx = editor.selectionStart;
    return findEntities(editor.value).find((e) => idx >= e.start && idx <= e.end) || null;
  }

  deps.editors.forEach((ed) => {
    ed.addEventListener('click', (e) => {
      if (!(e.ctrlKey || e.metaKey) || ed.selectionStart !== ed.selectionEnd) return;
      const hit = entityAtCaret(ed);
      if (hit) {
        e.preventDefault();
        openEntityMenu(ed, hit);
      }
    });
    ed.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const hit = entityAtCaret(ed);
      if (hit) {
        e.preventDefault();
        openEntityMenu(ed, hit);
      }
    });
  });

  return { openPanel, closePanel };
}
