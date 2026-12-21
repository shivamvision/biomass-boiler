"""Provider-agnostic AI interfaces.

Two *independent* abstractions, because they are served by different vendors:

  * EmbeddingProvider — turns text into vectors for pgvector search.
    Anthropic does NOT offer an embeddings API, so the live profile uses
    Voyage AI (Anthropic's recommended embedding partner).

  * ChatProvider — answers questions over retrieved context.
    Gemini for testing, Claude for live.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Literal, TypedDict


class ChatMessage(TypedDict):
    role: Literal["user", "assistant"]
    content: str


class AIProviderError(RuntimeError):
    """Raised when an upstream provider fails or is misconfigured."""


class AIProviderBusy(AIProviderError):
    """The provider refused for now (rate limit, exhausted quota, overloaded).

    Nothing is wrong with the document: it should be tried again after
    `retry_after` seconds rather than marked failed.
    """

    def __init__(self, message: str, retry_after: float) -> None:
        super().__init__(message)
        self.retry_after = retry_after


class EmbeddingProvider(ABC):
    name: str
    model: str
    dim: int

    @abstractmethod
    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Embed chunks for storage (task type: retrieval document)."""

    @abstractmethod
    async def embed_query(self, text: str) -> list[float]:
        """Embed a single search query (task type: retrieval query)."""


class ChatProvider(ABC):
    name: str
    model: str

    @abstractmethod
    async def complete(
        self,
        *,
        system: str,
        messages: list[ChatMessage],
        max_tokens: int = 4096,
    ) -> str:
        """Return the assistant's plain-text reply."""


def l2_normalize(vector: list[float]) -> list[float]:
    norm = sum(v * v for v in vector) ** 0.5
    if norm == 0:
        return vector
    return [v / norm for v in vector]
