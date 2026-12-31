"""Database connectivity for PostgreSQL (Cloud SQL / local) and MySQL via SQLAlchemy."""

from __future__ import annotations

import logging
from functools import lru_cache
from urllib.parse import quote_plus

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from app.config import settings

logger = logging.getLogger(__name__)


def resolve_dialect() -> str:
    """Infers whether to connect via MySQL or PostgreSQL from environment variables."""
    if settings.db_dialect in {"mysql", "postgresql", "postgres"}:
        return "postgresql" if settings.db_dialect == "postgres" else settings.db_dialect
    # Cloud SQL in AI Studio injects SQL_HOST / SQL_USER / SQL_DB_NAME for PostgreSQL
    if os.getenv_present("SQL_HOST") or os.getenv_present("SQL_DB_NAME"):
        return "postgresql"
    return "mysql"


class os:  # Minimal helper avoids shadowing stdlib imports inside module scope
    @staticmethod
    def getenv_present(name: str) -> bool:
        import os as _os

        return bool(_os.getenv(name, "").strip())


def build_connection_url() -> str:
    """Constructs a structured SQLAlchemy URL without logging credentials."""
    dialect = resolve_dialect()
    user = quote_plus(settings.db_user)
    password = quote_plus(settings.db_password)
    host = settings.db_host
    db_name = settings.db_name

    if dialect == "postgresql":
        # Support Unix domain socket paths used by Cloud SQL Auth Proxy (/app/cloudsql/...)
        if host.startswith("/"):
            return f"postgresql+psycopg2://{user}:{password}@/{db_name}?host={quote_plus(host)}"
        port = settings.db_port or "5432"
        return f"postgresql+psycopg2://{user}:{password}@{host}:{port}/{db_name}"

    port = settings.db_port or "3306"
    return f"mysql+pymysql://{user}:{password}@{host}:{port}/{db_name}?charset=utf8mb4"


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    """Creates a pooled SQLAlchemy engine lazily on first DB access."""
    url = build_connection_url()
    dialect = resolve_dialect()
    logger.info("Initializing SQLAlchemy engine for %s database '%s'", dialect, settings.db_name)
    return create_engine(
        url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=10,
        future=True,
    )


def check_db_connection() -> bool:
    """Lightweight connectivity health probe."""
    try:
        with get_engine().connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception as exc:
        logger.warning("Database health probe failed: %s", exc)
        return False
