from datetime import datetime
import secrets

from sqlalchemy import DateTime, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class Dashboard(Base):
    __tablename__ = "dashboards"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    owner_id: Mapped[str] = mapped_column(String(100), nullable=False, default="demo-user")
    layout: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    widgets: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    filters: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    saved_views: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    share_token: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, default=lambda: secrets.token_urlsafe(18))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
