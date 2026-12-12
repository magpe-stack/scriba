import { tr, isEnglish } from './i18n.js';
// Extratores de dados no texto: telefones, e-mails, links, CPF/CNPJ, valores em R$ e datas.
// Funções puras (sem DOM). Cada ocorrência: { type, start, end, value, key }.

// ---------- Telefones (Brasil): exige DDD ou hífen, para não confundir com datas, CEPs e valores ----------
const PHONE_RE =
  /(?<!\d)(?:(?:(?:\+|00)?55[\s.-]?)?(?:\(\d{2}\)|\d{2})[\s.-]?9?\d{4}[\s.-]?\d{4}|9?\d{4}-\d{4})(?!\d)/g;

// Dígitos sem o código do país: 55 11 98765-4321 e 11987654321 são o mesmo número
export function phoneDigits(value) {
  let d = value.replace(/\D/g, '');
  if (d.length > 11 && d.startsWith('0055')) d = d.slice(4);
  else if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  return d;
}

// Para ligar e abrir no WhatsApp (só com DDD)
export function phoneInfo(value) {
  const digits = phoneDigits(value);
  const hasDdd = digits.length === 10 || digits.length === 11;
  return { digits, tel: hasDdd ? `+55${digits}` : digits, whatsapp: hasDdd ? `55${digits}` : null };
}

// ---------- CPF e CNPJ (só aceita os que têm dígitos verificadores corretos) ----------
function validCpf(d) {
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  for (const n of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Number(d[i]) * (n + 1 - i);
    const dv = ((sum * 10) % 11) % 10;
    if (dv !== Number(d[n])) return false;
  }
  return true;
}

function validCnpj(d) {
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = (n) => {
    const weights = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, w, i) => acc + Number(d[i]) * w, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

const DOC_RE = /(?<![\d.\/-])(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14}|\d{11})(?!\d)/g;
const looksLikePhone = (d) => /^[1-9]\d9\d{8}$/.test(d); // 11 dígitos sem pontuação: DDD + 9 + número

// ---------- Datas ----------
function validDate(d, m, y) {
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  if (year < 1900 || year > 2100) return false;
  const dt = new Date(year, Number(m) - 1, Number(d));
  return dt.getMonth() === Number(m) - 1 && dt.getDate() === Number(d);
}

const DATE_FULL_RE = /(?<![\d\/.-])(0?[1-9]|[12]\d|3[01])[\/.-](0?[1-9]|1[0-2])[\/.-](\d{4}|\d{2})(?![\d])/g;
const DATE_SHORT_RE = /(?<![\d\/.-])(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])(?![\d\/])/g;

// ---------- Definições ----------
const MAX_PER_TYPE = 2000;

function* scan(re, text) {
  re.lastIndex = 0;
  let m;
  let n = 0;
  while ((m = re.exec(text)) !== null && n++ < MAX_PER_TYPE) {
    if (m[0] === '') {
      re.lastIndex++;
      continue;
    }
    yield m;
  }
}

function trimUrl(raw) {
  let u = raw.replace(/[.,;:!?'"»\]}]+$/u, '');
  // fecha parêntese só se ele abriu dentro do link
  while (u.endsWith(')') && (u.match(/\(/g) || []).length < (u.match(/\)/g) || []).length) u = u.slice(0, -1);
  return u;
}

export const EXTRACTORS = [
  {
    id: 'url',
    label: tr('Links'),
    plural: 'links',
    singular: 'link',
    emoji: '🔗',
    block: 'LISTA DE LINKS DESTE QUADRO',
    blockEn: 'LIST OF LINKS FROM THIS BOARD',
    find(text) {
      const out = [];
      for (const m of scan(/(?<![\p{L}\p{N}@])(?:https?:\/\/|www\.)[^\s<>"'`]+/giu, text)) {
        const value = trimUrl(m[0]);
        if (value.length > 4)
          out.push({
            start: m.index,
            end: m.index + value.length,
            value,
            key: value.toLowerCase().replace(/\/+$/, '')
          });
      }
      return out;
    }
  },
  {
    id: 'email',
    label: tr('E-mails'),
    plural: 'e-mails',
    singular: 'e-mail',
    emoji: '✉️',
    block: 'LISTA DE E-MAILS DESTE QUADRO',
    blockEn: 'LIST OF EMAILS FROM THIS BOARD',
    find(text) {
      const out = [];
      for (const m of scan(
        /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/giu,
        text
      )) {
        out.push({ start: m.index, end: m.index + m[0].length, value: m[0], key: m[0].toLowerCase() });
      }
      return out;
    }
  },
  {
    id: 'doc',
    label: tr('CPF e CNPJ'),
    plural: 'documentos',
    singular: 'documento',
    emoji: '🪪',
    block: 'LISTA DE CPF E CNPJ DESTE QUADRO',
    blockEn: 'LIST OF CPF AND CNPJ FROM THIS BOARD',
    find(text) {
      const out = [];
      for (const m of scan(DOC_RE, text)) {
        const digits = m[0].replace(/\D/g, '');
        const formatted = /\D/.test(m[0]);
        if (!formatted && digits.length === 11 && looksLikePhone(digits)) continue;
        if (digits.length === 11 ? validCpf(digits) : validCnpj(digits)) {
          out.push({ start: m.index, end: m.index + m[0].length, value: m[0], key: digits });
        }
      }
      return out;
    }
  },
  {
    id: 'phone',
    label: tr('Telefones'),
    plural: 'telefones',
    singular: 'telefone',
    emoji: '📞',
    block: 'LISTA DE TELEFONES DESTE QUADRO',
    blockEn: 'LIST OF PHONE NUMBERS FROM THIS BOARD',
    find(text) {
      const out = [];
      for (const m of scan(PHONE_RE, text)) {
        out.push({ start: m.index, end: m.index + m[0].length, value: m[0].trim(), key: phoneDigits(m[0]) });
      }
      return out;
    }
  },
  {
    id: 'money',
    label: tr('Valores em R$'),
    plural: 'valores',
    singular: 'valor',
    emoji: '💰',
    block: 'LISTA DE VALORES DESTE QUADRO',
    blockEn: 'LIST OF AMOUNTS FROM THIS BOARD',
    find(text) {
      const out = [];
      for (const m of scan(/R\$\s*(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?(?![\d])/g, text)) {
        out.push({ start: m.index, end: m.index + m[0].length, value: m[0], key: m[0].replace(/\s+/g, '') });
      }
      return out;
    }
  },
  {
    id: 'date',
    label: tr('Datas'),
    plural: 'datas',
    singular: 'data',
    emoji: '📅',
    block: 'LISTA DE DATAS DESTE QUADRO',
    blockEn: 'LIST OF DATES FROM THIS BOARD',
    find(text) {
      const out = [];
      for (const m of scan(DATE_FULL_RE, text)) {
        if (validDate(m[1], m[2], m[3]))
          out.push({
            start: m.index,
            end: m.index + m[0].length,
            value: m[0],
            key: `${+m[1]}/${+m[2]}/${m[3].length === 2 ? 2000 + +m[3] : m[3]}`
          });
      }
      for (const m of scan(DATE_SHORT_RE, text)) {
        if (validDate(m[1], m[2], '2024'))
          out.push({ start: m.index, end: m.index + m[0].length, value: m[0], key: `${+m[1]}/${+m[2]}` });
      }
      return out;
    }
  }
];

export const EXTRACTOR_IDS = EXTRACTORS.map((e) => e.id);
export const extractorById = (id) => EXTRACTORS.find((e) => e.id === id);

// Todas as ocorrências dos tipos pedidos, sem sobreposição (a ordem de EXTRACTORS dá a prioridade)
export function findEntities(text, ids = EXTRACTOR_IDS) {
  const taken = new Uint8Array(text.length);
  const out = [];
  for (const ex of EXTRACTORS) {
    if (!ids.includes(ex.id)) continue;
    for (const hit of ex.find(text)) {
      let free = true;
      for (let i = hit.start; i < hit.end; i++)
        if (taken[i]) {
          free = false;
          break;
        }
      if (!free) continue;
      taken.fill(1, hit.start, hit.end);
      out.push({ type: ex.id, ...hit });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

// ---------- Listas geradas no quadro ----------
// O bloco é o título "--- 📞 LISTA DE ... ---" mais as linhas seguintes, até a primeira linha em branco.
const ANY_BLOCK_RE = /^--- \S+ (?:LISTA DE .+ DESTE QUADRO|LIST OF .+ FROM THIS BOARD) ---$/;

export const blockMarker = (id) => {
  const ex = extractorById(id);
  return `--- ${ex.emoji} ${isEnglish ? ex.blockEn : ex.block} ---`;
};

// O mesmo bloco em qualquer idioma (para atualizar uma lista criada com outro idioma)
const markersOf = (id) => {
  const ex = extractorById(id);
  return [`--- ${ex.emoji} ${ex.block} ---`, `--- ${ex.emoji} ${ex.blockEn} ---`];
};

function blockRange(lines, markers) {
  const at = lines.findIndex((l) => markers.includes(l.trim()));
  if (at === -1) return null;
  let end = at + 1;
  while (end < lines.length && lines[end].trim() !== '') end++;
  return { at, end };
}

// O texto sem as listas geradas (para que elas não sejam lidas de novo como dados)
export function stripBlocks(text) {
  const lines = text.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (ANY_BLOCK_RE.test(lines[i].trim())) {
      while (i + 1 < lines.length && lines[i + 1].trim() !== '') i++;
      continue;
    }
    out.push(lines[i]);
  }
  return out.join('\n');
}

// Valores únicos (na ordem em que aparecem), ignorando as listas geradas
export function uniqueValues(text, id) {
  const seen = new Map();
  for (const hit of findEntities(stripBlocks(text), [id])) {
    if (!seen.has(hit.key)) seen.set(hit.key, hit.value);
  }
  return [...seen.values()];
}

// Atualiza a lista no lugar (se já existir) ou a acrescenta ao fim do texto
export function upsertBlock(text, id, values) {
  const marker = blockMarker(id);
  const block = [marker, ...values];
  const lines = text.split('\n');
  const range = blockRange(lines, markersOf(id));
  if (range) {
    lines.splice(range.at, range.end - range.at, ...block);
    return { text: lines.join('\n'), replaced: true };
  }
  const body = text.replace(/\s+$/, '');
  return { text: `${body}${body ? '\n\n' : ''}${block.join('\n')}`, replaced: false };
}

// ---------- Formatos auxiliares (menu de ações) ----------
// 05/03/26 -> 2026-03-05 (sem ano, usa o ano atual)
export function dateIso(value) {
  const m = /^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?$/.exec(value.trim());
  if (!m) return value;
  const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : new Date().getFullYear();
  return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

// R$ 1.234,56 -> 1234,56
export const moneyNumber = (value) => value.replace(/R\$\s*/, '').replace(/\./g, '');

export const onlyDigits = (value) => value.replace(/\D/g, '');

export const normalizeUrl = (value) => (/^https?:\/\//i.test(value) ? value : `https://${value}`);
