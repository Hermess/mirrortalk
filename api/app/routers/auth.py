from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException

from api.app.schemas.auth import LoginPayload, RequestCodePayload

router = APIRouter(prefix="/auth", tags=["auth"])
DEV_CODE = "123456"


@router.post("/request-code")
def request_code(payload: RequestCodePayload) -> dict:
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)
    return {
        "success": True,
        "message": f"开发验证码已发送到 {payload.email}",
        "data": {
            "verification_code": DEV_CODE,
            "expires_at": expires_at.isoformat(),
        },
    }


@router.post("/login")
def login(payload: LoginPayload) -> dict:
    if payload.verification_code != DEV_CODE:
        raise HTTPException(status_code=400, detail="验证码错误")

    return {
        "success": True,
        "message": "登录成功",
        "data": {
            "access_token": "dev-token-ai-dialog",
            "user": {
                "id": "dev-user-001",
                "email": payload.email,
            },
        },
    }
