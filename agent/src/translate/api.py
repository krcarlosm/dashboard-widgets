import asyncio
from typing import Callable, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from src.translate import service
from src.translate.service import TranslateError, TranslateSettings


class GlossaryEntry(BaseModel):
    source: str = Field(max_length=200)
    target: str = Field(max_length=200)


class TranslatePayload(BaseModel):
    text: str = Field(max_length=service.MAX_TEXT_CHARS * 2)
    target: str = "auto"
    model: Optional[str] = Field(default=None, max_length=200)
    systemPrompt: str = Field(default="", max_length=8000)
    glossary: list[GlossaryEntry] = Field(default_factory=list, max_length=200)


class SettingsPayload(BaseModel):
    baseUrl: Optional[str] = Field(default=None, max_length=200)


def create_translate_router(settings: TranslateSettings, require_token: Callable) -> APIRouter:
    router = APIRouter(prefix="/translate", dependencies=[Depends(require_token)])

    def fail(exc: TranslateError) -> HTTPException:
        return HTTPException(status_code=exc.status, detail=str(exc))

    @router.get("/settings")
    async def get_settings():
        return settings.to_dict()

    @router.put("/settings")
    async def put_settings(payload: SettingsPayload):
        try:
            settings.update(payload.baseUrl)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return settings.to_dict()

    @router.get("/models")
    async def models():
        try:
            items = await asyncio.to_thread(service.list_models, settings.base_url)
        except TranslateError as exc:
            raise fail(exc) from exc
        return {"items": items, **settings.to_dict()}

    @router.post("")
    async def translate(payload: TranslatePayload):
        try:
            return await asyncio.to_thread(
                service.translate,
                settings.base_url,
                payload.model or service.DEFAULT_MODEL,
                payload.text,
                payload.target,
                payload.systemPrompt,
                [entry.model_dump() for entry in payload.glossary],
            )
        except TranslateError as exc:
            raise fail(exc) from exc

    return router
