import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'vitest';
import { tr } from '../js/i18n.js';
import { en } from '../js/lang/en.js';

test('em português (padrão) tr devolve o texto e preenche parâmetros', () => {
  assert.equal(tr('Novo quadro'), 'Novo quadro');
  assert.equal(tr('Quadro {n}', { n: 3 }), 'Quadro 3');
  assert.equal(tr('{a} de {b}', { a: 1 }), '1 de {b}');
});

test('todo texto passado a tr() nos arquivos tem tradução em inglês', () => {
  const missing = new Set();
  for (const f of readdirSync(new URL('../js/', import.meta.url))) {
    if (!f.endsWith('.js') || f === 'i18n.js') continue;
    const src = readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/\btr\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) {
      const key = m[2].replace(/\\'/g, "'").replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
      if (!(key in en)) missing.add(`${f}: ${key}`);
    }
  }
  assert.deepEqual([...missing], []);
});

test('traduções mantêm os mesmos {parâmetros} do original', () => {
  const params = (s) =>
    [...s.matchAll(/\{(\w+)\}/g)]
      .map((m) => m[1])
      .sort()
      .join(',');
  for (const [k, v] of Object.entries(en)) {
    if (k.includes('{') || v.includes('{')) {
      const pk = params(k).replace(/\bdata\b|\bhora\b/g, (x) => ({ data: 'date', hora: 'time' })[x]);
      assert.equal(params(v), pk, k);
    }
  }
});
