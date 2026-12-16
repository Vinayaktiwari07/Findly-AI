// Build a standalone demonstration from the same browser app. No network calls for weights or images.
import fs from 'node:fs';
const file = (p) => fs.readFileSync('../static/' + p);
const data = (p, type) => 'data:' + type + ';base64,' + file(p).toString('base64');
const assets = {
  './mark.svg': data('mark.svg', 'image/svg+xml'),
  './model/net.bin': data('model/net.bin', 'application/octet-stream'),
};
for (let k of fs.readdirSync('../static/items'))
  if (!k.startsWith('c')) assets['./items/' + k] = data('items/' + k, 'image/jpeg');
const css = file('app.css')
  .toString()
  .replaceAll('./campus.webp', data('campus.webp', 'image/webp'))
  .replaceAll('./dm.woff2', data('dm.woff2', 'font/woff2'));
const js = file('app.js')
  .toString()
  .replace(/<\/script/gi, '<\\/script');
let page = file('demo.html')
  .toString()
  .replace('./mark.svg', assets['./mark.svg'])
  .replace('<link rel="stylesheet" href="./app.css">', () => '<style>' + css + '</style>')
  .replace(
    '<script src="./app.js"></script>',
    () => '<script>window.FINDLY_ASSETS=' + JSON.stringify(assets) + '</script><script>' + js + '</script>',
  );
fs.writeFileSync('../Findly-Offline.html', page);
