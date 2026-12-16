"""Destructive only inside a disposable test database selected here, never the live DATABASE_URL."""

import os, tempfile, base64, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
temp = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = os.environ.get(
    "FINDLY_TEST_DB", "sqlite:///" + temp.name + "/test.db"
)
os.environ.pop("FINDLY_HTTPS", None)
os.environ.pop("FINDLY_SETUP_KEY", None)
os.environ.pop("FINDLY_INVITE", None)
from fastapi.testclient import TestClient
from sqlalchemy.engine import make_url

if "FINDLY_TEST_DB" in os.environ:
    url = make_url(os.environ["FINDLY_TEST_DB"])
    if not (
        url.get_backend_name() == "postgresql"
        and url.database == "findly_test"
        and url.host in ("127.0.0.1", "localhost")
    ):
        raise RuntimeError("Tests require a disposable local findly_test database")
from server.main import app, buckets, rank, DB, Claim
from server.db import Base, engine
from server.rank import CAT
import pytest, time


def client(name):
    c = TestClient(app, headers={"x-findly": "1"})
    r = c.post(
        "/api/auth/register", json={"name": name, "password": "a-fixture-" + name}
    )
    assert r.status_code == 200, r.text
    return c


def action(c, op, code_expected=200, **kw):
    r = c.post("/api/action", json={"op": op, **kw})
    assert r.status_code == code_expected, r.text
    return r.json().get("id")


def state(c):
    return c.get("/api/state").json()


def photo(key):
    return (
        "data:image/jpeg;base64,"
        + base64.b64encode(
            (rank.BASE / ("static/items/" + key + ".jpg")).read_bytes()
        ).decode()
    )


def post(
    c, kind="found", image="", secret="Mint engraving on the inside", code_expected=200
):
    return action(
        c,
        "post",
        kind=kind,
        image=image,
        title="Black smartwatch",
        description="Square dial sports watch with a dark strap",
        category="Watches",
        place="Central Library",
        secret=secret,
        at=int(time.time() * 1000) - 10000,
        code_expected=code_expected,
    )


def ask(c, i, code=200, **kw):
    return action(
        c, "claim", code, id=i, proof="There is a mint engraving inside", **kw
    )


@pytest.fixture
def users():
    assert (
        "FINDLY_TEST_DB" not in os.environ
        or "findly_test" in os.environ["FINDLY_TEST_DB"]
    )
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    from server.main import Control, _cache

    with DB.begin() as d:
        d.add(Control(id=1))
    _cache.clear()
    buckets.clear()
    return client("desk"), client("student"), client("finder")


def test_roles(users):
    a, s, f = users
    assert state(a)["user"]["admin"] and not state(s)["user"]["admin"]
    assert not state(s)["stats"]
    assert TestClient(app).get("/api/items").status_code == 401
    assert TestClient(app).post("/api/action", json={"op": "read"}).status_code == 403
    assert s.post("/api/logout").status_code == 200
    assert s.get("/api/state").status_code == 401
    assert (
        s.post(
            "/api/auth/login", json={"name": "student", "password": "a-fixture-student"}
        ).status_code
        == 200
    )


def test_private_evidence_and_media(users):
    a, s, f = users
    i = post(f, image=photo("a0"))
    c = ask(s, i)
    assert "secret" not in s.get("/api/items").json()["rows"][0]
    assert not state(f)["claims"]
    assert state(a)["claims"][0]["item"]["secret"].startswith("Mint")
    assert TestClient(app).get("/api/photo/" + i).status_code == 401
    assert s.get("/api/photo/" + i).headers["content-type"] == "image/jpeg"
    action(s, "approve", 403, id=c, note="Details verified")
    action(f, "approve", 403, id=c, note="Details verified")


def test_dupes_and_rejection(users):
    a, s, f = users
    i = post(f)
    ask(f, i, 409)
    ask(s, i)
    ask(s, i, 409)
    c = state(s)["claims"][0]["id"]
    action(a, "reject", id=c, note="Mark does not match")
    action(a, "approve", 409, id=c, note="Trying again")
    assert state(s)["claims"][0]["status"] == "Rejected"
    assert a.get("/api/items").json()["rows"][0]["status"] == "Open"


def test_pickup(users):
    a, s, f = users
    j = post(s, "lost")
    i = post(f)
    c = ask(s, i, linked=j)
    action(a, "confirm", 409, id=c, code="000000")
    action(a, "approve", id=c, note="Matched witness mark")
    assert "code" not in state(a)["claims"][0]
    code = state(s)["claims"][0]["code"]
    wrong = "123456" if code != "123456" else "000000"
    action(s, "confirm", 403, id=c, code=code)
    for _ in range(5):
        action(a, "confirm", 409, id=c, code=wrong)
    action(a, "confirm", 409, id=c, code=code)
    action(a, "renew", id=c)
    code = state(s)["claims"][0]["code"]
    action(a, "confirm", id=c, code=code)
    action(a, "confirm", 409, id=c, code=code)
    assert (
        a.get("/api/items").json()["total"] == 0 and state(a)["stats"]["returned"] == 1
    )


def test_expiry(users):
    a, s, f = users
    i = post(f)
    c = ask(s, i)
    action(a, "approve", id=c, note="Matched description")
    with DB.begin() as d:
        d.get(Claim, c).expires = 1
    action(a, "confirm", 409, id=c, code=state(s)["claims"][0]["code"])
    action(s, "withdraw", id=c)
    assert state(a)["stats"]["found"] == 1


def test_competing_claims(users):
    a, s, f = users
    u = client("other")
    i = post(f)
    c = ask(s, i)
    c2 = ask(u, i)
    action(a, "approve", id=c, note="Witness mark")
    action(a, "approve", 409, id=c2, note="Another person")
    action(a, "confirm", id=c, code=state(s)["claims"][0]["code"])
    assert state(u)["claims"][0]["status"] == "Closed"


def test_tags(users):
    a, s, f = users
    t = action(s, "tag", title="My bicycle")
    token = state(s)["tags"][0]["token"]
    assert state(f)["tags"] == []
    action(f, "scan", code=token, place="Central Library")
    action(f, "scan", 409, code=token, place="Central Library")
    assert "Central Library" in state(s)["notices"][0]["body"]
    action(f, "revoke", 403, id=t)
    action(s, "revoke", id=t)
    action(f, "scan", 404, code=token, place="Central Library")


def test_matching(users):
    a, s, f = users
    i = post(f, image=photo("a0"))
    j = post(s, "lost", photo("b0"))
    top = s.get("/api/matches/" + j).json()[0]
    assert top["id"] == i and top["score"] > 50 and "secret" not in top["item"]
    assert state(f)["notices"]
    assert (
        s.post("/api/visual", json={"image": photo("a0")}).json()["results"][0]["id"]
        == i
    )
    action(s, "read")
    assert all(n["seen"] for n in state(s)["notices"])


def test_moderation(users):
    a, s, f = users
    i = post(f)
    action(s, "save", id=i)
    assert s.get("/api/items?scope=saved&q=watch").json()["total"] == 1
    action(s, "flag", id=i)
    action(s, "hide", 403, id=i)
    action(a, "hide", id=i)
    assert s.get("/api/items").json()["total"] == 0
    action(a, "restore", id=i)
    action(s, "close", 403, id=i)
    action(f, "close", id=i)
    assert state(a)["events"][0]["action"] == "close"


def test_bad_data(users):
    a, s, f = users
    post(f, image="data:image/jpeg;base64,aaaa", code_expected=400)
    post(s, secret="", code_expected=400)
    i = post(f)
    action(s, "claim", 400, id=i, proof="x")
    assert s.get("/api/items?scope=admin").status_code == 403


def test_concurrent_pickup_approval(users):
    from concurrent.futures import ThreadPoolExecutor

    a, s, f = users
    other = client("other")
    i = post(f)
    cs = [ask(s, i), ask(other, i)]

    def try_approve(key):
        with TestClient(
            app, headers={"x-findly": "1"}, cookies=dict(a.cookies)
        ) as actor:
            return actor.post(
                "/api/action",
                json={"op": "approve", "id": key, "note": "Other matching features"},
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(try_approve, cs)) == [200, 409]
    assert sum(c["status"] == "Approved" for c in state(a)["claims"]) == 1


def test_desk_cannot_claim(users):
    a, s, f = users
    ask(a, post(f), 409)


def test_postgres_schema_compiles():
    from sqlalchemy import create_mock_engine

    ddl = []
    postgres = create_mock_engine(
        "postgresql+psycopg://",
        lambda sql, *args, **kw: ddl.append(str(sql.compile(dialect=postgres.dialect))),
    )
    Base.metadata.create_all(postgres)
    assert any("CREATE TABLE items" in t and "BYTEA" in t for t in ddl)
    assert any("CREATE TABLE claims" in t and "UNIQUE" in t for t in ddl)
