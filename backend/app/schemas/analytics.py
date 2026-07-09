from pydantic import BaseModel, Field


class AnalyticsEventCreate(BaseModel):
    event_name: str = Field(min_length=1, max_length=100)
    payload: dict = Field(default_factory=dict)
