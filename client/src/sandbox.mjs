// Single-browser simulation only. Real authorization and codes live in server/main.py.
import { samples, score, hasText, cos, closest } from './score.mjs';
import examples from '../../static/model/examples.json' with { type: 'json' };
import { loadEncoder } from '../vision.mjs';
import model from '../../static/model/net.json' with { type: 'json' };
const id = () => crypto.randomUUID().replaceAll('-', '').slice(0, 24);
const asset = (f) => './items/' + f + '.jpg';
const day = 86400000;
const people = {
  s: { id: 's', name: 'Aarav', admin: false },
  a: { id: 'a', name: 'Campus desk', admin: true },
};
function seed() {
  const now = Date.now();
  const items = samples.map(([title, category, place, description], i) => ({
    id: id(),
    title,
    category,
    place,
    description,
    owner: i === 7 ? 's' : 'f',
    image: asset('a' + i),
    vector: examples['a' + i],
    kind: [1, 3, 4, 7, 9, 11].includes(i) ? 'lost' : 'found',
    created: now - i * 3600000,
    at: now - [8, 24, 45, 80, 120, 162, 243, 440, 601, 960, 1350, 1600][i] * 60000,
    status: 'Open',
    secret:
      i === 0
        ? 'A tiny star etched below the lower strap.'
        : 'Check the identifying mark at the campus desk.',
  }));
  for (const [i, title, description] of [
    [0, 'Black watch with rubber strap', 'Misplaced a dark square smartwatch near a library desk.'],
    [1, 'Olive canvas bag', 'Green backpack with a tan patch found on a bench.'],
    [2, 'White Bluetooth buds', 'Lost a pair of earbuds with their white charging box.'],
  ]) {
    const old = items[i];
    if (i === 1) old.kind = 'found';
    items.push({
      ...old,
      id: id(),
      image: asset('b' + i),
      vector: examples['b' + i],
      title,
      description,
      owner: i === 0 ? 's' : 'f',
      kind: old.kind === 'found' ? 'lost' : 'found',
      created: now - (3 + i) * day,
      at: now - (3 + i) * day,
    });
  }
  return {
    actor: 's',
    items,
    tags: [],
    saved: { s: [], a: [] },
    claims: [],
    notices: [
      {
        id: id(),
        owner: 's',
        item: items[0].id,
        body: 'Possible match · Black smartwatch at Central Library',
        created: now - 240000,
        seen: false,
      },
    ],
    events: [
      {
        created: now - 240000,
        action: 'Match notified',
        ref: items[0].id.slice(0, 6).toUpperCase(),
        name: 'Findly',
      },
    ],
  };
}
const dbName = 'findly-demonstration-v1';
let db,
  memory,
  volatile = false;
async function storage(write) {
  if (volatile) {
    if (write) memory = structuredClone(write);
    return structuredClone(memory);
  }
  try {
    if (!db)
      db = await new Promise((ok, err) => {
        let r = indexedDB.open(dbName, 1);
        r.onupgradeneeded = () => r.result.createObjectStore('workspace');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => err(r.error);
      });
    return await new Promise((ok, err) => {
      const tx = db.transaction('workspace', write ? 'readwrite' : 'readonly');
      const store = tx.objectStore('workspace');
      const r = write ? store.put(write, 'app') : store.get('app');
      tx.oncomplete = () => ok(r.result);
      tx.onabort = () => err(tx.error);
    });
  } catch (e) {
    if (!db) {
      volatile = true;
      return storage(write);
    }
    throw Error('Browser storage is full or unavailable. Remove site data or use a different profile.');
  }
}
async function embed(url) {
  if (url.startsWith('./items/')) return examples[url.split('/').pop().split('.')[0]];
  const image = new Image();
  image.src = url;
  await image.decode();
  const bytes = await fetch(globalThis.FINDLY_ASSETS?.['./model/net.bin'] || './model/net.bin').then((r) =>
    r.arrayBuffer(),
  );
  const modelFn = await loadEncoder(model, bytes);
  return modelFn(image);
}
export async function sandbox(path, p = {}) {
  let z = await storage();
  if (!z) {
    z = seed();
    await storage(z);
  }
  const { actor, items, claims, tags, notices, events } = z,
    user = people[actor],
    admin = user.admin,
    saved = z.saved[actor];
  const now = Date.now(),
    find = (i) => items.find((x) => x.id === i);
  const visible = (x) => admin || x.owner === actor || ['Open', 'Reserved'].includes(x.status);
  const clean = (x) => ({
    ...x,
    mine: x.owner === actor,
    secret: admin || x.owner === actor ? x.secret : undefined,
    ref: x.id.slice(0, 6).toUpperCase(),
  });
  const notify = (owner, body, item) =>
    notices.unshift({ id: id(), owner, body, item, created: now, seen: false });
  const rank = (q) =>
    items
      .filter((x) => x.kind !== q.kind && x.status === 'Open')
      .map((x) => ({ ...score(q, x), item: clean(x), id: x.id }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
  const check = (v, msg = 'This report changed. Refresh and try again.') => {
    if (!v) throw Error(msg);
  };
  if (path === 'state') {
    const count = (k, s) => items.filter((x) => x.status === s && x.kind === k).length;
    const stats = {
      total: items.length,
      lost: count('lost', 'Open'),
      found: count('found', 'Open'),
      returned: count('found', 'Returned'),
      alerts: events.filter((x) => x.action === 'Match notified').length,
      pending: claims.filter((c) => c.status === 'Pending').length,
      members: 3,
      categories: items.reduce((d, x) => ({ ...d, [x.category]: (d[x.category] || 0) + 1 }), {}),
    };
    return {
      user,
      tags: tags.filter((t) => t.owner === actor),
      claims: claims
        .filter((c) => admin || c.owner === actor)
        .map((c) => ({
          ...c,
          mine: c.owner === actor,
          code: c.owner === actor ? c.code : undefined,
          name: people[c.owner]?.name,
          item: clean(find(c.item)),
        })),
      stats,
      saved,
      notices: notices.filter((n) => n.owner === actor),
      events,
      engine: 'MobileNet · CLIP vocabulary',
      volatile,
    };
  }
  if (path === 'items') {
    const q = items
      .filter(
        (x) =>
          visible(x) &&
          ((p.scope === 'admin' && admin) ||
            (p.scope === 'mine' && x.owner === actor) ||
            (p.scope === 'saved' && saved.includes(x.id)) ||
            (p.scope === 'all' && ['Open', 'Reserved'].includes(x.status))),
      )
      .map(clean)
      .filter(
        (x) =>
          (!p.kind || x.kind === p.kind) &&
          (!p.category || x.category === p.category) &&
          (!p.place || x.place === p.place) &&
          (!+p.age || x.at >= now - 86400000 * p.age) &&
          hasText(x, p.q || ''),
      )
      .sort((a, b) => (p.sort === 'old' ? 1 : -1) * (a.at - b.at));
    return { total: q.length, rows: q.slice(24 * ((p.page || 1) - 1), 24 * (p.page || 1)) };
  }
  if (path.startsWith('matches/')) return rank(find(path.split('/')[1]));
  if (path === 'visual') {
    const v = await embed(p.image);
    return {
      guess: closest(v, examples).cat,
      results: items
        .filter((x) => x.vector && x.status === 'Open')
        .map((x) => {
          const sc = Math.round(cos(v, x.vector) * 100);
          return { score: sc, parts: { Photo: sc }, item: clean(x), id: x.id };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 24),
    };
  }
  const x = find(p.id),
    c = claims.find((k) => k.id === p.id),
    f = c && find(c.item);
  let key = p.id;
  if (p.op === 'switch') {
    z.actor = admin ? 's' : 'a';
  } else if (p.op === 'reset') {
    z = seed();
  } else if (p.op === 'post') {
    check(p.at <= now + 300000 && p.at > 0, 'Choose a valid time in the past.');
    const vector = p.image ? await embed(p.image) : null;
    key = id();
    const o = { ...p, vector, id: key, owner: actor, status: 'Open', created: now };
    items.unshift(o);
    for (const m of rank(o).slice(0, 4))
      if (m.score >= 53) {
        notify(actor, 'Possible match (' + m.score + '/100) · ' + m.item.title, m.id);
        if (m.item.owner !== actor) notify(m.item.owner, 'Possible match · ' + o.title, key);
        events.unshift({
          action: 'Match notified',
          ref: key.slice(0, 6).toUpperCase(),
          created: now,
          name: 'Findly',
        });
      }
  } else if (p.op === 'save') {
    z.saved[actor] = saved.includes(p.id) ? saved.filter((k) => k !== p.id) : [p.id, ...saved];
  } else if (p.op === 'read') {
    notices.filter((n) => n.owner === actor).forEach((n) => (n.seen = true));
  } else if (p.op === 'tag') {
    key = id();
    tags.unshift({ id: key, created: now, owner: actor, label: p.title, token: 'FLY-' + id().toUpperCase() });
  } else if (p.op === 'scan') {
    let t = tags.find((t) => t.token === p.code.trim().toUpperCase());
    check(t, 'Unknown or revoked tag. Demo scans work in the same browser profile.');
    notify(
      t.owner,
      'Your tag for ' + t.label + ' was scanned near ' + p.place + '. Contact the campus desk.',
    );
  } else if (p.op === 'revoke') {
    z.tags = tags.filter((t) => t.id !== p.id || t.owner !== actor);
  } else if (p.op === 'flag') {
    notify('a', 'Flagged for review · ' + x.title, x.id);
  } else if (p.op === 'claim') {
    check(x.status === 'Open' && x.owner !== actor && x.kind === 'found');
    check(
      !claims.some((c) => c.item === x.id && c.owner === actor),
      'You have already filed a claim for this item.',
    );
    key = id();
    claims.unshift({
      id: key,
      owner: actor,
      item: x.id,
      linked: p.linked,
      status: 'Pending',
      proof: p.proof,
      created: now,
    });
    notify('a', 'New ownership claim · ' + x.title, x.id);
    notify(actor, 'Claim received · ' + x.title, x.id);
  } else if (['hide', 'restore', 'close'].includes(p.op)) {
    check(p.op === 'close' ? x.owner === actor : admin);
    check(x.status === (p.op === 'restore' ? 'Hidden' : 'Open'));
    x.status = { hide: 'Hidden', restore: 'Open', close: 'Closed' }[p.op];
    claims.filter((c) => c.item === x.id && c.status === 'Pending').forEach((c) => (c.status = 'Closed'));
    notify(x.owner, x.title + ' · ' + x.status, x.id);
  } else if (p.op === 'withdraw') {
    check(c.owner === actor);
    if (c.status === 'Approved') f.status = 'Open';
    c.status = 'Withdrawn';
    delete c.code;
  } else if (c) {
    check(admin && actor !== c.owner);
    if (['approve', 'renew'].includes(p.op)) {
      check(p.op === 'approve' ? c.status === 'Pending' && f.status === 'Open' : c.status === 'Approved');
      c.status = 'Approved';
      c.note = p.note || c.note;
      c.attempts = 0;
      c.expires = now + day;
      c.code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
      f.status = 'Reserved';
    } else if (p.op === 'reject') {
      if (c.status === 'Approved') f.status = 'Open';
      c.note = p.note;
      c.status = 'Rejected';
      delete c.code;
    } else if (p.op === 'confirm') {
      check(c.status === 'Approved' && f.status === 'Reserved');
      check(c.expires > now && c.attempts < 5, 'Code locked or expired. Issue a new code.');
      if (c.code !== p.code) {
        c.attempts++;
        await storage(z);
        throw Error('Wrong code. ' + (5 - c.attempts) + ' attempts left.');
      }
      c.status = f.status = 'Returned';
      delete c.code;
      if (find(c.linked)?.status === 'Open') find(c.linked).status = 'Returned';
      claims.filter((k) => k.item === f.id && k.status === 'Pending').forEach((k) => (k.status = 'Closed'));
      notify(f.owner, 'Return completed · ' + f.title, f.id);
    }
    notify(c.owner, f.title + ' · ' + c.status, f.id);
  } else throw Error('Unknown action');
  if (!['switch', 'reset', 'save', 'read'].includes(p.op))
    events.unshift({
      created: now,
      name: user.name,
      action: p.op,
      ref: (key || actor).slice(0, 6).toUpperCase(),
    });
  await storage(z);
  return { id: key };
}
