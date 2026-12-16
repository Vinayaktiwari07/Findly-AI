import React, { useState as use, useEffect as effect, useRef as ref } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Search,
  ScanLine,
  Plus,
  MapPin,
  Clock3,
  Bookmark,
  Bell,
  SlidersHorizontal,
  ChevronDown,
  X,
  Camera,
  Check,
  PackageCheck,
  Inbox,
  ShieldCheck,
  Eye,
  Upload,
  Image as Picture,
  CheckCircle2,
  RefreshCw,
  QrCode,
  Download,
  ScanQrCode,
  Ellipsis,
  Trash2,
  Flag,
  Archive,
  LockKeyhole,
  NotebookTabs,
  ChartNoAxesColumn,
  FileCheck2,
  Compass,
  Settings2,
  Info,
  LoaderCircle,
  LogOut,
  Menu,
  UserRound,
  Tags,
  ArrowDownWideNarrow,
  Calendar,
  TriangleAlert,
  Star,
  RotateCcw,
  BookOpen,
  Sparkles,
  Handshake,
  ScanSearch,
} from 'lucide-react';
import QR from 'qrcode';
import jsQR from 'jsqr';
import { classes, places, samples } from './score.mjs';
import { sandbox } from './sandbox.mjs';
import benchmark from '../../docs/benchmark-clip.json';
import './style.css';
const demo =
  !!window.FINDLY_DEMO || location.protocol === 'file:' || new URLSearchParams(location.search).has('demo');
const siteDemo = !!window.FINDLY_DEMO || location.protocol === 'file:';
const date = (t) =>
  new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
function ago(t) {
  let mins = Math.round((Date.now() - t) / 60000);
  return mins < 1
    ? 'Just now'
    : mins < 60
      ? mins + 'm ago'
      : mins < 1440
        ? Math.floor(mins / 60) + 'h ago'
        : mins < 10080
          ? Math.floor(mins / 1440) + 'd ago'
          : date(t);
}
function timeInput() {
  let t = new Date();
  return new Date(t - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
const starter = { scope: 'all', q: '', category: '', kind: '', place: '', age: '', sort: 'new', page: 1 };
const CATEGORIES = Object.keys(classes),
  PLACES = Object.keys(places);
const steps = ['Explore', 'My reports', 'Claims', 'QR tags'];
const IconMap = [Compass, NotebookTabs, ShieldCheck, QrCode, ChartNoAxesColumn];
const getId = (t) =>
  (t || '')
    .trim()
    .replace(/^.*#tag=/, '')
    .toUpperCase();
async function api(path, p) {
  if (demo) return sandbox(path, p);
  const get = path === 'items' || !p;
  if (path === 'items') {
    const data = { ...p };
    if (!data.age) data.age = 0;
    path += '?' + new URLSearchParams(data);
  }
  let res = await fetch(
    '/api/' + path,
    get
      ? {}
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-findly': '1' },
          body: JSON.stringify(p),
        },
  );
  if (res.status === 401 && !path.startsWith('auth')) {
    location.reload();
    throw Error('Session expired.');
  }
  if (!res.ok) {
    let msg = await res.json().catch(() => ({}));
    throw Error(
      typeof msg.detail === 'string'
        ? msg.detail
        : msg.detail?.[0]?.msg || 'Request failed. Please try again.',
    );
  }
  return res.json();
}
async function processFile(f, scan = false) {
  if (!f) return;
  if (f.size > 12582912 || !['image/jpeg', 'image/webp', 'image/png'].includes(f.type))
    throw Error('Use a JPG, WebP or PNG smaller than 12 MB.');
  const im = await createImageBitmap(f);
  const scale = Math.min(1, (scan ? 1400 : 860) / Math.max(im.width, im.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, im.width * scale);
  canvas.height = Math.max(1, im.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(im, 0, 0, canvas.width, canvas.height);
  im.close();
  if (scan) {
    const q = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    if (!q) throw Error('No QR found. Try a clearer photo.');
    return getId(q.data);
  }
  return canvas.toDataURL('image/jpeg', 0.85);
}
function Logo() {
  return (
    <span className="logo">
      <img src={assetPath('./mark.svg')} alt="" />
      Findly<span>AI</span>
    </span>
  );
}
function Sel({ v, set, opts, blank, name }) {
  return (
    <span className="select">
      <select value={v} aria-label={name || blank} required={!blank} onChange={(e) => set(e.target.value)}>
        {blank && <option value="">{blank}</option>}
        {opts.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
      <ChevronDown size={16} />
    </span>
  );
}
function Status({ x }) {
  return (
    <span className={'badge ' + (x.status === 'Open' ? x.kind : 'neutral')}>
      <i />
      {x.status === 'Open' ? (x.kind === 'lost' ? 'Lost' : 'Found') : x.status}
    </span>
  );
}
const empty = (msg, desc) => (
  <section className="empty">
    <Inbox size={30} />
    <h3>{msg}</h3>
    <p>{desc}</p>
  </section>
);
const assetPath = (v) => window.FINDLY_ASSETS?.[v] || v;
function Photo({ x }) {
  return x.image ? (
    <img className="cover" loading="lazy" src={assetPath(x.image)} alt={x.title} />
  ) : (
    <span className="blank">
      <Picture size={30} />
      {x.category}
    </span>
  );
}
function Card({ x, open, save, saved, match }) {
  return (
    <article className="card">
      <button className="cardmain" onClick={() => open(x)}>
        <span className="pic">
          <Photo x={x} />
          <Status x={x} />
        </span>
        <span className="cardbody">
          <strong>{x.title}</strong>
          <span className="cardmeta">
            <span>
              <MapPin />
              {x.place}
            </span>
            <span title={date(x.at)}>
              <Clock3 />
              {ago(x.at)}
            </span>
          </span>
          {match && <span className="score">Photo similarity · {match.score}/100</span>}
        </span>
      </button>
      <button
        className={'save icon ' + (saved ? 'marked' : '')}
        title={saved ? 'Remove bookmark' : 'Bookmark item'}
        aria-label={(saved ? 'Unsave ' : 'Save ') + x.title}
        onClick={save}
      >
        <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} />
      </button>
    </article>
  );
}
function Modal({ title, children, close, wide }) {
  const box = ref(null);
  effect(() => {
    let root = box.current;
    root.showModal();
    const prior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      root.close();
      document.body.style.overflow = prior;
    };
  }, []);
  return (
    <dialog
      ref={box}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onMouseDown={(e) => {
        if (e.target === box.current && e.clientX > 0) {
          let r = e.target.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
        }
      }}
    >
      <header>
        <h2>{title}</h2>
        <button className="icon" onClick={close} aria-label="Close">
          <X />
        </button>
      </header>
      <div className="modalbody">{children}</div>
    </dialog>
  );
}
function SignIn({ session }) {
  let [register, set] = use(session.first),
    [error, err] = use(''),
    [loading, wait] = use(false);
  async function submit(e) {
    e.preventDefault();
    wait(true);
    try {
      await api('auth/' + (register ? 'register' : 'login'), Object.fromEntries(new FormData(e.target)));
      location.reload();
    } catch (x) {
      err(x.message);
      wait(false);
    }
  }
  return (
    <main className="login">
      <div className="scenery" />
      <form onSubmit={submit} className="panel stack">
        <Logo />
        <h1>{session.first ? 'Set up your campus' : register ? 'Create an account' : 'Welcome back'}</h1>
        <p>
          {session.first
            ? 'Create the first desk administrator. Keep these credentials private.'
            : 'Sign in to track lost items, claims and pickup codes.'}
        </p>
        <label>
          Username
          <input
            name="name"
            pattern="[a-zA-Z0-9_.\-]{3,40}"
            autoComplete="username"
            placeholder="Username"
            minLength={3}
            maxLength={40}
            required
          />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={register ? 'new-password' : 'current-password'}
            minLength={10}
            required
            placeholder="At least 10 characters"
          />
        </label>
        {register && session.invite && (
          <label>
            {session.first ? 'Setup key' : 'Campus invite key'}
            <input name="invite" type="password" required />
          </label>
        )}
        {error && <div className="danger">{error}</div>}
        <button className="primary" disabled={loading}>
          {register ? 'Create account' : 'Sign in'}
        </button>
        {!session.first && (
          <button type="button" className="link" onClick={() => set(!register)}>
            {register ? 'Already registered? Sign in' : 'New here? Create an account'}
          </button>
        )}
        <a href="?demo=1" className="btn">
          Try the sample campus
        </a>
      </form>
    </main>
  );
}
function Capture({ onCode, fail }) {
  const video = ref();
  effect(() => {
    let stop = false,
      stream,
      timer;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw Error('Camera access needs HTTPS or localhost. Upload a QR image instead.');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stop) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        let v = video.current;
        v.srcObject = stream;
        await v.play();
        let c = document.createElement('canvas');
        let ctx = c.getContext('2d', { willReadFrequently: true });
        timer = setInterval(() => {
          if (!v.videoWidth || stop) return;
          c.width = 540;
          c.height = (c.width * v.videoHeight) / v.videoWidth;
          ctx.drawImage(v, 0, 0, c.width, c.height);
          const q = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
          if (q) {
            clearInterval(timer);
            onCode(getId(q.data));
          }
        }, 360);
      } catch (e) {
        if (!stop) fail(e.message);
      }
    })();
    return () => {
      stop = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return <video muted playsInline ref={video} />;
}
function Tag({ t, remove, scan }) {
  const [img, set] = use('');
  effect(() => {
    QR.toDataURL(t.token, {
      width: 450,
      margin: 3,
      errorCorrectionLevel: 'M',
      color: { dark: '#10372d' },
    }).then(set);
  }, [t.token]);
  return (
    <article className="panel stack tag">
      <img src={img} alt="QR tag" />
      <h3>{t.label}</h3>
      <code>{t.token}</code>
      <div className="row">
        <a className="btn small" download="Findly-tag.png" href={img}>
          <Download />
          PNG
        </a>
        <button className="small" onClick={() => scan(t.token)}>
          Test scan
        </button>
        <button title="Revoke tag" className="icon" onClick={remove}>
          <Trash2 />
        </button>
      </div>
    </article>
  );
}
function saveLog(rows) {
  const text = [
    'Action,User,Reference,UTC',
    ...rows.map((x) =>
      [x.action, x.name, x.ref, new Date(x.created).toISOString()]
        .map(
          (v) =>
            '"' +
            String(v)
              .replace(/^[+@=\-]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(','),
    ),
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = 'Findly-activity.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}
function Report({ kind, run, fail, done, sim, initial }) {
  const [p, set] = use({
      title: '',
      description: '',
      category: 'Other',
      place: PLACES[0],
      image: '',
      secret: '',
      at: timeInput(),
      kind,
      ...initial,
    }),
    [guess, g] = use(''),
    [reading, busy] = use(false);
  const edit = (x) => set((o) => ({ ...o, ...x }));
  async function file(f) {
    if (!f) return;
    busy(true);
    try {
      const image = await processFile(f);
      edit({ image });
      let a = await api('visual', { image });
      g(a.guess);
      edit({ category: a.guess });
    } catch (e) {
      fail(e.message);
    } finally {
      busy(false);
    }
  }
  function example() {
    let n = kind === 'lost' ? 0 : 1;
    edit({
      image: './items/b' + n + '.jpg',
      title: n ? 'Olive school bag' : 'My black wristwatch',
      description: n
        ? 'Sage canvas with a leather patch, near the bench.'
        : 'Square face with a dark rubber band near a reading desk.',
      category: n ? 'Bags' : 'Watches',
      place: n ? 'Student Centre' : 'Central Library',
      secret: n ? 'A small blue pen inside.' : 'A tiny star is engraved beneath the strap.',
      at: new Date(Date.now() - (new Date().getTimezoneOffset() + 60) * 60000).toISOString().slice(0, 16),
    });
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const r = await api('action', { op: 'post', ...p, at: new Date(p.at).getTime() });
          await done(r.id);
        });
      }}
    >
      <label className="upload">
        {p.image ? <img src={assetPath(p.image)} /> : <Upload size={24} />}
        <span>
          {reading ? 'Analysing photo…' : p.image ? 'Replace photo' : 'Add an item photo'}
          <small>JPG, PNG or WebP · up to 12 MB</small>
        </span>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => file(e.target.files[0])}
        />
      </label>
      <div className="row spread">
        {demo && (
          <button type="button" className="link" onClick={example}>
            Use a sample {kind === 'lost' ? 'watch' : 'backpack'}
          </button>
        )}
        {p.image && (
          <button
            type="button"
            className="link"
            onClick={() => {
              edit({ image: '' });
              g('');
            }}
          >
            Remove photo
          </button>
        )}
      </div>
      <label>
        Item name
        <input
          required
          maxLength="80"
          minLength="3"
          placeholder="e.g. Black smartwatch"
          value={p.title}
          onChange={(e) => edit({ title: e.target.value })}
        />
      </label>
      <div className="two">
        <label>
          Category
          <Sel name="Category" v={p.category} opts={CATEGORIES} set={(category) => edit({ category })} />
        </label>
        <label>
          Location
          <Sel name="Location" v={p.place} opts={PLACES} set={(place) => edit({ place })} />
        </label>
      </div>
      {guess && <small>Photo suggestion · {guess}. Correct it if needed.</small>}
      <label>
        When was it {kind}?
        <input
          type="datetime-local"
          required
          max={timeInput()}
          value={p.at}
          onChange={(e) => edit({ at: e.target.value })}
        />
      </label>
      <label>
        Public description
        <textarea
          required
          minLength={8}
          maxLength={600}
          value={p.description}
          onChange={(e) => edit({ description: e.target.value })}
          placeholder="Colour, material and where you last saw it. Leave out personal details."
        />
      </label>
      <label>
        Private identifying detail {kind === 'lost' ? '(optional)' : ''}
        <input
          required={kind === 'found'}
          minLength={4}
          maxLength={400}
          value={p.secret}
          onChange={(e) => edit({ secret: e.target.value })}
          placeholder="Hidden mark or engraving, for staff only"
        />
      </label>
      <small>
        Keep IDs, addresses and full serial numbers out of photos.{' '}
        {demo ? 'Use fictional information in this browser demo.' : ''}
      </small>
      <button className="primary" disabled={reading}>
        <ScanSearch />
        Post and find matches
      </button>
    </form>
  );
}
function MatchList({ results, choose }) {
  if (!results) return <div className="hint">Comparing reports…</div>;
  if (!results.length)
    return <p>No open reports of the opposite kind yet. We’ll notify you in the app if a match appears.</p>;
  return (
    <div className="stack compact">
      {results.slice(0, 4).map((r) => (
        <button key={r.id} className="match" onClick={() => choose(r.item)}>
          <Photo x={r.item} />
          <span>
            <b>{r.item.title}</b>
            <small>
              {Object.entries(r.parts)
                .map(([k, v]) => k + ' ' + v)
                .join(' · ')}
            </small>
          </span>
          <b className="score">{r.score}/100</b>
        </button>
      ))}
      <small>Scores rank possibilities. The campus desk checks ownership separately.</small>
    </div>
  );
}
function App() {
  const [s, state] = use(null),
    [auth, sign] = use(null),
    [fault, showFault] = use(''),
    [page, setPage] = use('Explore'),
    [filters, filter] = use(starter),
    [board, list] = use({ rows: [], total: 0 }),
    [modal, dialog] = use(null),
    [toast, say] = use(''),
    [busy, wait] = use(false),
    [expanded, expand] = use(false),
    [matched, results] = use(null),
    [visual, see] = use(null),
    [rev, refresh] = use(0),
    [mode, switchMode] = use('review'),
    [tag, typeTag] = use(''),
    [camera, setCam] = use(false),
    [mine, lostList] = use([]),
    [menu, showMenu] = use(false),
    [claimTab, pickTab] = use('All');
  const input = ref(),
    timer = ref(),
    work = ref(false);
  function msg(t) {
    clearTimeout(timer.current);
    say(t);
    timer.current = setTimeout(() => say(''), 4500);
  }
  function pop(type, data = {}) {
    setCam(false);
    showMenu(false);
    dialog({ type, ...data });
  }
  function close() {
    if (!work.current) {
      dialog(null);
      setCam(false);
    }
  }
  function go(to, scope) {
    showMenu(false);
    setPage(to);
    expand(false);
    see(null);
    filter({ ...starter, scope: scope || (to === 'My reports' ? 'mine' : to === 'Desk' ? 'admin' : 'all') });
    dialog(null);
    setCam(false);
    pickTab('All');
    window.scrollTo(0, 0);
  }
  function update(vals) {
    filter((f) => ({ ...f, page: 1, ...vals }));
  }
  async function sync() {
    let d = await api('state');
    state(d);
    refresh((n) => n + 1);
    return d;
  }
  async function run(fn) {
    if (work.current) return;
    work.current = true;
    wait(true);
    try {
      await fn();
    } catch (e) {
      msg(e.message || 'Please try again.');
    } finally {
      wait(false);
      work.current = false;
    }
  }
  function action(
    op,
    body = {},
    message = 'Saved',
    after = () => {
      dialog(null);
      setCam(false);
    },
  ) {
    return run(async () => {
      await api('action', { op, ...body });
      const next = await sync();
      after(next);
      if (message) msg(message);
    });
  }
  function confirm(title, body, ok, details) {
    pop('confirm', { title, body, ok, details });
  }
  function detail(x, from) {
    results(null);
    pop('detail', { x, from });
    if (x.status === 'Open')
      api('matches/' + x.id)
        .then(results)
        .catch((e) => {
          results([]);
          msg(e.message);
        });
  }
  async function imageSearch(f, sample = false) {
    if (!f && !sample) return;
    await run(async () => {
      const image = sample ? './items/b0.jpg' : await processFile(f);
      const r = await api('visual', { image });
      go('Explore');
      see({ ...r, image });
    });
  }
  function openScan(token = '') {
    typeTag(token);
    pop('scan');
  }
  async function start() {
    try {
      if (!demo) {
        const info = await api('session');
        if (!info.user) {
          sign(info);
          return;
        }
      }
      await sync();
      if (location.hash.startsWith('#tag=')) openScan(getId(location.hash));
    } catch (e) {
      showFault(e.message);
    }
  }
  effect(() => {
    start();
  }, []);
  effect(() => {
    if (!s || demo) return;
    const t = setInterval(() => {
      if (!work.current && !document.hidden) sync().catch(() => {});
    }, 30000);
    return () => clearInterval(t);
  }, [!!s]);
  effect(() => {
    if (!s) return;
    let outdated = false;
    let t = setTimeout(
      () => {
        api('items', filters)
          .then((v) => {
            if (!outdated) list(v);
          })
          .catch((e) => msg(e.message));
      },
      filters.q ? 200 : 0,
    );
    return () => {
      outdated = true;
      clearTimeout(t);
    };
  }, [rev, filters]);
  effect(() => {
    if (!menu) return;
    function out(e) {
      if (!e.target.closest('.account')) showMenu(false);
    }
    window.addEventListener('click', out);
    return () => window.removeEventListener('click', out);
  }, [menu]);
  if (auth) return <SignIn session={auth} />;
  if (fault)
    return (
      <main className="login">
        <div className="panel stack">
          <Logo />
          <h2>Unable to open this workspace</h2>
          <p>{fault}</p>
          <button onClick={() => location.reload()}>Retry</button>
          <a href="?demo=1">Sample campus</a>
        </div>
      </main>
    );
  if (!s)
    return (
      <main className="login">
        <Logo />
      </main>
    );
  const { user: u, claims, tags, saved, notices, stats, events } = s,
    desk = u.admin,
    newCount = notices.filter((n) => !n.seen).length;
  const nav = desk ? [...steps, 'Desk'] : steps;
  const overview = page === 'Explore',
    m = modal?.type,
    x = modal?.x;
  function book(r) {
    action('save', { id: r.id }, saved.includes(r.id) ? 'Bookmark removed' : 'Saved to bookmarks', () => {});
  }
  function switchDemo() {
    action('switch', {}, desk ? 'Student view' : 'Desk view', (d) => go(d.user.admin ? 'Desk' : 'Explore'));
    switchMode('review');
  }
  function openClaim(item, from) {
    lostList([]);
    pop('claim', { x: item, from });
    api('items', { ...starter, scope: 'mine', kind: 'lost' })
      .then((a) => lostList(a.rows.filter((k) => k.status === 'Open')))
      .catch((e) => msg(e.message));
  }
  function sheet(op, id, title, text) {
    pop('decision', { op, id, title, text });
  }
  function cards() {
    let rows = visual ? visual.results.map((r) => r.item) : board.rows;
    return (
      <>
        {rows.length ? (
          <div className="grid">
            {rows.map((r, i) => (
              <Card
                key={r.id}
                x={r}
                open={(v) => detail(v)}
                saved={saved.includes(r.id)}
                save={() => book(r)}
                match={visual?.results[i]}
              />
            ))}
          </div>
        ) : (
          empty(
            'No items here yet',
            visual
              ? 'Try another angle or post a report.'
              : 'Try different filters or post your first report.',
          )
        )}
        {!visual && board.total > 24 && (
          <div className="row center">
            <button disabled={filters.page === 1} onClick={() => update({ page: filters.page - 1 })}>
              Previous
            </button>
            Page {filters.page} of {Math.ceil(board.total / 24)}
            <button
              disabled={board.total <= filters.page * 24}
              onClick={() => update({ page: filters.page + 1 })}
            >
              Next
            </button>
          </div>
        )}
      </>
    );
  }
  function controls() {
    return (
      <>
        <div className="toolbar">
          <div className="tabs">
            {[
              ['', 'All items'],
              ['lost', 'Lost'],
              ['found', 'Found'],
            ].map(([k, n]) => (
              <button
                className={filters.kind === k ? 'active' : ''}
                key={k}
                onClick={() => update({ kind: k })}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="row tools">
            <div className="search">
              <Search size={19} />
              <input
                placeholder="Search items or locations"
                value={filters.q}
                onChange={(e) => update({ q: e.target.value })}
                aria-label="Search items or locations"
              />
              {filters.q && (
                <button className="icon" onClick={() => update({ q: '' })}>
                  <X />
                </button>
              )}
              <button
                className="icon"
                onClick={() => pop('photo')}
                title="Search by photo"
                aria-label="Search by photo"
              >
                <Camera size={20} />
              </button>
            </div>
            <button
              className={expanded || filters.category || filters.place || filters.age ? 'selected' : ''}
              onClick={() => expand(!expanded)}
            >
              <SlidersHorizontal />
              Filters
            </button>
          </div>
        </div>
        {expanded && (
          <div className="filterbar">
            <Sel
              v={filters.category}
              set={(category) => update({ category })}
              opts={CATEGORIES}
              blank="All categories"
            />
            <Sel v={filters.place} set={(place) => update({ place })} opts={PLACES} blank="All locations" />
            <select
              aria-label="Date range"
              value={filters.age}
              onChange={(e) => update({ age: e.target.value })}
            >
              <option value="">Any date</option>
              <option value="1">Last 24 hours</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
            </select>
            <select aria-label="Sort" value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
              <option value="new">Newest first</option>
              <option value="old">Oldest first</option>
            </select>
            <button className="link" onClick={() => filter({ ...starter, scope: filters.scope })}>
              Clear all
            </button>
          </div>
        )}
      </>
    );
  }
  const claimRows = claims.filter((c) => claimTab === 'All' || claimTab === c.status);
  function queues() {
    return (
      <section className="stack">
        <div className="row spread">
          <h2>{desk ? 'Ownership review' : 'Your claims'}</h2>
          <Sel
            v={claimTab}
            set={pickTab}
            opts={['All', 'Pending', 'Approved', 'Rejected', 'Returned', 'Withdrawn', 'Closed']}
            name="Claim status"
          />
        </div>
        {claimRows.length === 0 &&
          empty(
            'No claims here',
            'Open a found item and choose “Claim this item” to submit a private detail.',
          )}
        {claimRows.map((c) => (
          <article key={c.id} className="panel claim">
            <figure>
              <Photo x={c.item} />
            </figure>
            <div className="stack compact grow">
              <div className="row spread">
                <h3>{c.item.title}</h3>
                <b className="score">{c.status}</b>
              </div>
              <small>
                #{c.item.ref} · {c.name} · {date(c.created)}
              </small>
              <p>
                <b>Ownership evidence</b> · {c.proof}
              </p>
              {desk && (
                <p className="hint">
                  Finder’s private note · {c.item.secret || 'No private reference. Check the item in person.'}
                </p>
              )}
              {c.note && <p>Staff decision · {c.note}</p>}
              {c.status === 'Approved' && c.mine && (
                <div className="hint">
                  Show this at the desk only <strong className="pin">{c.code}</strong>Valid until{' '}
                  {date(c.expires)}
                </div>
              )}
              <div className="row wrap">
                {c.mine && ['Pending', 'Approved'].includes(c.status) && (
                  <button
                    onClick={() =>
                      confirm('Withdraw claim?', 'The claim will close permanently.', () =>
                        action('withdraw', { id: c.id }, 'Claim withdrawn'),
                      )
                    }
                  >
                    Withdraw
                  </button>
                )}
                {desk && !c.mine && ['Pending', 'Approved'].includes(c.status) && (
                  <>
                    {c.status === 'Pending' ? (
                      <button
                        className="primary"
                        onClick={() =>
                          sheet(
                            'approve',
                            c.id,
                            'Approve pickup',
                            'Compare the item with the proof. Record a reason without revealing the hidden detail.',
                          )
                        }
                      >
                        Approve pickup
                      </button>
                    ) : (
                      <>
                        <button
                          className="primary"
                          onClick={() =>
                            sheet(
                              'confirm',
                              c.id,
                              'Confirm return',
                              'Verify the person and the item at the desk. Enter the claimant’s six-digit code to close this case.',
                            )
                          }
                        >
                          Verify pickup code
                        </button>
                        <button onClick={() => action('renew', { id: c.id }, 'New code issued')}>
                          Renew code
                        </button>
                      </>
                    )}
                    <button
                      onClick={() =>
                        sheet(
                          'reject',
                          c.id,
                          'Reject claim',
                          'Explain why the claim failed. This message is visible to the claimant.',
                        )
                      }
                    >
                      Reject
                    </button>
                  </>
                )}
              </div>
            </div>
          </article>
        ))}
      </section>
    );
  }
  return (
    <>
      <header className="top">
        <div className="wraptop">
          <button className="plain" onClick={() => go('Explore')}>
            <Logo />
          </button>
          <nav>
            {nav.map((n, i) => {
              let I = IconMap[i];
              return (
                <button key={n} className={page === n ? 'here' : ''} onClick={() => go(n)}>
                  <I size={17} />
                  {n}
                </button>
              );
            })}
          </nav>
          <div className="row end">
            {demo && (
              <button className="desk" title="Switch demo role" onClick={switchDemo}>
                {desk ? <UserRound /> : <ShieldCheck />}
                {desk ? 'Student view' : 'Desk view'}
              </button>
            )}
            <button className="icon bell" aria-label="Notifications" onClick={() => pop('notifications')}>
              <Bell />
              {!!newCount && <i />}
            </button>
            <div className="account">
              <button aria-label="Account menu" className="plain avatar" onClick={() => showMenu(!menu)}>
                <span>{u.name.slice(0, 2).toUpperCase()}</span>
                <ChevronDown size={15} />
              </button>
              {menu && (
                <div className="dropdown">
                  <b>{u.name}</b>
                  <small>{demo ? 'Browser demo' : desk ? 'Administrator' : 'Campus member'}</small>
                  <button onClick={() => go('My reports', 'saved')}>
                    <Bookmark />
                    Bookmarks
                  </button>
                  <button onClick={() => pop('help')}>
                    <Info />
                    How Findly works
                  </button>
                  {demo ? (
                    <>
                      <button onClick={switchDemo}>
                        <UserRound />
                        {desk ? 'Switch to student' : 'Switch to desk'}
                      </button>
                      <button
                        onClick={() =>
                          confirm(
                            'Reset sample campus?',
                            'This clears your local demo reports, claims and tags in this browser.',
                            () => action('reset', {}, 'Demo reset', () => go('Explore')),
                          )
                        }
                      >
                        <RotateCcw />
                        Reset demo
                      </button>
                      {!siteDemo && <a href="./">Sign in to server</a>}
                    </>
                  ) : (
                    <button
                      onClick={() =>
                        run(async () => {
                          await api('logout', {});
                          location.reload();
                        })
                      }
                    >
                      <LogOut />
                      Sign out
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
      <main className="shell">
        {overview && (
          <section className="hero">
            <div>
              <span className="eyebrow">
                <MapPin size={15} /> Campus lost &amp; found
              </span>
              <h1>
                Lost something<span>?</span>
              </h1>
              <p>Report a lost item or help someone get theirs back.</p>
              <div className="row">
                <button className="primary" onClick={() => pop('lost')}>
                  <Search />I lost an item
                </button>
                <button className="secondary" onClick={() => pop('found')}>
                  <Plus />I found an item
                </button>
              </div>
            </div>
          </section>
        )}
        {(overview || page === 'My reports') && (
          <section className="stack feed">
            <div className="row spread">
              <h2>{visual ? 'Photo search' : overview ? 'Campus board' : 'My reports'}</h2>
              {overview ? (
                <button className="link" onClick={() => go('My reports', 'saved')}>
                  <Bookmark />
                  {saved.length ? 'Saved (' + saved.length + ')' : 'Saved items'}
                </button>
              ) : (
                <button className="primary" onClick={() => pop('choose')}>
                  <Plus />
                  New report
                </button>
              )}
            </div>
            {!overview && (
              <div className="switch">
                {[
                  ['mine', 'Reported by me'],
                  ['saved', 'Bookmarks'],
                ].map(([k, l]) => (
                  <button key={k} className={filters.scope === k ? 'here' : ''} onClick={() => go(page, k)}>
                    {l}
                  </button>
                ))}
              </div>
            )}
            {visual ? (
              <div className="row spread panel">
                <div className="row">
                  <img src={assetPath(visual.image)} className="thumb" />
                  <span>
                    Closest photos · {visual.guess}
                    <small>Similar appearance does not prove ownership.</small>
                  </span>
                </div>
                <button onClick={() => see(null)}>Clear photo</button>
              </div>
            ) : (
              controls()
            )}
            {cards()}
          </section>
        )}
        {page === 'Claims' && queues()}
        {page === 'QR tags' && (
          <section className="stack">
            <h2>My QR tags</h2>
            <p>
              Register a belonging and attach its QR label. A scan can notify you without exposing your
              contact details.
            </p>
            <div className="row wrap">
              <button className="primary" onClick={() => pop('tag')}>
                <Plus />
                Register belonging
              </button>
              <button onClick={() => openScan()}>
                <ScanQrCode />
                Scan a tag
              </button>
            </div>
            {demo && (
              <p className="hint">
                Demo tags work in this browser only. For shared tags, use accounts on the same Findly server.
              </p>
            )}
            {tags.length ? (
              <div className="grid">
                {tags.map((t) => (
                  <Tag
                    key={t.id}
                    t={t}
                    scan={openScan}
                    remove={() =>
                      confirm('Revoke this tag?', 'The printed code will stop working.', () =>
                        action('revoke', { id: t.id }, 'Tag revoked'),
                      )
                    }
                  />
                ))}
              </div>
            ) : (
              empty('No registered belongings', 'Create a tag and download it as a PNG.')
            )}
          </section>
        )}
        {desk && page === 'Desk' && (
          <section className="stack">
            <div className="row spread">
              <h2>Campus desk</h2>
              <button className="small" onClick={() => saveLog(events)}>
                <Download />
                Activity CSV
              </button>
            </div>
            <div className="metrics">
              {[
                ['Open lost', stats.lost],
                ['Open found', stats.found],
                ['Match alerts', stats.alerts],
                ['Pending claims', stats.pending],
                ['Returned', stats.returned],
              ].map(([k, v]) => (
                <div className="panel" key={k}>
                  <small>{k}</small>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
            <div className="switch">
              {[
                ['review', 'Claims'],
                ['browse', 'Reports'],
                ['insights', 'Insights'],
                ['audit', 'Activity'],
              ].map(([k, v]) => (
                <button key={k} onClick={() => switchMode(k)} className={mode === k ? 'here' : ''}>
                  {v}
                </button>
              ))}
            </div>
            {mode === 'review' && queues()}
            {mode === 'browse' && (
              <>
                {controls()}
                {cards()}
              </>
            )}
            {mode === 'insights' && (
              <div className="two">
                <article className="panel stack">
                  <h3>Reports by category</h3>
                  {Object.entries(stats.categories)
                    .sort((a, b) => b[1] - a[1])
                    .map(([k, v]) => (
                      <div key={k}>
                        <div className="row spread">
                          <span>{k}</span>
                          <b>{v}</b>
                        </div>
                        <progress value={v} max={Math.max(1, stats.total)} />
                      </div>
                    ))}
                  <small>
                    {stats.total} reports · {stats.members} members
                  </small>
                </article>
                <Evaluation />
              </div>
            )}
            {mode === 'audit' && (
              <div className="panel stack">
                <h3>Recent activity</h3>
                {events.slice(0, 100).map((t, i) => (
                  <div className="row spread line" key={i}>
                    <b>{t.action}</b>
                    <span>
                      {t.name} · #{t.ref}
                    </span>
                    <small>{date(t.created)}</small>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        <footer>
          <span>
            {demo
              ? s.volatile
                ? 'Demo · temporary session'
                : 'Demo · saved in this browser'
              : 'Campus workspace'}{' '}
            · {s.engine}
          </span>
          <button className="link" onClick={() => pop('help')}>
            How Findly works
          </button>
        </footer>
      </main>
      {m && (
        <Modal
          key={m + (x?.id || '')}
          close={close}
          wide={m === 'detail'}
          title={
            modal.title ||
            {
              detail: 'Report details',
              claim: 'Claim this item',
              choose: 'New report',
              tag: 'Register a belonging',
              scan: 'Scan a QR tag',
              photo: 'Search by photo',
              help: 'How Findly works',
              notifications: 'Notifications',
              lost: 'Report a lost item',
              found: 'Report a found item',
            }[m]
          }
        >
          {m === 'choose' && (
            <div className="row wrap">
              <button className="primary" onClick={() => pop('lost')}>
                I lost an item
              </button>
              <button onClick={() => pop('found')}>I found an item</button>
            </div>
          )}
          {['lost', 'found'].includes(m) && (
            <Report
              key={m}
              kind={m}
              initial={modal.initial}
              fail={msg}
              run={run}
              done={async (id) => {
                await sync();
                go('My reports');
                let q = await api('items', { ...starter, scope: 'mine', q: id.slice(0, 6) });
                const item = q.rows.find((r) => r.id === id);
                if (item) detail(item);
                msg('Report posted. Review possible matches.');
              }}
            />
          )}
          {m === 'detail' && (
            <div className="stack">
              <div className="details">
                <figure>
                  <Photo x={x} />
                </figure>
                <div className="stack compact">
                  <div className="row spread">
                    <Status x={x} />
                    <small>#{x.ref}</small>
                  </div>
                  <h2>{x.title}</h2>
                  <div className="loc">
                    <MapPin />
                    {x.place}
                  </div>
                  <div className="loc">
                    <Calendar />
                    {date(x.at)}
                  </div>
                  <div className="loc">
                    <Tags />
                    {x.category}
                  </div>
                  <p>{x.description}</p>
                  {x.secret && (
                    <div className="hint">
                      <LockKeyhole size={15} /> Private · {x.secret}
                    </div>
                  )}
                </div>
              </div>
              <div className="row wrap">
                {x.status === 'Open' &&
                  x.kind === 'found' &&
                  !x.mine &&
                  !desk &&
                  (claims.some((v) => v.mine && v.item.id === x.id) ? (
                    <button className="primary" onClick={() => go('Claims')}>
                      View claim
                    </button>
                  ) : (
                    <button className="primary" onClick={() => openClaim(x, modal.from)}>
                      <ShieldCheck />
                      Claim this item
                    </button>
                  ))}
                {x.status === 'Open' && x.kind === 'lost' && !x.mine && (
                  <button
                    className="primary"
                    onClick={() => pop('found', { initial: { place: x.place, category: x.category } })}
                  >
                    I found something similar
                  </button>
                )}
                {['Open', 'Reserved'].includes(x.status) && (
                  <button onClick={() => book(x)}>
                    <Bookmark />
                    {saved.includes(x.id) ? 'Unsave' : 'Save'}
                  </button>
                )}
                {x.mine && x.status === 'Open' && (
                  <button
                    onClick={() =>
                      confirm('Close report?', 'This removes it from matching and closes open claims.', () =>
                        action('close', { id: x.id }, 'Report closed'),
                      )
                    }
                  >
                    Close report
                  </button>
                )}
                {desk && ['Hidden', 'Open'].includes(x.status) && (
                  <button
                    onClick={() =>
                      confirm(
                        'Change report visibility?',
                        x.status === 'Hidden'
                          ? 'The report will reappear on the board.'
                          : 'The report will be hidden and pending claims will close.',
                        () =>
                          action(
                            x.status === 'Hidden' ? 'restore' : 'hide',
                            { id: x.id },
                            'Visibility updated',
                          ),
                      )
                    }
                  >
                    {x.status === 'Hidden' ? 'Restore' : 'Hide report'}
                  </button>
                )}
                {!desk && !x.mine && x.status === 'Open' && (
                  <button
                    onClick={() =>
                      confirm('Flag this report?', 'The campus desk will be notified.', () =>
                        action('flag', { id: x.id }, 'Sent to the desk'),
                      )
                    }
                  >
                    <Flag />
                    Flag
                  </button>
                )}
              </div>
              {x.status === 'Open' && (
                <>
                  <h3 className="row">
                    <Sparkles size={18} />
                    Possible matches
                  </h3>
                  <MatchList results={matched} choose={(y) => detail(y, x)} />
                </>
              )}
            </div>
          )}
          {m === 'claim' && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                action(
                  'claim',
                  { id: x.id, ...Object.fromEntries(new FormData(e.target)) },
                  'Claim sent to the campus desk',
                  () => go('Claims'),
                );
              }}
            >
              <h3>{x.title}</h3>
              <label>
                Link your lost report
                <select
                  name="linked"
                  key={mine.length}
                  defaultValue={mine.some((z) => z.id === modal.from?.id) ? modal.from.id : ''}
                >
                  <option value="">No linked report</option>
                  {mine.map((y) => (
                    <option value={y.id} key={y.id}>
                      {y.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Private proof of ownership
                <textarea
                  name="proof"
                  required
                  minLength={12}
                  maxLength={400}
                  placeholder="Describe a hidden mark or a detail that only you would know."
                />
              </label>
              <p className="hint">
                Only you and the desk can review this. Never include a password, payment information or full
                ID number.
              </p>
              {demo && x.image === './items/a0.jpg' && (
                <small>Demo clue · The watch has a tiny star under its lower strap.</small>
              )}
              <button className="primary">Submit claim</button>
            </form>
          )}
          {m === 'decision' && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                action(
                  modal.op,
                  { id: modal.id, ...Object.fromEntries(new FormData(e.target)) },
                  'Claim updated',
                );
              }}
            >
              <p>{modal.text}</p>
              {modal.op === 'confirm' ? (
                <label>
                  Pickup code
                  <input
                    name="code"
                    inputMode="numeric"
                    required
                    pattern="[0-9]{6}"
                    maxLength={6}
                    autoComplete="off"
                  />
                </label>
              ) : (
                <label>
                  Decision note
                  <textarea required name="note" maxLength={220} minLength={5} />
                </label>
              )}
              <button className="primary">{modal.title}</button>
            </form>
          )}
          {m === 'confirm' && (
            <div className="stack">
              <p>{modal.body}</p>
              <div className="row">
                <button onClick={close}>Cancel</button>
                <button className="primary" onClick={modal.ok}>
                  Confirm
                </button>
              </div>
            </div>
          )}
          {m === 'photo' && (
            <div className="stack">
              <p>Pick a photo of your item to rank open reports by appearance.</p>
              <button className="primary" onClick={() => input.current.click()}>
                <Camera />
                Choose photo
              </button>
              <input
                hidden
                type="file"
                accept="image/png,image/jpeg,image/webp"
                ref={input}
                onChange={(e) => imageSearch(e.target.files[0])}
              />
              {demo && <button onClick={() => imageSearch(null, true)}>Try sample smartwatch</button>}
            </div>
          )}
          {m === 'tag' && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                action('tag', { title: e.target.elements.namedItem('title').value }, 'Tag created');
              }}
            >
              <label>
                Private label
                <input name="title" required minLength={2} maxLength={80} placeholder="My green backpack" />
              </label>
              <p>
                The QR contains a random code. The finder can report a location without seeing your name or
                label.
              </p>
              <button className="primary">Create QR tag</button>
            </form>
          )}
          {m === 'scan' && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                action(
                  'scan',
                  { code: getId(tag), place: e.target.elements.place.value },
                  'Scan reported. Take the item to the campus desk.',
                );
              }}
            >
              <div className="row wrap">
                <button type="button" onClick={() => setCam(!camera)}>
                  <Camera />
                  {camera ? 'Stop camera' : 'Use camera'}
                </button>
                <button type="button" onClick={() => input.current.click()}>
                  <Upload />
                  Upload QR
                </button>
              </div>
              {camera && (
                <Capture
                  onCode={(v) => {
                    typeTag(v);
                    setCam(false);
                  }}
                  fail={(s) => {
                    setCam(false);
                    msg(s);
                  }}
                />
              )}
              <input
                type="file"
                ref={input}
                hidden
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  let f = e.target.files[0];
                  if (f)
                    run(async () => {
                      typeTag(await processFile(f, true));
                      setCam(false);
                    });
                }}
              />
              <label>
                Tag code
                <input
                  value={tag}
                  onChange={(e) => typeTag(e.target.value)}
                  placeholder="FLY-…"
                  required
                  maxLength={60}
                />
              </label>
              <label>
                Found near
                <select name="place">
                  {PLACES.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <button className="primary">Notify owner</button>
            </form>
          )}
          {m === 'notifications' && (
            <div className="stack">
              <div className="row spread">
                <span>{newCount} unread</span>
                <button className="link" onClick={() => action('read', {}, 'Marked as read', () => {})}>
                  Mark all read
                </button>
              </div>
              {!notices.length && empty('All quiet', 'New matches and claim changes appear here.')}
              {notices.map((n) => (
                <div key={n.id} className={'notice ' + (!n.seen ? 'fresh' : '')}>
                  <p>{n.body}</p>
                  <small>{date(n.created)}</small>
                  {n.item && (
                    <button
                      className="link"
                      onClick={() =>
                        run(async () => {
                          const page = await api('items', {
                            ...starter,
                            q: n.item.slice(0, 6),
                            scope: desk ? 'admin' : 'all',
                          });
                          const r = page.rows.find((x) => x.id === n.item);
                          if (r) detail(r);
                          else go('Claims');
                        })
                      }
                    >
                      View update
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {m === 'help' && (
            <div className="stack">
              <h3>Start with a photo or a few details</h3>
              <p>
                Use the camera icon in search to find similar reports. Posting an item compares it with
                reports of the other kind and alerts likely matches.
              </p>
              <h3>Verify before handover</h3>
              <p>
                Claim a found item using a private detail. Staff compare evidence and check the person at the
                desk. Only the approved claimant receives the six-digit pickup code.
              </p>
              {demo && (
                <div className="hint">
                  This demonstration uses fictional people and stores data in this browser. Claim the black
                  watch, switch to Desk view to review it, then switch back to Student view to retrieve the
                  code under Claims. Use Desk view to confirm pickup.
                </div>
              )}
              <p>
                Photo matching suggests possibilities. Text similarity, date, category and approximate
                location influence the combined score. QR tags only send a scan alert.
              </p>
              <Evaluation />
            </div>
          )}
          {toast && (
            <div className="toast" role="status">
              {toast}
            </div>
          )}
          {busy && (
            <div className="block">
              <LoaderCircle />
              Working…
            </div>
          )}
        </Modal>
      )}
      {!m && toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {!m && busy && (
        <div className="block">
          <LoaderCircle />
          Working…
        </div>
      )}
    </>
  );
}
function Evaluation() {
  return (
    <section className="panel stack">
      <h3>Server benchmark</h3>
      <p>
        12 synthetic queries · 24 gallery photos including near look-alikes. CLIP and FAISS were tested
        separately from the browser demo.
      </p>
      {['Photo', 'Text', 'Fused'].map((k) => (
        <div key={k}>
          <div className="row spread">
            <b>{k}</b>
            <span>{benchmark[k].top1}/12 first</span>
          </div>
          <progress value={benchmark[k].top1} max={12} />
        </div>
      ))}
      <small>
        Combined ranking placed {benchmark.Fused.top3}/12 within the first three. These results do not measure
        real campus returns.
      </small>
    </section>
  );
}
createRoot(document.getElementById('root')).render(<App />);
