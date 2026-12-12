import assert from 'node:assert/strict';
import { test } from 'vitest';
import { deriveKey, encryptText, decryptText, randomBytes, toB64, fromB64 } from '../js/crypto.js';
import * as privacy from '../js/privacy.js';

test('base64 faz o caminho de ida e volta', () => {
  const bytes = randomBytes(40000);
  assert.deepEqual(fromB64(toB64(bytes)), bytes);
});

test('cifra e decifra; senha errada falha; cada cifragem usa IV novo', async () => {
  const salt = randomBytes(16);
  const key = await deriveKey('senha-ç', salt, 1000);
  const a = await encryptText(key, 'Olá, mundo 🔒');
  const b = await encryptText(key, 'Olá, mundo 🔒');
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
  assert.equal(await decryptText(key, a.iv, a.data), 'Olá, mundo 🔒');
  const wrong = await deriveKey('outra', salt, 1000);
  await assert.rejects(() => decryptText(wrong, a.iv, a.data));
});

test('quadro com senha: o texto puro nunca vai para o estado serializado', async () => {
  const tab = { id: 'x1', name: 'Segredo', content: 'texto-secreto-123', locked: false, cipher: null };
  const state = { tabs: [tab] };
  await privacy.setPassword(tab, 'abcd');
  assert.equal(tab.locked, true);
  const saved = await privacy.serializeState(state);
  assert.equal(saved.tabs[0].content, '');
  assert.ok(!JSON.stringify(saved).includes('texto-secreto-123'));
  assert.ok(!JSON.stringify(privacy.serializeSync(state)).includes('texto-secreto-123'));

  privacy.lockNow(tab);
  assert.equal(privacy.isLockedView(tab), true);
  assert.equal(tab.content, '');
  assert.equal(await privacy.unlock(tab, 'errada'), false);
  assert.equal(await privacy.unlock(tab, 'abcd'), true);
  assert.equal(tab.content, 'texto-secreto-123');
  assert.equal(privacy.isLockedView(tab), false);

  privacy.removeLock(tab);
  assert.equal(tab.locked, false);
  assert.equal(tab.cipher, null);
});
