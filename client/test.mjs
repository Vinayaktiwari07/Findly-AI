import test from 'node:test';
import assert from 'node:assert/strict';
import QR from 'qrcode';
import jsQR from 'jsqr';
import { score, hasText, cos, closest } from './src/score.mjs';
import { sandbox } from './src/sandbox.mjs';
import examples from '../static/model/examples.json' with { type: 'json' };
import jpeg from 'jpeg-js';
import { loadEncoder } from './vision.mjs';
import fs from 'node:fs';
const a = {
  kind: 'lost',
  category: 'Watches',
  title: 'a dark smartwatch',
  description: 'black square watch',
  place: 'Central Library',
  at: 1,
};
test('Missing photo, synonyms, temporal penalty and conflicting categories', () => {
  const b = { ...a, kind: 'found', at: 3600000 };
  const c = score(a, b);
  assert.equal(c.parts.Photo, undefined);
  assert.ok(hasText(a, 'wristwatch'));
  assert.ok(c.score > 90);
  assert.ok(score({ ...a, at: 86400000 }, b).score < c.score);
  assert.ok(score(a, { ...b, category: 'Bags' }).score < c.score);
});
test('Generate a QR bitmap and recover its original opaque payload', () => {
  const value = 'FLY-FF913938ADDBADC656000000';
  const qr = QR.create(value);
  const size = (qr.modules.size + 8) * 5;
  const image = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < qr.modules.size; y++)
    for (let x = 0; x < qr.modules.size; x++)
      if (qr.modules.get(y, x))
        for (let j = 0; j < 5; j++)
          for (let k = 0; k < 5; k++) {
            let o = 4 * ((20 + 5 * y + j) * size + 20 + 5 * x + k);
            image.fill(0, o, o + 3);
          }
  assert.equal(jsQR(image, size, size).data, value);
});
test('On-device model runs on a fresh photo and produces a normalized representation', async () => {
  const read = (n) => fs.readFileSync('../static/' + n);
  const b = read('model/net.bin');
  const enc = await loadEncoder(
    JSON.parse(read('model/net.json')),
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
  );
  const v = enc(jpeg.decode(read('items/a0.jpg'), { useTArray: true }));
  assert.equal(v.length, 256);
  assert.ok(cos(v, examples.a0) > 0.999);
  assert.equal(closest(v, examples).cat, 'Watches');
});
const act = (op, p = {}) => sandbox('action', { op, ...p });
test('Fictional campus, two roles, one-time handover and automatic notifications', async () => {
  await act('reset');
  let i = (await sandbox('items', { scope: 'all', q: 'smartwatch' })).rows.find((r) => r.kind === 'found');
  assert.ok(i);
  assert.equal(i.secret, undefined);
  const linked = (await sandbox('matches/' + i.id))[0].item.id;
  const c = await act('claim', { id: i.id, proof: 'Star under the strap', linked });
  await act('switch');
  await act('approve', { id: c.id, note: 'Matches the engraving' });
  assert.equal((await sandbox('state')).claims[0].code, undefined);
  await act('switch');
  const s = await sandbox('state');
  assert.equal(s.claims[0].code.length, 6);
  await act('switch');
  await act('confirm', { id: c.id, code: s.claims[0].code });
  await assert.rejects(() => act('confirm', { id: c.id, code: s.claims[0].code }));
  assert.equal((await sandbox('state')).stats.returned, 1);
});
test('QR tag creation, owner alert and revocation', async () => {
  await act('reset');
  await act('tag', { title: 'Desk accessory' });
  const t = (await sandbox('state')).tags[0];
  await act('scan', { code: t.token, place: 'Block 34' });
  assert.match((await sandbox('state')).notices[0].body, /Block 34/);
  await act('revoke', { id: t.id });
  await assert.rejects(() => act('scan', { code: t.token, place: 'Block 34' }));
});
test('Photo retrieval, filtered item lists and bookmarks', async () => {
  await act('reset');
  let r = await sandbox('visual', { image: './items/a0.jpg' });
  assert.equal(r.results[0].item.title, 'Black smartwatch');
  const { id } = await act('post', { ...a, image: './items/b0.jpg' });
  await act('save', { id });
  assert.equal((await sandbox('items', { scope: 'saved' })).total, 1);
  assert.ok((await sandbox('matches/' + id))[0].score > 0);
});
