from sqlalchemy import create_engine, text


def build_connection_url(config: dict) -> str:
    source_type = config.get("type")
    if source_type == "sqlite":
        sqlite_path = config.get("sqlite_path") or "./local.db"
        return f"sqlite:///{sqlite_path}"

    host = config.get("host", "localhost")
    port = config.get("port", 5432)
    username = config.get("username", "postgres")
    password = config.get("password", "postgres")
    database = config.get("database", "postgres")
    return f"postgresql+psycopg2://{username}:{password}@{host}:{port}/{database}"


def test_connection(config: dict) -> bool:
    engine = create_engine(build_connection_url(config), pool_pre_ping=True)
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return True


def list_tables(config: dict) -> list[str]:
    engine = create_engine(build_connection_url(config), pool_pre_ping=True)
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                """
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema='public'
                ORDER BY table_name
                """
            )
        ).fetchall()

    if config.get("type") == "sqlite":
        with engine.connect() as conn:
            rows = conn.execute(text("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")).fetchall()
    return [r[0] for r in rows]


def run_query(config: dict, sql: str, limit: int = 200) -> list[dict]:
    engine = create_engine(build_connection_url(config), pool_pre_ping=True)
    query = f"SELECT * FROM ({sql}) as sub LIMIT {int(limit)}"
    with engine.connect() as conn:
        result = conn.execute(text(query))
        return [dict(row._mapping) for row in result]
