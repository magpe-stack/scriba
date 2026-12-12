import assert from 'node:assert/strict';
import { test } from 'vitest';
import { normalizeState, createDefaultState, mergeStates } from '../js/state.js';

test('estado padrão tem quadros e um quadro ativo válido', () => {
  const s = normalizeState(createDefaultState());
  assert.ok(s.tabs.length >= 1);
  assert.ok(s.tabs.some((t) => t.id === s.activeId));
});

test('normalizeState rejeita lixo e mantém quadros mínimos', () => {
  for (const bad of [null, 42, 'x']) assert.equal(normalizeState(bad), null);
  assert.equal(normalizeState({ tabs: 'oops' }), null);
  for (const bad of [{ tabs: [null, 1, {}] }]) {
    const s = normalizeState(bad);
    assert.ok(s.tabs.length >= 1);
  }
});

test('cadeado só vale com texto cifrado completo', () => {
  const s = normalizeState({ tabs: [{ id: 'a', name: 'A', content: 'segredo', locked: true, cipher: { salt: 's' } }] });
  assert.equal(s.tabs[0].locked, false);
  const ok = normalizeState({
    tabs: [
      { id: 'a', name: 'A', content: 'segredo', locked: true, cipher: { salt: 's', iv: 'i', data: 'd', iter: 1000 } }
    ]
  });
  assert.equal(ok.tabs[0].locked, true);
  assert.equal(ok.tabs[0].content, '');
});

test('mergeStates: vence o quadro mais novo e exclusões contam', () => {
  const now = Date.now();
  const a = normalizeState({
    tabs: [
      { id: 'a', name: 'A', content: 'velho', updatedAt: now - 100 },
      { id: 'b', name: 'B', content: 'b', updatedAt: now - 100 }
    ],
    activeId: 'a'
  });
  const b = normalizeState({
    tabs: [
      { id: 'a', name: 'A', content: 'novo', updatedAt: now - 50 },
      { id: 'b', name: 'B', content: 'b', updatedAt: now - 10, deletedAt: now - 10 }
    ],
    activeId: 'a'
  });
  const m = mergeStates(a, b);
  assert.equal(m.tabs.find((t) => t.id === 'a').content, 'novo');
  assert.ok(m.tabs.find((t) => t.id === 'b').deletedAt > 0);
});
