import catalog from '../../static/catalog.json' with { type: 'json' };
import lexicon from '../../static/model/lexicon.json' with { type: 'json' };
export const { classes, places, aliases, samples } = catalog;
const alias = Object.fromEntries(
  Object.entries(aliases).flatMap(([k, v]) => v.split(' ').map((a) => [a, k])),
);
const stop = new Set(
  'the left lost found have with and this from for near about small case last item yesterday today there its was where has that some main very had seen please campus'.split(
    ' ',
  ),
);
function words(s) {
  return [
    ...new Set(
      (s.toLowerCase().match(/[a-z0-9]+/g) || [])
        .filter((v) => v.length > 1 && !stop.has(v))
        .map((v) => alias[v] || v),
    ),
  ];
}
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const cos = (a, b) =>
  Math.max(0, Math.min(1, dot(a, b) / Math.sqrt((dot(a, a) || 1) * (dot(b, b) || 1))));
function semantics(t) {
  return t
    .map((w) => lexicon[w])
    .filter(Boolean)
    .reduce((a, b) => a.map((x, i) => x + b[i]), Array(512).fill(0));
}
export function hasText(r, q) {
  const s = [r.title, r.description, r.place, r.category, r.ref].join(' ').toLowerCase();
  const t = words(s);
  return q
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((w) => s.includes(w) || t.includes(alias[w] || w));
}
export function score(a, b) {
  const v = {},
    weight = { Photo: 45, Text: 25, Location: 10, Category: 13, Time: 7 };
  if (a.vector && b.vector) v.Photo = cos(a.vector, b.vector);
  const [x, y] = [a, b].map((o) => words(o.title + ' ' + o.description));
  const overlap = x.filter((w) => y.includes(w)).length / Math.sqrt(Math.max(1, x.length * y.length));
  const xx = semantics(x),
    yy = semantics(y);
  v.Text = xx.some(Boolean) && yy.some(Boolean) ? 0.6 * cos(xx, yy) + 0.4 * overlap : overlap;
  if (a.category != 'Other' && b.category != 'Other') v.Category = Number(a.category === b.category);
  if (a.place != 'Other' && b.place != 'Other') {
    const [p, q] = [places[a.place], places[b.place]];
    v.Location = Math.exp(-Math.hypot(p[0] - q[0], p[1] - q[1]) / 420);
  }
  const days = ((a.at - b.at) * (a.kind === 'found' ? 1 : -1)) / 86400000;
  v.Time = Math.exp(-Math.abs(days) / 5) * (days < -0.25 ? 0.35 : 1);
  const keys = Object.keys(v);
  return {
    score: Math.round(
      (100 * keys.reduce((s, k) => s + weight[k] * v[k], 0)) / keys.reduce((s, k) => s + weight[k], 0),
    ),
    parts: Object.fromEntries(keys.map((k) => [k, Math.round(100 * v[k])])),
  };
}
export function closest(v, examples) {
  return samples
    .map((s, i) => ({ cat: s[1], score: cos(v, examples['a' + i]) }))
    .sort((a, b) => b.score - a.score)[0];
}
