from pydantic import BaseModel, Field


class DashboardCreate(BaseModel):
    name: str
    layout: list[dict] = Field(default_factory=list)
    widgets: list[dict] = Field(default_factory=list)
    filters: list[dict] = Field(default_factory=list)
    saved_views: list[dict] = Field(default_factory=list)


class DashboardUpdate(BaseModel):
    name: str | None = None
    layout: list[dict] | None = None
    widgets: list[dict] | None = None
    filters: list[dict] | None = None
    saved_views: list[dict] | None = None


class DashboardResponse(BaseModel):
    id: int
    name: str
    layout: list[dict]
    widgets: list[dict]
    filters: list[dict]
    saved_views: list[dict]
    share_token: str

    class Config:
        from_attributes = True
