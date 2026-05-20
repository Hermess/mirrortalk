from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from api.app.services.conversations import (
    get_conversation_record,
    list_conversation_records,
    migrate_local_conversation_records,
    upsert_conversation_record,
)


router = APIRouter(tags=["conversations"])


class LocalConversationMigrationRequest(BaseModel):
    records: list[dict[str, Any]] = Field(default_factory=list)


def _user_id(x_user_id: Optional[str] = Header(default=None)) -> str:
    return (x_user_id or "demo-user").strip() or "demo-user"


@router.get("/conversations")
def get_conversations(x_user_id: Optional[str] = Header(default=None)) -> dict:
    user_id = _user_id(x_user_id)
    return {
        "success": True,
        "message": "ok",
        "data": {
            "records": list_conversation_records(user_id),
        },
    }


@router.get("/conversations/{conversation_id}")
def get_conversation(conversation_id: str, x_user_id: Optional[str] = Header(default=None)) -> dict:
    user_id = _user_id(x_user_id)
    record = get_conversation_record(user_id, conversation_id)
    if not record:
        raise HTTPException(status_code=404, detail="conversation not found")
    return {
        "success": True,
        "message": "ok",
        "data": {
            "record": record,
        },
    }


@router.post("/conversations")
def save_conversation(
    record: dict[str, Any],
    x_user_id: Optional[str] = Header(default=None),
) -> dict:
    user_id = _user_id(x_user_id)
    saved = upsert_conversation_record(user_id, record)
    return {
        "success": True,
        "message": "ok",
        "data": {
            "record": saved,
        },
    }


@router.post("/migrations/local-conversations")
def migrate_local_conversations(
    request: LocalConversationMigrationRequest,
    x_user_id: Optional[str] = Header(default=None),
) -> dict:
    user_id = _user_id(x_user_id)
    migrated = migrate_local_conversation_records(user_id, request.records)
    return {
        "success": True,
        "message": "ok",
        "data": {
            "migrated_count": len(migrated),
            "records": migrated,
        },
    }
