from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field

from api.app.services.reports import build_report_draft


router = APIRouter(prefix="/reports", tags=["reports"])


class ReportDraftRequest(BaseModel):
    scene_id: str = Field(min_length=1, max_length=40)
    scene_name: str = ""
    role_name: str = ""
    materials: list[dict[str, Any]] = []
    turns: list[dict[str, Any]] = []


@router.post("/draft")
def create_report_draft(request: ReportDraftRequest) -> dict:
    artifact = build_report_draft(
        scene_id=request.scene_id,
        scene_name=request.scene_name,
        role_name=request.role_name,
        materials=request.materials,
        turns=request.turns,
    )
    return {
        "success": True,
        "message": "ok",
        "data": {
            "artifact": artifact,
        },
    }
