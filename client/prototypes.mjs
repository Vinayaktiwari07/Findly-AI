import fs from 'node:fs';
import jpeg from 'jpeg-js';
import { loadEncoder } from './vision.mjs';
const bin = fs.readFileSync('../static/model/net.bin');
const enc = await loadEncoder(
  JSON.parse(fs.readFileSync('../static/model/net.json')),
  bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength),
);
const out = {};
for (let l of 'abc')
  for (let i = 0; i < 12; i++) {
    const key = l + i;
    out[key] = enc(jpeg.decode(fs.readFileSync('../static/items/' + key + '.jpg'), { useTArray: true }));
  }
fs.writeFileSync('../static/model/examples.json', JSON.stringify(out));
console.log('Examples', Object.keys(out).length, out.a0.length);
