"""Vector search and grounded Q&A over the document corpus."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, status

from app.ai.base import AIProviderError
from app.ai.factory import describe_providers
from app.api.deps import CurrentUser, DbSession
from app.schemas.document import AskResponse, SearchRequest, SearchResponse
from app.services import search as search_service

router = APIRouter(tags=["search"])


@router.post("/search", response_model=SearchResponse)
async def semantic_search(
    payload: SearchRequest, db: DbSession, _: CurrentUser
) -> SearchResponse:
    try:
        return await search_service.search(db, payload)
    except AIProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc


@router.post("/ask", response_model=AskResponse)
async def ask_question(payload: SearchRequest, db: DbSession, _: CurrentUser) -> AskResponse:
    try:
        return await search_service.ask(db, payload)
    except AIProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc


@router.get("/ai/providers", response_model=dict[str, str])
async def active_providers(_: CurrentUser) -> dict[str, str]:
    return describe_providers()
