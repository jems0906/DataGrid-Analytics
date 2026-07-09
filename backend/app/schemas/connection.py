from pydantic import BaseModel, Field


class ConnectionConfig(BaseModel):
    type: str = Field(pattern="^(postgresql|sqlite)$")
    host: str | None = None
    port: int | None = 5432
    username: str | None = None
    password: str | None = None
    database: str | None = None
    sqlite_path: str | None = None


class SaveConnectionRequest(BaseModel):
    name: str
    type: str = Field(pattern="^(postgresql|sqlite)$")
    config: dict


class QueryPreviewRequest(BaseModel):
    sql: str
    connection_id: int | None = None
    config: ConnectionConfig | None = None
