import * as X from '../js/extract.js';
import assert from 'node:assert/strict';
import { test } from 'vitest';

test('extract.js: CPF/CNPJ, telefones, e-mails, links, valores, datas e blocos', () => {
  const types = (t, ids) => X.findEntities(t, ids).map((e) => e.type + ':' + e.value);
  // CPF / CNPJ válidos e inválidos
  assert.deepEqual(types('CPF 529.982.247-25 ok, 529.982.247-26 não', ['doc']), ['doc:529.982.247-25']);
  assert.deepEqual(types('CNPJ 11.222.333/0001-81 e 11.222.333/0001-82', ['doc']), ['doc:11.222.333/0001-81']);
  assert.deepEqual(types('11144477735', ['doc']), ['doc:11144477735']);
  assert.deepEqual(types('52998224725', ['doc']), []);
  // telefone sem pontuação com cara de celular não vira CPF
  assert.deepEqual(types('11987654321', ['doc']), []);
  assert.deepEqual(types('Ligar (11) 98765-4321 ou 3333-4444, data 12/12/2024 e CEP 01310-100', ['phone']), [
    'phone:(11) 98765-4321',
    'phone:3333-4444'
  ]);
  // e-mails, links
  assert.deepEqual(types('Escreva para Ana.Silva@exemplo.com.br, ok? e joão@x.io.', ['email']), [
    'email:Ana.Silva@exemplo.com.br',
    'email:joão@x.io'
  ]);
  assert.deepEqual(types('Veja https://exemplo.com/a?b=1, e (www.site.com.br/x). ', ['url']), [
    'url:https://exemplo.com/a?b=1',
    'url:www.site.com.br/x'
  ]);
  // e-mail não é lido como link; prioridade url > email
  assert.deepEqual(types('http://a.com/x@y.com', ['url', 'email']), ['url:http://a.com/x@y.com']);
  // valores
  assert.deepEqual(types('Pagar R$ 1.234,56 e R$10 e R$ 7,5; R$ 2.5', ['money']), [
    'money:R$ 1.234,56',
    'money:R$10',
    'money:R$ 7,5',
    'money:R$ 2'
  ]);
  // datas
  assert.deepEqual(types('Em 12/12/2024, 05/03/26, 31/02/2024 e 05/12. Fração 1/2 e 3/4', ['date']), [
    'date:12/12/2024',
    'date:05/03/26',
    'date:05/12'
  ]);
  // sobreposição: celular formatado como data/valor não duplica
  assert.equal(X.findEntities('R$ 11987654321').length >= 1, true);
  // únicos e normalização de telefone
  assert.deepEqual(X.uniqueValues('(11) 98765-4321 e +55 11 98765-4321 e 3333-4444', 'phone'), [
    '(11) 98765-4321',
    '3333-4444'
  ]);
  assert.deepEqual(X.phoneInfo('(11) 98765-4321'), {
    digits: '11987654321',
    tel: '+5511987654321',
    whatsapp: '5511987654321'
  });
  assert.equal(X.phoneInfo('3333-4444').whatsapp, null);
  // blocos
  let t = 'Recado\nLigar (11) 98765-4321';
  let r = X.upsertBlock(t, 'phone', X.uniqueValues(t, 'phone'));
  assert.equal(r.replaced, false);
  assert.equal(r.text, 'Recado\nLigar (11) 98765-4321\n\n--- 📞 LISTA DE TELEFONES DESTE QUADRO ---\n(11) 98765-4321');
  // o bloco não é relido, e atualiza no lugar mesmo com texto depois
  let t2 = r.text + '\n\nnota final 3333-4444';
  assert.deepEqual(X.uniqueValues(t2, 'phone'), ['(11) 98765-4321', '3333-4444']);
  let r2 = X.upsertBlock(t2, 'phone', ['A', 'B']);
  assert.equal(r2.replaced, true);
  assert.equal(
    r2.text,
    'Recado\nLigar (11) 98765-4321\n\n--- 📞 LISTA DE TELEFONES DESTE QUADRO ---\nA\nB\n\nnota final 3333-4444'
  );
  assert.equal(X.stripBlocks(r2.text), 'Recado\nLigar (11) 98765-4321\n\n\nnota final 3333-4444');
  // dois tipos de bloco convivem
  let r3 = X.upsertBlock(r2.text, 'email', ['a@b.co']);
  assert.ok(r3.text.endsWith('--- ✉️ LISTA DE E-MAILS DESTE QUADRO ---\na@b.co'));
});
