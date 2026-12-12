import { tr } from './i18n.js';
// Paleta de comandos (Ctrl+K): comandos, quadros e busca no texto de todos os quadros.
import { fold } from './text.js';

const $ = (id) => document.getElementById(id);
const dialog = $('paletteDialog');
const input = $('paletteInput');
const list = $('paletteList');

let items = []; // [{ el, run }] só as opções (sem os títulos de grupo)
let active = -1;

function setActive(i) {
  if (!items.length) {
    active = -1;
    input.removeAttribute('aria-activedescendant');
    return;
  }
  active = (i + items.length) % items.length;
  items.forEach((it, idx) => {
    it.el.setAttribute('aria-selected', String(idx === active));
    it.el.classList.toggle('active', idx === active);
  });
  const el = items[active].el;
  input.setAttribute('aria-activedescendant', el.id);
  el.scrollIntoView({ block: 'nearest' });
}

// Texto com o trecho encontrado em destaque (sem innerHTML)
function highlighted(text, query) {
  const frag = document.createDocumentFragment();
  const q = fold(query.trim());
  const at = q ? fold(text).indexOf(q) : -1;
  if (at === -1) {
    frag.append(text);
    return frag;
  }
  const mark = document.createElement('mark');
  mark.textContent = text.slice(at, at + q.length);
  frag.append(text.slice(0, at), mark, text.slice(at + q.length));
  return frag;
}

function option({ label, detail, hint }, query, run) {
  const li = document.createElement('li');
  li.className = 'pal-item';
  li.id = `pal-opt-${items.length}`;
  li.setAttribute('role', 'option');
  li.setAttribute('aria-selected', 'false');

  const main = document.createElement('span');
  main.className = 'pal-main';
  const l = document.createElement('span');
  l.className = 'pal-label';
  l.append(highlighted(label, query));
  main.append(l);
  if (detail) {
    const d = document.createElement('span');
    d.className = 'pal-detail';
    d.append(highlighted(detail, query));
    main.append(d);
  }
  li.append(main);
  if (hint) {
    const h = document.createElement('kbd');
    h.textContent = hint;
    li.append(h);
  }

  const idx = items.length;
  li.addEventListener('pointermove', () => {
    if (active !== idx) setActive(idx);
  });
  li.addEventListener('click', () => choose(idx));
  items.push({ el: li, run });
  return li;
}

function group(title) {
  const li = document.createElement('li');
  li.className = 'pal-group';
  li.setAttribute('role', 'presentation');
  li.textContent = title;
  return li;
}

let source = null;

function render() {
  const query = input.value;
  const tokens = fold(query).split(/\s+/).filter(Boolean);
  items = [];

  const cmds = source
    .commands()
    .filter((c) => {
      const hay = fold(`${c.label} ${c.keys || ''}`);
      return tokens.every((t) => hay.includes(t));
    })
    .sort((a, b) => {
      const sa = tokens.length && fold(a.label).startsWith(tokens[0]) ? 0 : 1;
      const sb = tokens.length && fold(b.label).startsWith(tokens[0]) ? 0 : 1;
      return sa - sb;
    })
    .slice(0, tokens.length ? 10 : 50);

  const texts = source.searchText(query);
  const nodes = [];

  if (cmds.length) {
    nodes.push(group(tr('Comandos')));
    cmds.forEach((c) => nodes.push(option({ label: c.label, hint: c.hint }, query.trim() ? query : '', c.run)));
  }
  if (texts.length) {
    nodes.push(group(query.trim() ? tr('Nos quadros') : tr('Ir para o quadro')));
    texts.forEach((t) => nodes.push(option({ label: t.label, detail: t.detail }, query, t.run)));
  }
  if (!nodes.length) {
    const li = document.createElement('li');
    li.className = 'pal-empty';
    li.textContent = tr('Nada encontrado.');
    nodes.push(li);
  }
  list.replaceChildren(...nodes);
  setActive(items.length ? 0 : -1);
}

function choose(i) {
  const it = items[i];
  if (!it) return;
  dialog.close();
  it.run();
}

input.addEventListener('input', render);

input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    setActive(active + 1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    setActive(active - 1);
  } else if (e.key === 'Home' && e.ctrlKey) {
    e.preventDefault();
    setActive(0);
  } else if (e.key === 'End' && e.ctrlKey) {
    e.preventDefault();
    setActive(items.length - 1);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    choose(active);
  }
});

dialog.addEventListener('click', (e) => {
  if (e.target === dialog) dialog.close();
});

// source: { commands(): [{label, keys, hint, run}], searchText(query): [{label, detail, run}] }
export function openPalette(src) {
  source = src;
  input.value = '';
  if (!dialog.open) dialog.showModal();
  render();
  input.focus();
}
