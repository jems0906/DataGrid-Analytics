from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "DataGrid Analytics API"
    app_env: str = "development"
    database_url: str = "postgresql+psycopg2://postgres:postgres@db:5432/datagrid"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    allow_demo_guest: bool = True
    jwt_secret: str = "replace-this-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24
    query_cache_ttl_seconds: int = 120

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", case_sensitive=False)


settings = Settings()
