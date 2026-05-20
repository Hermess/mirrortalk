from datetime import datetime, timezone

from fastapi import APIRouter

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check() -> dict:
    return {
        "success": True,
        "message": "ok",
        "data": {
            "status": "healthy",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    }
