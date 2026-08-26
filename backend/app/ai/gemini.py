"""Gemini providers — used for the `gemini` (testing) profile."""

from __future__ import annotations

import asyncio

from app.ai.base import (
    AIProviderError,
    ChatMessage,
    ChatProvider,
    EmbeddingProvider,
    l2_normalize,
)
from app.core.config import settings

_MAX_BATCH = 100  # Gemini embed_content accepts up to 100 inputs per call


def _client():
    try:
        from google import genai
    except ImportError as exc:  # pragma: no cover
        raise AIProviderError("google-genai is not installed") from exc
    if not settings.GEMINI_API_KEY:
        raise AIProviderError("GEMINI_API_KEY is not set")
    return genai.Client(api_key=settings.GEMINI_API_KEY)


class GeminiEmbeddingProvider(EmbeddingProvider):
    name = "gemini"

    def __init__(self) -> None:
        self.model = settings.GEMINI_EMBED_MODEL
        self.dim = settings.EMBEDDING_DIM

    async def _embed(self, texts: list[str], task_type: str) -> list[list[float]]:
        from google.genai import types

        client = _client()
        config = types.EmbedContentConfig(
            task_type=task_type,
            output_dimensionality=self.dim,
        )
        vectors: list[list[float]] = []
        for start in range(0, len(texts), _MAX_BATCH):
            batch = texts[start : start + _MAX_BATCH]
            try:
                result = await client.aio.models.embed_content(
                    model=self.model, contents=batch, config=config
                )
            except Exception as exc:  # noqa: BLE001 - surface provider errors uniformly
                raise AIProviderError(f"Gemini embedding failed: {exc}") from exc
            for item in result.embeddings:
                # gemini-embedding-001 only returns pre-normalised vectors at its
                # native 3072 dims; every truncated dimension must be re-normalised.
                values = list(item.values)
                vectors.append(values if self.dim == 3072 else l2_normalize(values))
            if start + _MAX_BATCH < len(texts):
                await asyncio.sleep(0)  # yield to the event loop between batches
        return vectors

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        return await self._embed(texts, "RETRIEVAL_DOCUMENT")

    async def embed_query(self, text: str) -> list[float]:
        return (await self._embed([text], "RETRIEVAL_QUERY"))[0]


class GeminiChatProvider(ChatProvider):
    name = "gemini"

    def __init__(self) -> None:
        self.model = settings.GEMINI_CHAT_MODEL

    async def complete(
        self,
        *,
        system: str,
        messages: list[ChatMessage],
        max_tokens: int = 4096,
    ) -> str:
        from google.genai import types

        client = _client()
        contents = [
            types.Content(
                role="model" if m["role"] == "assistant" else "user",
                parts=[types.Part.from_text(text=m["content"])],
            )
            for m in messages
        ]
        try:
            response = await client.aio.models.generate_content(
                model=self.model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system,
                    max_output_tokens=max_tokens,
                ),
            )
        except Exception as exc:  # noqa: BLE001
            raise AIProviderError(f"Gemini generation failed: {exc}") from exc
        return (response.text or "").strip()
