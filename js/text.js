// Funções de texto puras (sem DOM), fáceis de testar.

export const PHONE_MARKER = '--- 📞 LISTA DE TELEFONES DESTE QUADRO ---';

export function cleanFormatting(text) {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, i, arr) => line !== '' || (i > 0 && arr[i - 1] !== ''))
    .join('\n')
    .trim();
}

// Telefones brasileiros: exige DDD ou hífen, para não confundir com datas/CEPs/valores.
const PHONE_REGEX = /(?<!\d)(?:(?:(?:\+|00)?55[\s.-]?)?(?:\(\d{2}\)|\d{2})[\s.-]?9?\d{4}[\s.-]?\d{4}|9?\d{4}-\d{4})(?!\d)/g;

export function splitPhoneBlock(text) {
  const i = text.indexOf(PHONE_MARKER);
  return i === -1
    ? { body: text, hadBlock: false }
    : { body: text.slice(0, i).replace(/\s+$/, ''), hadBlock: true };
}

export function extractPhones(text) {
  const seen = new Map(); // dígitos normalizados -> primeira forma encontrada
  for (const m of text.match(PHONE_REGEX) || []) {
    let digits = m.replace(/\D/g, '');
    if (digits.length > 11 && digits.startsWith('0055')) digits = digits.slice(4);
    else if (digits.length > 11 && digits.startsWith('55')) digits = digits.slice(2);
    if (!seen.has(digits)) seen.set(digits, m.trim());
  }
  return [...seen.values()];
}

export function buildPhoneBlock(body, phones) {
  return `${body}\n\n${PHONE_MARKER}\n${phones.join('\n')}`;
}
