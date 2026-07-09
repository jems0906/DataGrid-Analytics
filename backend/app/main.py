from app.api.auth import router as auth_router
from app.api.analytics import router as analytics_router
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.connections import router as connections_router
from app.api.dashboards import router as dashboards_router
from app.api.datasets import router as datasets_router
from app.api.health import router as health_router
from app.core.config import settings
from app.core.db import Base, engine


Base.metadata.create_all(bind=engine)

with engine.begin() as conn:
    conn.execute(text("ALTER TABLE dashboards ADD COLUMN IF NOT EXISTS filters JSONB NOT NULL DEFAULT '[]'::jsonb"))
    conn.execute(text("ALTER TABLE dashboards ADD COLUMN IF NOT EXISTS saved_views JSONB NOT NULL DEFAULT '[]'::jsonb"))

app = FastAPI(title=settings.app_name)

origins = [origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(auth_router)
app.include_router(analytics_router)
app.include_router(connections_router)
app.include_router(datasets_router)
app.include_router(dashboards_router)
