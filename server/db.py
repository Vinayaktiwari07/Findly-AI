"""SQLAlchemy schema. Unix milliseconds are used throughout the HTTP boundary."""

import os, time, secrets
from sqlalchemy import (
    Column,
    String,
    Integer,
    BigInteger,
    Boolean,
    LargeBinary,
    JSON,
    ForeignKey,
    create_engine,
    Index,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import declarative_base, sessionmaker, deferred
from .rank import BASE


def uid():
    return secrets.token_hex(12)


def now():
    return int(time.time() * 1000)


root = BASE / "data"
root.mkdir(exist_ok=True)
url = os.getenv("DATABASE_URL", f"sqlite:///{root/'findly.sqlite3'}")
if url.startswith("postgresql://"):
    url = url.replace("postgresql://", "postgresql+psycopg://", 1)
is_sqlite = url.startswith("sqlite:")
engine = create_engine(
    url,
    pool_pre_ping=True,
    connect_args={"check_same_thread": False, "timeout": 15} if is_sqlite else {},
)
if is_sqlite:

    @event.listens_for(engine, "connect")
    def enable(conn, _):
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("PRAGMA journal_mode=WAL")


DB = sessionmaker(engine, expire_on_commit=False)
Base = declarative_base()


class Record:
    id = Column(String(48), primary_key=True, default=uid)
    created = Column(BigInteger, default=now, index=True)


def fk(t, **kw):
    return Column(String(48), ForeignKey(t + ".id"), index=True, nullable=False, **kw)


class Account(Record, Base):
    __tablename__ = "accounts"
    name = Column(String(60), unique=True, nullable=False)
    passwd = Column(String(180), nullable=False)
    admin = Column(Boolean, default=False)


class Login(Base):
    __tablename__ = "sessions"
    token = Column(String(64), primary_key=True)
    owner = fk("accounts")
    expires = Column(BigInteger, index=True)


class Item(Record, Base):
    __tablename__ = "items"
    owner = fk("accounts")
    kind = Column(String(12))
    status = Column(String(20), default="Open")
    category = Column(String(50), index=True)
    title = Column(String(90))
    place = Column(String(90))
    at = Column(BigInteger, index=True)
    description = Column(String(650))
    secret = Column(String(500))
    has_image = Column(Boolean, default=False)
    photo = deferred(Column(LargeBinary))
    features = deferred(Column(JSON))
    __table_args__ = (Index("ix_board", "status", "kind", "created"),)


class Claim(Record, Base):
    __tablename__ = "claims"
    owner = fk("accounts")
    item = fk("items")
    linked = Column(String(48), nullable=True)
    proof = Column(String(500))
    status = Column(String(30), default="Pending", index=True)
    code = Column(String(6))
    expires = Column(BigInteger)
    attempts = Column(Integer, default=0)
    note = Column(String(250), default="")
    __table_args__ = (UniqueConstraint("owner", "item"),)


class Tag(Record, Base):
    __tablename__ = "tags"
    owner = fk("accounts")
    label = Column(String(80))
    token = Column(String(40), unique=True)


class Saved(Record, Base):
    __tablename__ = "saved"
    owner = fk("accounts")
    item = fk("items")
    __table_args__ = (UniqueConstraint("owner", "item"),)


class Notice(Record, Base):
    __tablename__ = "notifications"
    owner = fk("accounts")
    body = Column(String(600))
    seen = Column(Boolean, default=False)
    item = Column(String(48))


class Event(Record, Base):
    __tablename__ = "events"
    actor = fk("accounts")
    action = Column(String(60))
    target = Column(String(48))


class Control(Base):
    __tablename__ = "control"
    id = Column(Integer, primary_key=True)
    version = Column(Integer, default=0)


Base.metadata.create_all(engine)
from sqlalchemy.exc import IntegrityError

try:
    with DB.begin() as d:
        if not d.get(Control, 1):
            d.add(Control(id=1))
except IntegrityError:
    pass
