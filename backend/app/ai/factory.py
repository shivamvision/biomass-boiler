"""Resolves the active providers from AI_PROFILE.

    AI_PROFILE=gemini      -> Gemini embeddings + Gemini chat      (testing)
    AI_PROFILE=production  -> Voyage embeddings + Claude chat      (live)
    AI_PROFILE=local       -> self-hosted OpenAI-compatible server (Qwen via the ModelGateway)

Swapping profiles is an env change only; nothing else in the codebase imports a
concrete provider.  Note that changing the *embedding* provider invalidates
existing vectors — re-embed the corpus (POST /documents/{id}/reprocess).
"""

from __future__ import annotations

from functools import lru_cache

from app.ai.base import ChatProvider, EmbeddingProvider
from app.core.config import settings


@lru_cache
def get_embedding_provider() -> EmbeddingProvider:
    if settings.AI_PROFILE == "production":
        from app.ai.voyage import VoyageEmbeddingProvider

        return VoyageEmbeddingProvider()
    if settings.AI_PROFILE == "local":
        from app.ai.openai_compat import OpenAICompatEmbeddingProvider

        return OpenAICompatEmbeddingProvider()

    from app.ai.gemini import GeminiEmbeddingProvider

    return GeminiEmbeddingProvider()


@lru_cache
def get_chat_provider() -> ChatProvider:
    if settings.AI_PROFILE == "production":
        from app.ai.claude import ClaudeChatProvider

        return ClaudeChatProvider()
    if settings.AI_PROFILE == "local":
        from app.ai.openai_compat import OpenAICompatChatProvider

        return OpenAICompatChatProvider()

    from app.ai.gemini import GeminiChatProvider

    return GeminiChatProvider()


def describe_providers() -> dict[str, str]:
    embed = get_embedding_provider()
    chat = get_chat_provider()
    return {
        "profile": settings.AI_PROFILE,
        "embedding_provider": embed.name,
        "embedding_model": embed.model,
        "embedding_dim": str(embed.dim),
        "chat_provider": chat.name,
        "chat_model": chat.model,
    }
