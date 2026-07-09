from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user_id
from app.core.db import get_db
from app.models.dashboard import Dashboard
from app.schemas.dashboard import DashboardCreate, DashboardResponse, DashboardUpdate

router = APIRouter(prefix="/dashboards", tags=["dashboards"])


@router.get("", response_model=list[DashboardResponse])
def list_dashboards(
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    items = db.scalars(
        select(Dashboard).where(Dashboard.owner_id == user_id).order_by(Dashboard.id.desc())
    ).all()
    return items


@router.post("", response_model=DashboardResponse)
def create_dashboard(
    payload: DashboardCreate,
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    dashboard = Dashboard(
        name=payload.name,
        layout=payload.layout,
        widgets=payload.widgets,
        filters=payload.filters,
        saved_views=payload.saved_views,
        owner_id=user_id,
    )
    db.add(dashboard)
    db.commit()
    db.refresh(dashboard)
    return dashboard


@router.patch("/{dashboard_id}", response_model=DashboardResponse)
def update_dashboard(
    dashboard_id: int,
    payload: DashboardUpdate,
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    dashboard = db.get(Dashboard, dashboard_id)
    if not dashboard or dashboard.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Dashboard not found")

    if payload.name is not None:
        dashboard.name = payload.name
    if payload.layout is not None:
        dashboard.layout = payload.layout
    if payload.widgets is not None:
        dashboard.widgets = payload.widgets
    if payload.filters is not None:
        dashboard.filters = payload.filters
    if payload.saved_views is not None:
        dashboard.saved_views = payload.saved_views

    db.add(dashboard)
    db.commit()
    db.refresh(dashboard)
    return dashboard


@router.get("/shared/{token}", response_model=DashboardResponse)
def get_shared_dashboard(token: str, db: Session = Depends(get_db)):
    dashboard = db.scalar(select(Dashboard).where(Dashboard.share_token == token))
    if not dashboard:
        raise HTTPException(status_code=404, detail="Dashboard not found")
    return dashboard
