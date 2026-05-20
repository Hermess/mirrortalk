from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from api.app.services.attachments import build_attachment_preview, get_cached_preview_path

router = APIRouter(prefix="/attachments", tags=["attachments"])


@router.post("/preview")
async def preview_attachment(file: UploadFile = File(...), label: str = Form("材料")) -> dict:
    payload = await file.read()
    preview = build_attachment_preview(file.filename or "attachment", label, payload)
    return {
        "success": True,
        "message": "ok",
        "data": preview,
    }


@router.get("/previews/{preview_id}")
async def get_attachment_preview(preview_id: str) -> FileResponse:
    path = get_cached_preview_path(preview_id)
    if path is None:
        raise HTTPException(status_code=404, detail="Preview not found")
    return FileResponse(path, media_type="application/pdf", filename=path.name, content_disposition_type="inline")
