from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
from typing import Any


LEGACY_PREVIEW_MESSAGE = "旧历史只迁移了文件名，请重新上传原文件后再预览或作为上下文。"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _database_path() -> Path:
    configured = os.environ.get("MIRRORTALK_CONVERSATION_DB_PATH", "").strip()
    if configured:
        return Path(configured).expanduser()
    return Path.cwd() / ".mirrortalk" / "conversations.sqlite3"


def _connect() -> sqlite3.Connection:
    database_path = _database_path()
    database_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(database_path)
    connection.row_factory = sqlite3.Row
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS conversations (
            user_id TEXT NOT NULL,
            conversation_id TEXT NOT NULL,
            payload TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (user_id, conversation_id)
        )
        """
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_conversations_user_updated ON conversations(user_id, updated_at DESC)"
    )
    return connection


def _normalize_material_for_migration(material: dict[str, Any]) -> dict[str, Any]:
    normalized = deepcopy(material)
    source = normalized.get("source")
    preview_mode = normalized.get("previewMode") or normalized.get("preview_mode")
    if source == "uploaded" or preview_mode in {"native-pdf", "converted-pdf"}:
        normalized["previewMode"] = "unsupported"
        normalized["previewMessage"] = LEGACY_PREVIEW_MESSAGE
        normalized["previewPages"] = []
        normalized.pop("previewUrl", None)
        normalized.pop("preview_url", None)
        normalized.pop("previewMimeType", None)
        normalized.pop("preview_mime_type", None)
    return normalized


def _normalize_record(record: dict[str, Any], *, migrated: bool = False) -> dict[str, Any]:
    normalized = deepcopy(record)
    normalized.setdefault("id", f"conv_{int(datetime.now().timestamp() * 1000)}")
    normalized.setdefault("title", "未命名对话")
    normalized.setdefault("startedAt", _now_iso())
    normalized.setdefault("materials", [])
    normalized.setdefault("turns", [])
    normalized.setdefault("migrationStatus", "migrated" if migrated else "server-synced")
    normalized["materials"] = [
        _normalize_material_for_migration(material) if migrated else deepcopy(material)
        for material in normalized.get("materials", [])
        if isinstance(material, dict)
    ]
    return normalized


def list_conversation_records(user_id: str) -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            """
            SELECT payload
            FROM conversations
            WHERE user_id = ?
            ORDER BY updated_at DESC
            """,
            (user_id,),
        ).fetchall()
    return [json.loads(row["payload"]) for row in rows]


def get_conversation_record(user_id: str, conversation_id: str) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute(
            """
            SELECT payload
            FROM conversations
            WHERE user_id = ? AND conversation_id = ?
            """,
            (user_id, conversation_id),
        ).fetchone()
    return json.loads(row["payload"]) if row else None


def upsert_conversation_record(user_id: str, record: dict[str, Any]) -> dict[str, Any]:
    normalized = _normalize_record(record)
    updated_at = _now_iso()
    normalized["serverUpdatedAt"] = updated_at
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO conversations(user_id, conversation_id, payload, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, conversation_id)
            DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
            """,
            (
                user_id,
                str(normalized.get("id")),
                json.dumps(normalized, ensure_ascii=False),
                updated_at,
            ),
        )
    return deepcopy(normalized)


def migrate_local_conversation_records(user_id: str, records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    migrated_records = [_normalize_record(record, migrated=True) for record in records if isinstance(record, dict)]
    updated_at = _now_iso()
    with _connect() as connection:
        for index, record in enumerate(migrated_records):
            record["serverUpdatedAt"] = updated_at
            # Preserve the legacy order while still sorting newest migrations first.
            record_updated_at = f"{updated_at}-{index:04d}"
            connection.execute(
                """
                INSERT INTO conversations(user_id, conversation_id, payload, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(user_id, conversation_id)
                DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
                """,
                (
                    user_id,
                    str(record.get("id")),
                    json.dumps(record, ensure_ascii=False),
                    record_updated_at,
                ),
            )
    return deepcopy(migrated_records)
