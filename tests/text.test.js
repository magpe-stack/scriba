import * as T from '../js/text.js';
import assert from 'node:assert/strict';
import { test } from 'vitest';

test('text.js: busca, substituição, transformações, tarefas e snippets', () => {
  assert.equal(T.fold('Ação Ônibus'), 'acao onibus');
  assert.equal(T.fold('Ação').length, 4);
  assert.deepEqual(T.findMatches('Foo foo FOO', 'foo').matches.length, 3);
  assert.deepEqual(T.findMatches('Foo foo FOO', 'foo', { caseSensitive: true }).matches.length, 1);
  assert.equal(T.findMatches('a(b', '(', { regex: true }).error, 'Expressão regular inválida');
  assert.equal(T.findMatches('a.b', '.', {}).matches.length, 1);
  assert.deepEqual(T.replaceAllIn('João 11 e Maria 22', '(\\p{L}+) (\\d+)', '$2-$1', { regex: true }), {
    text: '11-João e 22-Maria',
    count: 2
  });
  assert.equal(T.replaceAllIn('a.b.c', '.', '-').text, 'a-b-c');
  assert.equal(T.applyTransform('upper', 'ação'), 'AÇÃO');
  assert.equal(T.applyTransform('title', 'JOÃO da silva (ana)'), 'João Da Silva (Ana)');
  assert.equal(T.applyTransform('sort-asc', 'b\na\nÁ\n10\n9'), '9\n10\na\nÁ\nb');
  assert.equal(T.applyTransform('dedupe', 'a\nb\na\n\n\nb'), 'a\nb\n\n');
  assert.equal(T.applyTransform('number', 'x\n\ny'), '1. x\n\n2. y');
  assert.equal(T.applyTransform('tasks', 'a\n- b\n- [x] c'), '- [ ] a\n- [ ] b\n- [ ] c');
  assert.equal(T.applyTransform('slug', '  Ação Rápida! 2026 '), 'acao-rapida-2026');
  assert.equal(T.applyTransform('join', 'a\n b \n\nc'), 'a b c');
  assert.equal(T.cleanPasted('a b  \r\n\r\n\r\n\r\nc​\n\n'), 'a b\n\nc');
  assert.deepEqual(T.countTasks('- [ ] a\n- [x] b\ntexto\n  - [X] c'), { total: 3, done: 2 });
  assert.equal(T.toggleTaskLine('- [ ] a').line, '- [x] a');
  assert.equal(T.toggleTaskLine('- [x] a').line, '- [ ] a');
  assert.equal(T.toggleTaskLine('coisa').line, '- [ ] coisa');
  assert.equal(T.toggleTaskLine('  - item').line, '  - [ ] item');
  assert.deepEqual(T.continueList('- [x] feito'), { type: 'continue', prefix: '- [ ] ' });
  assert.deepEqual(T.continueList('- [ ] '), { type: 'end' });
  assert.deepEqual(T.continueList('- item'), { type: 'continue', prefix: '- ' });
  assert.equal(T.continueList('texto'), null);
  const e = T.expandSnippet('Ligar {cursor} em {data}', new Date(2026, 11, 11, 9, 5));
  assert.equal(e.text, 'Ligar  em 11/12/2026');
  assert.equal(e.caret, 6);
});
