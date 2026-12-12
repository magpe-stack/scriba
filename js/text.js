import { tr, dateLocale } from './i18n.js';
// Funções de texto puras (sem DOM), fáceis de testar.

/* eslint-disable no-irregular-whitespace -- espaços especiais são o objetivo desta função */
export function cleanFormatting(text) {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, i, arr) => line !== '' || (i > 0 && arr[i - 1] !== ''))
    .join('\n')
    .trim();
}

// ---------------------------------------------------------------
// Busca, transformações, listas de tarefas e snippets (funções puras)
// ---------------------------------------------------------------

// Minúsculas e sem acentos, mantendo o MESMO comprimento do original (posições continuam valendo).
export function fold(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const base = c.normalize('NFD').replace(/\p{M}/gu, '')[0] ?? c;
    out += base.toLowerCase()[0] ?? c;
  }
  return out;
}

// Todas as ocorrências de query em text. Devolve { matches: [{start,end}], error }.
export function findMatches(text, query, { caseSensitive = false, regex = false } = {}) {
  if (!query) return { matches: [], error: null };
  const matches = [];
  try {
    const re = new RegExp(regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), caseSensitive ? 'gu' : 'giu');
    let m;
    while ((m = re.exec(text)) !== null) {
      if (m[0] === '') {
        re.lastIndex++;
        continue;
      } // ignora correspondências vazias
      matches.push({ start: m.index, end: m.index + m[0].length });
      if (matches.length >= 5000) break;
    }
  } catch (err) {
    return { matches: [], error: tr('Expressão regular inválida') };
  }
  return { matches, error: null };
}

// Texto que substitui UMA ocorrência (em modo regex, $1, $& etc. funcionam)
export function replacementFor(matchedText, query, replacement, { caseSensitive = false, regex = false } = {}) {
  if (!regex) return replacement;
  return matchedText.replace(new RegExp(query, caseSensitive ? 'u' : 'iu'), replacement);
}

export function replaceAllIn(text, query, replacement, { caseSensitive = false, regex = false } = {}) {
  const { matches } = findMatches(text, query, { caseSensitive, regex });
  if (!matches.length) return { text, count: 0 };
  let out = '';
  let pos = 0;
  for (const { start, end } of matches) {
    out +=
      text.slice(pos, start) + replacementFor(text.slice(start, end), query, replacement, { caseSensitive, regex });
    pos = end;
  }
  return { text: out + text.slice(pos), count: matches.length };
}

const mapLines = (text, fn) => fn(text.split('\n')).join('\n');
const collator = new Intl.Collator(dateLocale, { numeric: true, sensitivity: 'base' });

export const TRANSFORMS = [
  { id: 'upper', label: tr('MAIÚSCULAS'), fn: (t) => t.toLocaleUpperCase(dateLocale) },
  { id: 'lower', label: tr('minúsculas'), fn: (t) => t.toLocaleLowerCase(dateLocale) },
  {
    id: 'title',
    label: tr('Iniciais Maiúsculas'),
    fn: (t) =>
      t
        .toLocaleLowerCase(dateLocale)
        .replace(/(^|[\s(\-"“])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase(dateLocale))
  },
  {
    id: 'sort-asc',
    label: tr('Ordenar linhas de A a Z'),
    fn: (t) => mapLines(t, (l) => [...l].sort(collator.compare))
  },
  {
    id: 'sort-desc',
    label: tr('Ordenar linhas de Z a A'),
    fn: (t) => mapLines(t, (l) => [...l].sort((a, b) => collator.compare(b, a)))
  },
  { id: 'reverse', label: tr('Inverter a ordem das linhas'), fn: (t) => mapLines(t, (l) => [...l].reverse()) },
  {
    id: 'dedupe',
    label: tr('Remover linhas repetidas'),
    fn: (t) =>
      mapLines(t, (l) => {
        const seen = new Set();
        return l.filter((x) => (x.trim() === '' ? true : !seen.has(x) && seen.add(x)));
      })
  },
  {
    id: 'no-empty',
    label: tr('Remover linhas vazias'),
    fn: (t) => mapLines(t, (l) => l.filter((x) => x.trim() !== ''))
  },
  {
    id: 'trim',
    label: tr('Aparar espaços no início e fim das linhas'),
    fn: (t) => mapLines(t, (l) => l.map((x) => x.trim()))
  },
  {
    id: 'number',
    label: tr('Numerar linhas'),
    fn: (t) => {
      let n = 0;
      return mapLines(t, (l) => l.map((x) => (x.trim() === '' ? x : `${++n}. ${x}`)));
    }
  },
  {
    id: 'bullets',
    label: tr('Transformar linhas em lista'),
    fn: (t) => mapLines(t, (l) => l.map((x) => (x.trim() === '' ? x : `- ${x.replace(/^\s*[-*•]\s+/, '')}`)))
  },
  {
    id: 'tasks',
    label: tr('Transformar linhas em tarefas'),
    fn: (t) =>
      mapLines(t, (l) =>
        l.map((x) => (x.trim() === '' ? x : `- [ ] ${x.replace(/^\s*(?:[-*•]\s+)?(?:\[[ xX]\]\s+)?/, '')}`))
      )
  },
  {
    id: 'join',
    label: tr('Juntar linhas em uma só'),
    fn: (t) =>
      t
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean)
        .join(' ')
  },
  {
    id: 'no-accents',
    label: tr('Remover acentos'),
    fn: (t) => t.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC')
  },
  {
    id: 'slug',
    label: tr('Converter em slug (minusculas-com-hifens)'),
    fn: (t) =>
      t
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
  }
];

export function applyTransform(id, text) {
  const t = TRANSFORMS.find((x) => x.id === id);
  return t ? t.fn(text) : text;
}

// Limpeza ao colar: quebras de linha, espaços invisíveis e linhas vazias em excesso
export function cleanPasted(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[   ]/g, ' ')
    .replace(/[​-‍⁠﻿]/g, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');
}

// ---------- Tarefas ----------
const TASK_RE = /^(\s*)- \[([ xX])\] ?(.*)$/;
const BULLET_RE = /^(\s*)- (.*)$/;

export function countTasks(text) {
  let total = 0;
  let done = 0;
  for (const line of text.split('\n')) {
    const m = TASK_RE.exec(line);
    if (m) {
      total++;
      if (m[2] !== ' ') done++;
    }
  }
  return { total, done };
}

// Alterna a linha entre "- [ ]" e "- [x]"; linhas comuns viram tarefas. Devolve { line, delta }.
export function toggleTaskLine(line) {
  const t = TASK_RE.exec(line);
  if (t) {
    const next = `${t[1]}- [${t[2] === ' ' ? 'x' : ' '}] ${t[3]}`;
    return { line: next, delta: next.length - line.length };
  }
  const b = BULLET_RE.exec(line);
  const next = b ? `${b[1]}- [ ] ${b[2]}` : `${/^\s*/.exec(line)[0]}- [ ] ${line.trimStart()}`;
  return { line: next, delta: next.length - line.length };
}

// Enter dentro de uma lista: continua o item, ou encerra a lista se o item estiver vazio.
// Devolve null quando a linha não é de lista.
export function continueList(line) {
  const t = TASK_RE.exec(line);
  if (t) return t[3].trim() === '' ? { type: 'end' } : { type: 'continue', prefix: `${t[1]}- [ ] ` };
  const b = BULLET_RE.exec(line);
  if (b) return b[2].trim() === '' ? { type: 'end' } : { type: 'continue', prefix: `${b[1]}- ` };
  return null;
}

// ---------- Snippets ----------
// Variáveis: {data}, {hora} e {cursor} (onde o cursor fica depois de inserir)
export function expandSnippet(text, now = new Date()) {
  const date = now.toLocaleDateString(dateLocale);
  const time = now.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
  const out = text.replace(/\{(?:data|date)\}/g, date).replace(/\{(?:hora|time)\}/g, time);
  const i = out.indexOf('{cursor}');
  const clean = out.replace(/\{cursor\}/g, '');
  return { text: clean, caret: i === -1 ? clean.length : i };
}
