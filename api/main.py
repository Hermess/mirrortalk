from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.app.config import get_settings
from api.app.routers import attachments, auth, conversations, dialogue, health, reports, roles, voice


settings = get_settings()
app = FastAPI(title=settings.app_name, version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(health.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(roles.router, prefix="/api")
app.include_router(attachments.router, prefix="/api")
app.include_router(voice.router, prefix="/api")
app.include_router(dialogue.router, prefix="/api")
app.include_router(conversations.router, prefix="/api")
app.include_router(reports.router, prefix="/api")
