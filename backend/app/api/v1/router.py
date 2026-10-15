from fastapi import APIRouter

from app.api.v1 import (
    auth,
    boiler_models,
    collections,
    conversations,
    documents,
    issues,
    me,
    notifications,
    search,
    stats,
    support,
    taxonomy,
    users,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(me.router)
api_router.include_router(users.router)
api_router.include_router(collections.router)
api_router.include_router(taxonomy.router)
api_router.include_router(documents.router)
api_router.include_router(boiler_models.router)
api_router.include_router(issues.router)
api_router.include_router(conversations.router)
api_router.include_router(notifications.router)
api_router.include_router(search.router)
api_router.include_router(stats.router)
api_router.include_router(support.router)
