"""Findly API. Public descriptions and private ownership evidence use separate serializers."""

import base64, hashlib, hmac, io, os, re, secrets, threading, time
from collections import defaultdict, deque
from contextlib import contextmanager
from fastapi import FastAPI, HTTPException, Request, Response, Depends, Query
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import select, or_, delete, update, func, case
from sqlalchemy.orm import undefer
from PIL import Image, ImageOps
from .db import (
    Account,
    Login,
    Item,
    Claim,
    Tag,
    Saved,
    Notice,
    Event,
    Control,
    DB,
    now,
    is_sqlite,
    IntegrityError,
)
from . import rank

app = FastAPI(
    title="Findly AI",
    version="1.0",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
)
secure = os.getenv("FINDLY_HTTPS") == "1"


def deny(msg, status=400):
    raise HTTPException(status, msg)


def check(ok, msg="You do not have permission.", status=403):
    if not ok:
        deny(msg, status)


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


def password(salt, pw):
    return hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 600000).hex()


def token(req):
    return digest(req.cookies.get("findly", ""))


def profile(a):
    return dict(id=a.id, name=a.name, admin=a.admin)


def user(req: Request):
    with DB() as d:
        ses = d.get(Login, token(req))
        if not ses or ses.expires < now():
            deny("Please sign in again.", 401)
        return d.get(Account, ses.owner)


def notify(d, owner, body, item=None):
    d.add(Notice(owner=owner, body=body, item=item))


def audit(d, u, action, target):
    d.add(Event(actor=u.id, action=action, target=target))


def row(x, fields):
    return {k: getattr(x, k) for k in fields.split()}


def public(x, u):
    m = row(x, "id kind created category title description place at status")
    m.update(
        mine=x.owner == u.id,
        image="/api/photo/" + x.id if x.has_image else "",
        ref=x.id[:6].upper(),
    )
    if u.admin or m["mine"]:
        m["secret"] = x.secret
    return m


def representation(x):
    return row(x, "id kind category title description place at features")


@contextmanager
def write():
    # Serialize transitions that affect ownership even across server processes.
    with DB.begin() as d:
        if is_sqlite:
            d.connection().exec_driver_sql("BEGIN IMMEDIATE")
        control = d.scalar(select(Control).where(Control.id == 1).with_for_update())
        yield d, control


def get(d, cls, id):
    o = d.get(cls, id)
    if not o:
        deny("Record not found.", 404)
    return o


buckets = defaultdict(deque)
mutex = threading.RLock()


@app.middleware("http")
async def guard(req: Request, call_next):
    if req.method not in ("GET", "HEAD"):
        if (
            req.headers.get("x-findly") != "1"
            or req.headers.get("sec-fetch-site") == "cross-site"
        ):
            return JSONResponse({"detail": "Invalid request origin."}, 403)
        if (
            not req.headers.get("content-length", "").isdigit()
            or int(req.headers["content-length"]) > 2300000
        ):
            return JSONResponse({"detail": "Reduce the size of the upload."}, 413)
        auth = req.url.path.startswith("/api/auth")
        with mutex:
            t = time.monotonic()
            k = (req.client.host if req.client else "local", auth)
            q = buckets[k]
            while q and q[0] < t - 60:
                q.popleft()
            if len(q) >= (24 if auth else 100):
                return JSONResponse(
                    {"detail": "Too many attempts. Wait one minute."}, 429
                )
            q.append(t)
    try:
        r = await call_next(req)
    except IntegrityError:
        return JSONResponse(
            {"detail": "That record already exists. Refresh and try again."}, 409
        )
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["Referrer-Policy"] = "no-referrer"
    r.headers["X-Frame-Options"] = "DENY"
    if req.url.path.startswith("/api/"):
        r.headers["Cache-Control"] = "private, no-store"
    return r


@app.get("/api/health")
def health():
    with DB() as d:
        d.scalar(select(Control.id).limit(1))
    return {"status": "ok", "engine": "clip" if rank.CLIP else "light"}


class Credentials(BaseModel):
    name: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=10, max_length=150)
    invite: str = Field("", max_length=180)


@app.get("/api/session")
def session(req: Request):
    with DB() as d:
        ses = d.get(Login, token(req))
        acc = d.get(Account, ses.owner) if ses and ses.expires > now() else None
        first = d.scalar(select(Account.id).limit(1)) is None
        return dict(
            user=profile(acc) if acc else None,
            first=first,
            invite=bool(os.getenv("FINDLY_SETUP_KEY" if first else "FINDLY_INVITE")),
            engine="CLIP + FAISS" if rank.CLIP else "Lightweight CPU",
        )


@app.post("/api/auth/{mode}")
def authenticate(mode: str, c: Credentials, req: Request, res: Response):
    name = c.name.lower()
    salt = secrets.token_hex(16)
    if mode == "register":
        secret = salt + ":" + password(salt, c.password)
        with write() as (d, _):
            first = d.scalar(select(Account.id).limit(1)) is None
            required = os.getenv("FINDLY_SETUP_KEY" if first else "FINDLY_INVITE", "")
            if secure and not required:
                deny("Enrollment is closed. Ask your campus administrator.", 403)
            if required and not hmac.compare_digest(
                required.encode(), c.invite.encode()
            ):
                deny("Check your enrollment key.", 403)
            if d.scalar(select(Account).where(Account.name == name)):
                deny("Username unavailable.", 409)
            acc = Account(name=name, passwd=secret, admin=first)
            d.add(acc)
            d.flush()
            audit(d, acc, "Created account", acc.id)
    elif mode == "login":
        with DB() as d:
            acc = d.scalar(select(Account).where(Account.name == name))
        salt, ref = acc.passwd.split(":") if acc else (salt, "0" * 64)
        if not hmac.compare_digest(password(salt, c.password), ref) or not acc:
            deny("Incorrect username or password.", 401)
    else:
        deny("Unknown login mode.")
    raw = secrets.token_urlsafe(36)
    with DB.begin() as d:
        d.execute(
            delete(Login).where(or_(Login.token == token(req), Login.expires < now()))
        )
        d.add(Login(owner=acc.id, token=digest(raw), expires=now() + 43200000))
    res.set_cookie(
        "findly", raw, max_age=43200, httponly=True, samesite="strict", secure=secure
    )
    return profile(acc)


@app.post("/api/logout")
def logout(req: Request, res: Response):
    with DB.begin() as d:
        d.execute(delete(Login).where(Login.token == token(req)))
    res.delete_cookie("findly")
    return {}


@app.get("/api/photo/{id}")
def photo(id: str, u=Depends(user)):
    with DB() as d:
        x = get(d, Item, id)
        check(
            x.has_image
            and (x.status in ("Open", "Reserved") or u.admin or u.id == x.owner),
            "Photo unavailable.",
            404,
        )
        return Response(x.photo, media_type="image/jpeg")


def decode(s):
    if not s:
        return None, None
    try:
        if s.split(",")[0] not in (
            "data:image/jpeg;base64",
            "data:image/png;base64",
            "data:image/webp;base64",
        ):
            raise ValueError("Bad image header")
        raw = base64.b64decode(s.split(",")[1], validate=True)
        im = Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"])
        if im.width * im.height > 12000000:
            raise ValueError()
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((900, 900))
        b = io.BytesIO()
        im.save(b, "JPEG", quality=86)
        return im, b.getvalue()
    except Exception:
        deny("Choose a valid JPG, PNG or WebP below 12 megapixels.")


def visible(u):
    return (
        or_(Item.status.in_(["Open", "Reserved"]), Item.owner == u.id)
        if not u.admin
        else Item.id != None
    )


_cache = {}


def ranked(d, u, query, photo=False, limit=8):
    target = "both" if photo else ("found" if query["kind"] == "lost" else "lost")
    revision = d.get(Control, 1).version
    with mutex:
        if _cache.get("rev") != revision:
            _cache.clear()
            _cache["rev"] = revision
        if target not in _cache:
            sel = (
                select(Item)
                .where(Item.status == "Open")
                .options(undefer(Item.features))
            )
            if target != "both":
                sel = sel.where(Item.kind == target)
            _cache[target] = rank.Gallery([representation(i) for i in d.scalars(sel)])
        gallery = _cache[target]
    results = gallery.search(query, limit, photo)
    objects = {
        i.id: i
        for i in d.scalars(
            select(Item).where(
                Item.id.in_([x["id"] for x in results]), Item.status == "Open"
            )
        )
    }
    return [
        {**x, "item": public(objects[x["id"]], u)}
        for x in results
        if x["id"] in objects
    ]


@app.get("/api/matches/{id}")
def candidates(id: str, u=Depends(user)):
    with DB() as d:
        x = get(d, Item, id)
        check(x.status == "Open", "This report is no longer open.", 409)
        return ranked(d, u, representation(x))


class Photo(BaseModel):
    image: str = Field(max_length=2200000)


@app.post("/api/visual")
def visual(p: Photo, u=Depends(user)):
    im, _ = decode(p.image)
    check(im is not None, "Select a photo.", 400)
    f = rank.encode({"title": "object", "description": ""}, im)
    with DB() as d:
        return dict(guess=f["guess"], results=ranked(d, u, {"features": f}, True, 24))


def count(d, model, *filters):
    return d.scalar(select(func.count()).select_from(model).where(*filters))


@app.get("/api/state")
def state(u=Depends(user)):
    with DB() as d:
        claims = list(
            d.scalars(
                select(Claim)
                .where(True if u.admin else Claim.owner == u.id)
                .order_by(
                    case((Claim.status.in_(["Pending", "Approved"]), 0), else_=1),
                    Claim.created.desc(),
                )
                .limit(250)
            )
        )
        items = {
            x.id: x
            for x in d.scalars(
                select(Item).where(Item.id.in_([c.item for c in claims]))
            )
        }
        accounts = {
            a.id: a.name
            for a in d.scalars(
                select(Account).where(Account.id.in_([c.owner for c in claims]))
            )
        }
        data = []
        for c in claims:
            v = row(c, "id proof status expires note created linked")
            v.update(
                mine=c.owner == u.id,
                name=accounts[c.owner],
                item=public(items[c.item], u),
            )
            if v["mine"] and c.status == "Approved":
                v["code"] = c.code
            data.append(v)
        tags = [
            row(x, "id label token created")
            for x in d.scalars(
                select(Tag).where(Tag.owner == u.id).order_by(Tag.created.desc())
            )
        ]
        notices = [
            row(x, "id body seen item created")
            for x in d.scalars(
                select(Notice)
                .where(Notice.owner == u.id)
                .order_by(Notice.created.desc())
                .limit(80)
            )
        ]
        saved = list(d.scalars(select(Saved.item).where(Saved.owner == u.id)))
        summary = {}
        events = []
        if u.admin:
            summary = dict(
                total=count(d, Item),
                lost=count(d, Item, Item.kind == "lost", Item.status == "Open"),
                found=count(d, Item, Item.kind == "found", Item.status == "Open"),
                returned=count(
                    d, Item, Item.status == "Returned", Item.kind == "found"
                ),
                pending=count(d, Claim, Claim.status == "Pending"),
                members=count(d, Account),
                alerts=count(d, Event, Event.action == "Match notified"),
                categories=dict(
                    d.execute(
                        select(Item.category, func.count()).group_by(Item.category)
                    ).all()
                ),
            )
            events = [
                dict(
                    action=x.action, name=n, ref=x.target[:6].upper(), created=x.created
                )
                for x, n in d.execute(
                    select(Event, Account.name)
                    .join(Account, Account.id == Event.actor)
                    .order_by(Event.created.desc())
                    .limit(100)
                )
            ]
        return dict(
            user=profile(u),
            claims=data,
            tags=tags,
            notices=notices,
            saved=saved,
            stats=summary,
            events=events,
            engine="CLIP + FAISS" if rank.CLIP else "Lightweight CPU",
        )


@app.get("/api/items")
def items(
    q: str = Query("", max_length=100),
    scope: str = "all",
    kind: str = "",
    category: str = "",
    place: str = "",
    age: int = 0,
    sort: str = "new",
    page: int = Query(1, ge=1, le=1000000),
    u=Depends(user),
):
    with DB() as d:
        filters = [visible(u)]
        if scope == "mine":
            filters.append(Item.owner == u.id)
        elif scope == "saved":
            filters.append(Item.id.in_(select(Saved.item).where(Saved.owner == u.id)))
        elif scope == "admin":
            check(u.admin)
        else:
            filters.append(Item.status.in_(["Open", "Reserved"]))
        if q.strip():
            for term in q.split()[:8]:
                word = rank.ALIAS.get(term.lower(), term.lower())
                words = rank.CAT["aliases"].get(word, term.lower()).split()
                filters.append(
                    or_(
                        *(
                            func.lower(col).contains(w, autoescape=True)
                            for w in words
                            for col in [
                                Item.title,
                                Item.description,
                                Item.place,
                                Item.category,
                            ]
                        ),
                        func.substr(Item.id, 1, 6) == term.lower(),
                    )
                )
        if kind:
            filters.append(Item.kind == kind)
        if place:
            filters.append(Item.place == place)
        if category:
            filters.append(Item.category == category)
        if age in (1, 7, 30):
            filters.append(Item.at >= now() - 86400000 * age)
        order = Item.at.asc() if sort == "old" else Item.at.desc()
        data = d.scalars(
            select(Item)
            .where(*filters)
            .order_by(order, Item.id)
            .offset((page - 1) * 24)
            .limit(24)
        )
        return dict(rows=[public(x, u) for x in data], total=count(d, Item, *filters))


class Action(BaseModel):
    op: str = Field(max_length=20)
    id: str = Field("", max_length=48)
    title: str = Field("", max_length=80)
    kind: str = Field("", max_length=12)
    category: str = Field("", max_length=50)
    place: str = Field("", max_length=80)
    description: str = Field("", max_length=600)
    at: int = 0
    image: str = Field("", max_length=2200000)
    secret: str = Field("", max_length=400)
    proof: str = Field("", max_length=400)
    linked: str = Field("", max_length=48)
    code: str = Field("", max_length=48)
    note: str = Field("", max_length=220)


def valid_report(p):
    check(
        p.kind in ("lost", "found")
        and p.category in rank.CAT["classes"]
        and p.place in rank.CAT["places"],
        "Select category, location and report type.",
        400,
    )
    check(
        len(p.title.strip()) >= 3
        and len(p.description.strip()) >= 8
        and 0 < p.at <= now() + 300000,
        "Add an item name, a description and a valid time in the past.",
        400,
    )
    check(
        p.kind == "lost" or len(p.secret.strip()) >= 4,
        "Provide a private identifying detail for the desk.",
        400,
    )


def reserve(d, c, x):
    c.status = "Approved"
    x.status = "Reserved"
    c.attempts = 0
    c.code = str(secrets.randbelow(1000000)).zfill(6)
    c.expires = now() + 86400000
    notify(
        d,
        c.owner,
        "Pickup approved for " + x.title + ". Show your current code at the desk.",
        x.id,
    )


def invalidate(d, c, verdict):
    c.status = verdict
    c.code = None
    c.expires = None


def close_others(d, x, except_id=None):
    for r in d.scalars(
        select(Claim).where(
            Claim.item == x.id, Claim.status.in_(["Pending", "Approved"])
        )
    ):
        if r.id != except_id:
            invalidate(d, r, "Closed")
            notify(d, r.owner, "The claim for " + x.title + " was closed.", x.id)


@app.post("/api/action")
def act(p: Action, u=Depends(user)):
    op = p.op
    if op == "post":
        valid_report(p)
        im, blob = decode(p.image)
        vector = rank.encode(p.model_dump(), im)
    with write() as (d, ctl):
        target = p.id or u.id
        if op == "post":
            x = Item(
                owner=u.id,
                **p.model_dump(
                    include={
                        "title",
                        "kind",
                        "description",
                        "category",
                        "place",
                        "at",
                        "secret",
                    }
                ),
                photo=blob,
                has_image=bool(blob),
                features=vector,
            )
            d.add(x)
            d.flush()
            target = x.id
            for m in ranked(d, u, representation(x), limit=4):
                if m["score"] < 53:
                    continue
                other = get(d, Item, m["id"])
                if other.owner == u.id:
                    continue
                for owner, y in ((u.id, other), (other.owner, x)):
                    notify(
                        d, owner, f"Possible match ({m['score']}/100) · {y.title}", y.id
                    )
                audit(d, u, "Match notified", x.id)
            ctl.version += 1
        elif op == "read":
            d.execute(update(Notice).where(Notice.owner == u.id).values(seen=True))
        elif op == "tag":
            check(len(p.title.strip()) >= 2, "Name this belonging.", 400)
            t = Tag(
                owner=u.id, label=p.title, token="FLY-" + secrets.token_hex(12).upper()
            )
            d.add(t)
            d.flush()
            target = t.id
        elif op == "revoke":
            t = get(d, Tag, p.id)
            check(t.owner == u.id)
            d.delete(t)
        elif op == "scan":
            check(p.place in rank.CAT["places"], "Choose a location.", 400)
            t = d.scalar(select(Tag).where(Tag.token == p.code.upper().strip()))
            if not t:
                deny("This tag is unknown or revoked.", 404)
            target = t.id
            check(
                not d.scalar(
                    select(Event).where(
                        Event.action == "scan",
                        Event.target == t.id,
                        Event.actor == u.id,
                        Event.created > now() - 300000,
                    )
                ),
                "This scan has already been reported.",
                409,
            )
            notify(
                d,
                t.owner,
                "Your tag for "
                + t.label
                + " was scanned near "
                + p.place
                + ". Contact the campus desk.",
            )
        elif op in ("save", "close", "hide", "restore", "claim", "flag"):
            x = get(d, Item, p.id)
            if op == "save":
                s = d.scalar(
                    select(Saved).where(Saved.item == x.id, Saved.owner == u.id)
                )
                if s:
                    d.delete(s)
                else:
                    check(x.status in ("Open", "Reserved") or u.id == x.owner)
                    d.add(Saved(item=x.id, owner=u.id))
            elif op == "flag":
                check(x.status == "Open")
                for a in d.scalars(select(Account).where(Account.admin == True)):
                    notify(d, a.id, "Flagged for review · " + x.title, x.id)
            elif op == "claim":
                check(
                    not u.admin
                    and x.kind == "found"
                    and x.owner != u.id
                    and x.status == "Open",
                    "You cannot claim this report.",
                    409,
                )
                check(
                    len(p.proof.strip()) >= 12,
                    "Describe a private identifying detail in at least 12 characters.",
                    400,
                )
                if p.linked:
                    link = get(d, Item, p.linked)
                    check(
                        link.owner == u.id
                        and link.kind == "lost"
                        and link.status == "Open"
                    )
                check(
                    not d.scalar(
                        select(Claim).where(Claim.item == x.id, Claim.owner == u.id)
                    ),
                    "A claim already exists for this item.",
                    409,
                )
                c = Claim(item=x.id, owner=u.id, proof=p.proof, linked=p.linked or None)
                d.add(c)
                d.flush()
                target = c.id
                for a in d.scalars(select(Account).where(Account.admin == True)):
                    notify(d, a.id, "Ownership review required · " + x.title, x.id)
                notify(d, u.id, "Claim received · " + x.title, x.id)
            else:
                if op == "close":
                    check(x.owner == u.id)
                else:
                    check(u.admin)
                check(
                    x.status == ("Hidden" if op == "restore" else "Open"),
                    "This report has changed. Refresh and try again.",
                    409,
                )
                x.status = {"close": "Closed", "hide": "Hidden", "restore": "Open"}[op]
                if op != "restore":
                    close_others(d, x)
                notify(d, x.owner, x.title + " · " + x.status, x.id)
                ctl.version += 1
        elif op in ("approve", "reject", "confirm", "renew", "withdraw"):
            c = get(d, Claim, p.id)
            x = get(d, Item, c.item)
            if op == "withdraw":
                check(c.owner == u.id and c.status in ("Pending", "Approved"))
                if c.status == "Approved":
                    x.status = "Open"
                    ctl.version += 1
                invalidate(d, c, "Withdrawn")
            else:
                check(
                    u.admin and c.owner != u.id,
                    "Another staff member must review your claim.",
                )
                if op == "approve":
                    check(
                        c.status == "Pending" and x.status == "Open",
                        "Item unavailable.",
                        409,
                    )
                    check(
                        len(p.note.strip()) >= 5,
                        "Record why the evidence is sufficient.",
                        400,
                    )
                    c.note = p.note
                    reserve(d, c, x)
                    ctl.version += 1
                elif op == "reject":
                    check(
                        c.status in ("Pending", "Approved"),
                        "Claim already handled.",
                        409,
                    )
                    check(len(p.note.strip()) >= 5, "Provide a reason.", 400)
                    if c.status == "Approved":
                        x.status = "Open"
                        ctl.version += 1
                    c.note = p.note
                    invalidate(d, c, "Rejected")
                    notify(
                        d, c.owner, "Claim rejected · " + x.title + ". " + c.note, x.id
                    )
                else:
                    check(
                        c.status == "Approved" and x.status == "Reserved",
                        "This pickup is not active.",
                        409,
                    )
                    if op == "renew":
                        reserve(d, c, x)
                    else:
                        check(
                            c.expires > now() and c.attempts < 5,
                            "Code expired or locked. Issue a new one.",
                            409,
                        )
                        if not hmac.compare_digest(
                            c.code.encode(), p.code.strip().encode()
                        ):
                            c.attempts += 1
                            audit(d, u, "Incorrect pickup code", c.id)
                            return JSONResponse(
                                {
                                    "detail": f"Wrong pickup code. {5-c.attempts} attempts left."
                                },
                                409,
                            )
                        invalidate(d, c, "Returned")
                        x.status = "Returned"
                        if c.linked:
                            old = get(d, Item, c.linked)
                            if old.status == "Open":
                                old.status = "Returned"
                        close_others(d, x, c.id)
                        ctl.version += 1
                        for owner in (x.owner, c.owner):
                            notify(d, owner, "Return completed · " + x.title, x.id)
        else:
            deny("Unknown action.")
        if op not in ("read", "save"):
            audit(d, u, op, target)
        return {"id": target}


app.mount("/", StaticFiles(directory=rank.BASE / "static", html=True), name="frontend")
