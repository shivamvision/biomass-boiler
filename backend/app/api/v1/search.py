"""Vector search and grounded Q&A over the document corpus."""

from __future__ import annotations

import re

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import selectinload

from app.ai.base import AIProviderError
from app.ai.factory import describe_providers
from app.api.deps import CurrentUser, DbSession
from app.api.v1.boiler_models import search_filter, with_counts
from app.api.v1.documents import DOCUMENT_LOADS, document_search_filter
from app.api.v1.issues import issue_search_filter, visible_issues
from app.models.boiler import BoilerModel
from app.models.document import Document, DocumentStatus
from app.models.issue import Issue
from app.schemas.boiler import QuickSearchResponse
from app.schemas.document import AskResponse, DocumentRead, SearchRequest, SearchResponse
from app.schemas.issue import IssueRead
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


def _code_tokens(text: str) -> list[str]:
    """Pieces of a scanned barcode/QR payload worth matching on their own.

    Rating-plate codes often pack several fields together ("MODEL;SERIAL" or a
    URL with query parameters), which never match as a single string.
    """
    tokens = [t for t in re.split(r"[\s;,|/=&?#:]+", text) if len(t) >= 3]
    return list(dict.fromkeys(tokens))[:8]


@router.get("/search/quick", response_model=QuickSearchResponse)
async def quick_search(
    db: DbSession,
    user: CurrentUser,
    q: str = Query(..., min_length=1, max_length=500),
    limit: int = Query(5, ge=1, le=20),
) -> QuickSearchResponse:
    """Instant keyword lookup across boiler models, document titles and the
    caller's cases (by reference or serial number). Also used for scanned codes.

    No embedding call, so it is cheap enough to run on every keystroke.
    """
    tokens = _code_tokens(q)
    model_clauses = [search_filter(q)] + [BoilerModel.model_number.ilike(t) for t in tokens]
    models = list(
        (
            await db.execute(
                select(BoilerModel)
                .where(or_(*model_clauses), BoilerModel.is_active.is_(True))
                .order_by(BoilerModel.name)
                .limit(limit)
            )
        ).scalars()
    )
    issue_clauses = [issue_search_filter(q)] + [Issue.serial_number.ilike(t) for t in tokens]
    issues = list(
        (
            await db.execute(
                select(Issue)
                .options(selectinload(Issue.boiler_model), selectinload(Issue.reporter))
                .where(or_(*issue_clauses), *visible_issues(user))
                .order_by(Issue.created_at.desc())
                .limit(limit)
            )
        ).scalars()
    )
    documents = list(
        (
            await db.execute(
                select(Document)
                .options(*DOCUMENT_LOADS)
                .where(document_search_filter(q), Document.status == DocumentStatus.READY)
                .order_by(Document.title)
                .limit(limit)
            )
        ).scalars()
    )
    return QuickSearchResponse(
        query=q,
        boiler_models=await with_counts(db, models),
        documents=[DocumentRead.model_validate(d) for d in documents],
        issues=[IssueRead.model_validate(i) for i in issues],
    )


@router.get("/ai/providers", response_model=dict[str, str])
async def active_providers(_: CurrentUser) -> dict[str, str]:
    return describe_providers()
