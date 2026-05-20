from pydantic import BaseModel, Field
from fastapi import APIRouter, HTTPException

from api.app.config import get_settings
from api.app.services.dialogue import generate_dialogue_reply_result, strip_role_intro


router = APIRouter(prefix="/dialogue", tags=["dialogue"])


class DialogueRole(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    style: str = ""
    skills: list[str] = []
    md_content: str = ""


class DialogueMaterial(BaseModel):
    label: str = ""
    input_type: str = ""
    file_name: str = ""
    file_type: str = ""
    summary: str = ""
    content: str = ""


class DialogueHistoryTurn(BaseModel):
    speaker: str = Field(pattern="^(user|assistant)$")
    transcript: str = Field(min_length=1, max_length=4000)


class DialogueReplyRequest(BaseModel):
    scene_id: str = Field(min_length=1, max_length=40)
    transcript: str = Field(min_length=1, max_length=8000)
    role: DialogueRole
    materials: list[DialogueMaterial] = []
    history: list[DialogueHistoryTurn] = []
    session_memory_md: str = Field(default="", max_length=12000)
    web_search_enabled: bool = False
    web_search_provider: str = "SearXNG"
    web_search_endpoint: str = ""
    web_search_max_results: int = Field(default=4, ge=1, le=8)


@router.post("/reply")
async def dialogue_reply(request: DialogueReplyRequest) -> dict:
    try:
        result = await generate_dialogue_reply_result(
            settings=get_settings(),
            scene_id=request.scene_id,
            transcript=request.transcript,
            role=request.role.model_dump(),
            materials=[material.model_dump() for material in request.materials],
            history=[turn.model_dump() for turn in request.history],
            session_memory_md=request.session_memory_md,
            web_search_enabled=request.web_search_enabled,
            web_search_provider=request.web_search_provider,
            web_search_endpoint=request.web_search_endpoint,
            web_search_max_results=request.web_search_max_results,
        )
    except Exception as error:
        raise HTTPException(status_code=502, detail=str(error)) from error

    return {
        "success": True,
        "message": "ok",
        "data": {
            "reply_text": strip_role_intro(result.reply_text, request.role.name),
            "search_trace": result.search_trace,
        },
    }
