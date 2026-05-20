from pydantic import BaseModel, Field
from typing import Optional


class RoleCreatePayload(BaseModel):
    name: str
    md_content: str
    style: Optional[str] = None
    skills: list[str] = Field(default_factory=list)


class RoleVersionPayload(BaseModel):
    md_content: str
    style: Optional[str] = None
    skills: Optional[list[str]] = None


class RoleUpdatePayload(BaseModel):
    name: Optional[str] = None
    is_favorite: Optional[bool] = None
    is_default: Optional[bool] = None
