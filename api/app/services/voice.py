from __future__ import annotations

import base64
from uuid import uuid4

import httpx

from api.app.config import Settings


VOICE_MIME_TYPES = {
    "mp3": "audio/mpeg",
    "wav": "audio/wav",
    "ogg_opus": "audio/ogg",
    "opus": "audio/ogg",
}


class TTSConfigError(RuntimeError):
    pass


async def synthesize_doubao_tts(
    *,
    settings: Settings,
    text: str,
    voice_type: str | None = None,
    speed_ratio: float = 0.94,
    pitch_ratio: float = 1.0,
    encoding: str = "mp3",
) -> dict:
    app_id = settings.volcengine_tts_app_id.strip()
    access_token = settings.volcengine_tts_access_token.strip()
    if not app_id or not access_token:
        raise TTSConfigError("豆包 TTS 未配置 APP ID 或 Access Token。")

    voice = voice_type or settings.volcengine_tts_default_voice
    audio_encoding = encoding or "mp3"
    request_id = uuid4().hex
    payload = {
        "app": {
            "appid": app_id,
            "token": access_token,
            "cluster": settings.volcengine_tts_cluster,
        },
        "user": {
            "uid": "mirrortalk-local",
        },
        "audio": {
            "voice_type": voice,
            "encoding": audio_encoding,
            "speed_ratio": speed_ratio,
            "volume_ratio": 1.0,
            "pitch_ratio": pitch_ratio,
        },
        "request": {
            "reqid": request_id,
            "text": text,
            "text_type": "plain",
            "operation": "query",
        },
    }

    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            settings.volcengine_tts_url,
            headers={"Authorization": f"Bearer;{access_token}", "Content-Type": "application/json"},
            json=payload,
        )
    response.raise_for_status()
    data = response.json()

    if data.get("code") not in (0, 3000, "0", "3000"):
        message = data.get("message") or data.get("msg") or "豆包 TTS 合成失败。"
        raise RuntimeError(str(message))

    audio_base64 = data.get("data")
    if not audio_base64:
        raise RuntimeError("豆包 TTS 未返回音频数据。")

    mime_type = VOICE_MIME_TYPES.get(audio_encoding, "audio/mpeg")
    # Validate base64 early so frontend receives a playable data URL.
    base64.b64decode(audio_base64)
    return {
        "audio_url": f"data:{mime_type};base64,{audio_base64}",
        "mime_type": mime_type,
        "voice_type": voice,
        "request_id": request_id,
        "provider": "火山引擎豆包语音合成",
    }
