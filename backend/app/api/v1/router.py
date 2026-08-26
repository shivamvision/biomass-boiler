from fastapi import APIRouter

from app.api.v1 import auth, collections, documents, search, stats, users

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(collections.router)
api_router.include_router(documents.router)
api_router.include_router(search.router)
api_router.include_router(stats.router)
