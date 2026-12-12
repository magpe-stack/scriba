// Idiomas: pt-BR (padrão) e English. As chaves são os próprios textos em português;
// quando não há tradução, o texto em português é usado.
import { en } from './lang/en.js';

const SUPPORTED = ['pt-BR', 'en'];

function detect() {
  if (globalThis.__SCRIBA_LANG) return globalThis.__SCRIBA_LANG;
  if (typeof window === 'undefined') return 'pt-BR'; // testes em Node
  try {
    const saved = localStorage.getItem('scriba_lang');
    if (SUPPORTED.includes(saved)) return saved;
  } catch (_) {
    /* sem localStorage */
  }
  return (navigator.language || 'pt-BR').toLowerCase().startsWith('pt') ? 'pt-BR' : 'en';
}

export const lang = SUPPORTED.includes(detect()) ? detect() : 'pt-BR';
export const isEnglish = lang === 'en';
export const dateLocale = isEnglish ? 'en-US' : 'pt-BR';

export function tr(key, params) {
  let s = isEnglish && en[key] !== undefined ? en[key] : key;
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
  return s;
}

export function setLang(next) {
  try {
    localStorage.setItem('scriba_lang', next);
  } catch (_) {
    /* ignora */
  }
}

// Traduz o HTML estático: texto e atributos, procurando pelo texto original em português
const ATTRS = ['aria-label', 'title', 'placeholder', 'data-tip', 'alt', 'content'];
export function translateDom(root = document) {
  document.documentElement.lang = isEnglish ? 'en' : 'pt-BR';
  if (!isEnglish) return;
  const walker = document.createTreeWalker(root.body || root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const raw = n.nodeValue;
    const key = raw.trim().replace(/\s+/g, ' ');
    if (key && en[key] !== undefined) n.nodeValue = raw.replace(raw.trim(), en[key]);
  }
  for (const el of (root.body || root).querySelectorAll('*')) {
    for (const a of ATTRS) {
      if (!el.hasAttribute(a) || (a === 'content' && el.tagName !== 'META')) continue;
      const v = el.getAttribute(a);
      if (en[v] !== undefined) el.setAttribute(a, en[v]);
    }
  }
  if (en[document.title] !== undefined) document.title = en[document.title];
}
