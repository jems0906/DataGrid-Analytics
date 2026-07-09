from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user_id
from app.core.db import get_db
from app.models.analytics import AnalyticsEvent
from app.schemas.analytics import AnalyticsEventCreate

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.post("/events")
def create_analytics_event(
    payload: AnalyticsEventCreate,
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    event = AnalyticsEvent(user_id=user_id, event_name=payload.event_name, payload=payload.payload)
    db.add(event)
    db.commit()
    return {"ok": True}


@router.get("/summary")
def get_analytics_summary(
    hours: int = Query(default=24, ge=1, le=24 * 30),
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    cutoff = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=hours)
    events = db.scalars(
        select(AnalyticsEvent)
        .where(AnalyticsEvent.user_id == user_id, AnalyticsEvent.created_at >= cutoff)
        .order_by(AnalyticsEvent.created_at.desc())
    ).all()

    counts: dict[str, int] = {}
    for event in events:
        counts[event.event_name] = counts.get(event.event_name, 0) + 1

    by_event = [
        {"event_name": event_name, "count": count}
        for event_name, count in sorted(counts.items(), key=lambda item: item[1], reverse=True)
    ]
    return {
        "hours": hours,
        "total_events": len(events),
        "unique_events": len(by_event),
        "by_event": by_event,
    }


@router.get("/timeseries")
def get_analytics_timeseries(
    event_name: str = Query(..., min_length=1, max_length=100),
    hours: int = Query(default=24, ge=1, le=24 * 30),
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    cutoff = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=hours)
    events = db.scalars(
        select(AnalyticsEvent)
        .where(
            AnalyticsEvent.user_id == user_id,
            AnalyticsEvent.event_name == event_name,
            AnalyticsEvent.created_at >= cutoff,
        )
        .order_by(AnalyticsEvent.created_at.asc())
    ).all()

    buckets: dict[str, int] = {}
    for event in events:
        hour_key = event.created_at.replace(minute=0, second=0, microsecond=0).isoformat()
        buckets[hour_key] = buckets.get(hour_key, 0) + 1

    return {
        "event_name": event_name,
        "hours": hours,
        "series": [{"bucket": key, "count": value} for key, value in sorted(buckets.items())],
    }
