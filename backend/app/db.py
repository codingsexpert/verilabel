from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings


class Base(DeclarativeBase):
    """Base class for SQLAlchemy ORM models."""


def normalize_database_url(raw_url: str) -> str:
    """Ensure PostgreSQL URLs use the psycopg v3 SQLAlchemy dialect."""
    url = raw_url.strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://"):]
    if url.startswith("postgresql://") and "+psycopg" not in url:
        return "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


_engine: Engine | None = None
_session_factory: sessionmaker[Session] | None = None


def reset_engine() -> None:
    """Dispose cached engine/sessionmaker (used primarily in tests)."""
    global _engine, _session_factory
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _session_factory = None


LOCAL_FALLBACK_DB_URL = "sqlite:///./verilabel_local.db"


def get_effective_database_url() -> str:
    """Return configured Supabase/PostgreSQL URL or local SQLite fallback for dev."""
    if settings.is_database_configured:
        return normalize_database_url(settings.database_url)
    return LOCAL_FALLBACK_DB_URL


def get_engine() -> Engine:
    """Create or return a cached SQLAlchemy engine."""
    global _engine, _session_factory
    if _engine is None:
        normalized_url = get_effective_database_url()
        if normalized_url.startswith("sqlite"):
            connect_args: dict[str, object] = {"check_same_thread": False}
        elif normalized_url.startswith("postgresql"):
            # Disable psycopg server-side prepared statements for Supabase PgBouncer Transaction Pooler compatibility.
            connect_args = {"prepare_threshold": None}
        else:
            connect_args = {}
        _engine = create_engine(
            normalized_url,
            pool_pre_ping=True,
            connect_args=connect_args,
        )
        _session_factory = sessionmaker(bind=_engine, autoflush=False, autocommit=False)
    return _engine


def init_db() -> None:
    """Create all tables defined on Base metadata if they do not exist."""
    import app.models  # noqa: F401
    from sqlalchemy import text

    engine = get_engine()
    Base.metadata.create_all(bind=engine)
    # Safe additive column migration for existing SQLite / PostgreSQL databases
    with engine.begin() as conn:
        dialect = engine.dialect.name
        if dialect == "sqlite":
            cols = {row[1] for row in conn.execute(text("PRAGMA table_info(batches)"))}
            if "guidelines" not in cols:
                conn.execute(text("ALTER TABLE batches ADD COLUMN guidelines TEXT"))
        elif dialect == "postgresql":
            conn.execute(
                text("ALTER TABLE batches ADD COLUMN IF NOT EXISTS guidelines TEXT")
            )


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request."""
    get_engine()
    assert _session_factory is not None
    db = _session_factory()
    try:
        yield db
    finally:
        db.close()
