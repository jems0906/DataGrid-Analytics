from pydantic import BaseModel, Field


class DatasetSummary(BaseModel):
    id: int
    name: str
    source_type: str
    columns: list[str]

    class Config:
        from_attributes = True


class DatasetRowPayload(BaseModel):
    row_index: int
    data: dict


class DatasetDetail(BaseModel):
    id: int
    name: str
    source_type: str
    columns: list[str]
    rows: list[DatasetRowPayload] = Field(default_factory=list)


class PivotRequest(BaseModel):
    index: str
    columns: str | None = None
    values: str
    aggfunc: str = "sum"


class PivotResponse(BaseModel):
    records: list[dict]
