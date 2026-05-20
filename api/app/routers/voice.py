from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field
from fastapi import APIRouter, HTTPException

from api.app.config import get_settings
from api.app.services.voice import TTSConfigError, synthesize_doubao_tts


router = APIRouter(prefix="/voice", tags=["voice"])


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=800)
    voice_type: Optional[str] = None
    speed_ratio: float = Field(default=0.94, ge=0.6, le=1.4)
    pitch_ratio: float = Field(default=1.0, ge=0.6, le=1.4)
    encoding: str = "mp3"


@router.post("/tts")
async def synthesize_tts(request: TTSRequest) -> dict:
    try:
        data = await synthesize_doubao_tts(
            settings=get_settings(),
            text=request.text,
            voice_type=request.voice_type,
            speed_ratio=request.speed_ratio,
            pitch_ratio=request.pitch_ratio,
            encoding=request.encoding,
        )
    except TTSConfigError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except Exception as error:
        raise HTTPException(status_code=502, detail=str(error)) from error

    return {
        "success": True,
        "message": "ok",
        "data": data,
    }
