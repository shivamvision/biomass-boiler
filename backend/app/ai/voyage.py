"""Voyage AI embeddings — used for the `production` (live) profile.

Anthropic does not ship an embeddings endpoint; Voyage is their recommended
embedding partner, so the live stack is Voyage (vectors) + Claude (answers).
"""

from __future__ import annotations

from app.ai.base import AIProviderError, EmbeddingProvider
from app.core.config import settings

_MAX_BATCH = 128


class VoyageEmbeddingProvider(EmbeddingProvider):
    name = "voyage"

    def __init__(self) -> None:
        self.model = settings.VOYAGE_EMBED_MODEL
        self.dim = settings.EMBEDDING_DIM
        self._client = None

    def _get_client(self):
        if self._client is None:
            try:
                import voyageai
            except ImportError as exc:  # pragma: no cover
                raise AIProviderError("voyageai is not installed") from exc
            if not settings.VOYAGE_API_KEY:
                raise AIProviderError("VOYAGE_API_KEY is not set")
            self._client = voyageai.AsyncClient(api_key=settings.VOYAGE_API_KEY)
        return self._client

    async def _embed(self, texts: list[str], input_type: str) -> list[list[float]]:
        client = self._get_client()
        vectors: list[list[float]] = []
        for start in range(0, len(texts), _MAX_BATCH):
            batch = texts[start : start + _MAX_BATCH]
            try:
                result = await client.embed(
                    batch,
                    model=self.model,
                    input_type=input_type,
                    output_dimension=self.dim,
                )
            except Exception as exc:  # noqa: BLE001
                raise AIProviderError(f"Voyage embedding failed: {exc}") from exc
            vectors.extend(result.embeddings)
        return vectors

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        return await self._embed(texts, "document")

    async def embed_query(self, text: str) -> list[float]:
        return (await self._embed([text], "query"))[0]
