from datetime import UTC, datetime, timedelta
import hashlib

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.query_cache import QueryCache


def make_cache_key(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def get_cached_result(db: Session, key: str) -> list[dict] | None:
    entry = db.scalar(select(QueryCache).where(QueryCache.cache_key == key))
    if not entry:
        return None

    now = datetime.now(UTC).replace(tzinfo=None)
    if entry.expires_at <= now:
        db.delete(entry)
        db.commit()
        return None

    return entry.result


def put_cached_result(db: Session, key: str, result: list[dict], ttl_seconds: int) -> None:
    now = datetime.now(UTC).replace(tzinfo=None)
    expires_at = now + timedelta(seconds=ttl_seconds)

    entry = db.scalar(select(QueryCache).where(QueryCache.cache_key == key))
    if entry:
        entry.result = result
        entry.expires_at = expires_at
        db.add(entry)
    else:
        db.add(QueryCache(cache_key=key, result=result, expires_at=expires_at))

    db.commit()
