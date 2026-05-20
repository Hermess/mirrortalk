from fastapi import Header
from typing import Optional


def get_current_user_id(x_user_id: Optional[str] = Header(default=None)) -> str:
    return x_user_id or "dev-user-001"
