from fastapi import Header, HTTPException, status

from app.core.config import settings
from app.core.security import decode_access_token


def get_current_user_id(
    authorization: str | None = Header(default=None),
    x_user_id: str | None = Header(default="demo-user"),
) -> str:
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        subject = decode_access_token(token)
        if subject:
            return subject
    if settings.allow_demo_guest:
        return x_user_id or "demo-user"
    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
