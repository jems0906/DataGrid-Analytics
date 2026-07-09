from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user_id
from app.core.db import get_db
from app.models.datasource import DatasourceConnection
from app.models.query_cache import QueryCache
from app.schemas.connection import ConnectionConfig, QueryPreviewRequest, SaveConnectionRequest
from app.services.cache import get_cached_result, make_cache_key, put_cached_result
from app.services.datasource import list_tables, run_query, test_connection
from app.core.config import settings

router = APIRouter(prefix="/connections", tags=["connections"])


@router.get("")
def get_connections(
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    items = db.scalars(
        select(DatasourceConnection)
        .where(DatasourceConnection.owner_id == user_id)
        .order_by(DatasourceConnection.id.desc())
    ).all()
    return items


@router.post("/test")
def check_connection(config: ConnectionConfig):
    test_connection(config.model_dump())
    return {"ok": True}


@router.post("")
def save_connection(
    payload: SaveConnectionRequest,
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    conn = DatasourceConnection(
        name=payload.name,
        type=payload.type,
        config=payload.config,
        owner_id=user_id,
    )
    db.add(conn)
    db.commit()
    db.refresh(conn)
    return conn


@router.get("/{connection_id}/tables")
def get_tables(
    connection_id: int,
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    conn = db.get(DatasourceConnection, connection_id)
    if not conn or conn.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Connection not found")
    return {"tables": list_tables(conn.config)}


@router.post("/preview")
def preview_query(
    payload: QueryPreviewRequest,
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    config = None
    cache_identity = ""
    if payload.connection_id:
        conn = db.get(DatasourceConnection, payload.connection_id)
        if not conn or conn.owner_id != user_id:
            raise HTTPException(status_code=404, detail="Connection not found")
        config = conn.config
        cache_identity = f"connection:{conn.id}"
    elif payload.config:
        config = payload.config.model_dump()
        scrubbed = {k: v for k, v in config.items() if k != "password"}
        cache_identity = f"adhoc:{scrubbed}"

    if not config:
        raise HTTPException(status_code=400, detail="Provide connection_id or config")

    key = make_cache_key(f"{user_id}|{cache_identity}|{payload.sql}")
    cached = get_cached_result(db, key)
    if cached is not None:
        return {"records": cached, "cached": True}

    records = run_query(config, payload.sql)
    put_cached_result(db, key, records, settings.query_cache_ttl_seconds)
    return {"records": records, "cached": False}


@router.get("/cache/stats")
def get_cache_stats(db: Session = Depends(get_db)):
    entries = db.scalars(select(QueryCache)).all()
    return {
        "entries": len(entries),
        "ttl_seconds": settings.query_cache_ttl_seconds,
    }


@router.delete("/cache")
def clear_cache(db: Session = Depends(get_db)):
    result = db.execute(delete(QueryCache))
    db.commit()
    return {"cleared": int(result.rowcount or 0)}
