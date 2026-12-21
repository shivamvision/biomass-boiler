"""Self-hosted models behind any OpenAI-compatible server — the `local` profile.

Built for the ModelGateway in front of the GPU server (Qwen3-32B-Instruct for
answers, Qwen3-Embedding-0.6B for vectors), but anything that speaks the
OpenAI `/v1/chat/completions` and `/v1/embeddings` shape works: vLLM, Ollama,
LiteLLM, TGI, llama.cpp.

Settings (all `LOCAL_AI_*`): base URL ending in `/v1`, API key, the two model
ids as the server names them.
"""

from __future__ import annotations

import re

import httpx

from app.ai.base import (
    AIProviderError,
    ChatMessage,
    ChatProvider,
    EmbeddingProvider,
    l2_normalize,
)
from app.core.config import settings

_MAX_BATCH = 64
_TIMEOUT = httpx.Timeout(300.0, connect=30.0)

# Qwen3-Embedding is trained to take a one-line instruction on the *query* side
# only; documents are embedded bare. Other models simply ignore the prefix's
# intent, so it is harmless for them.
_QUERY_INSTRUCTION = (
    "Instruct: Given a technical support question about biomass boilers, "
    "retrieve the manual passages that answer it\nQuery: "
)

# Qwen3 "thinking" models may wrap their reasoning in <think> tags.
_THINK_BLOCK = re.compile(r"<think>.*?</think>\s*", re.DOTALL)


def _headers() -> dict[str, str]:
    headers = {"Content-Type": "application/json"}
    if settings.LOCAL_AI_API_KEY:
        headers["Authorization"] = f"Bearer {settings.LOCAL_AI_API_KEY}"
    return headers


def _base_url() -> str:
    if not settings.LOCAL_AI_BASE_URL:
        raise AIProviderError("LOCAL_AI_BASE_URL is not set")
    return settings.LOCAL_AI_BASE_URL.rstrip("/")


def _error_detail(response: httpx.Response) -> str:
    try:
        payload = response.json()
    except ValueError:
        return response.text[:300]
    error = payload.get("error") if isinstance(payload, dict) else None
    if isinstance(error, dict):
        return str(error.get("message") or error)
    return str(error or payload.get("detail") or payload)[:300]


async def _post(path: str, body: dict) -> dict:
    url = f"{_base_url()}{path}"
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            response = await client.post(url, json=body, headers=_headers())
    except httpx.HTTPError as exc:
        raise AIProviderError(f"Local AI server unreachable at {url}: {exc}") from exc
    if response.status_code >= 400:
        raise AIProviderError(
            f"Local AI server returned {response.status_code} for {path}: "
            f"{_error_detail(response)}"
        )
    return response.json()


class OpenAICompatEmbeddingProvider(EmbeddingProvider):
    name = "local"

    def __init__(self) -> None:
        self.model = settings.LOCAL_AI_EMBED_MODEL
        self.dim = settings.EMBEDDING_DIM

    def _fit(self, vector: list[float]) -> list[float]:
        """Bring a vector to EMBEDDING_DIM.

        Matryoshka-trained models (Qwen3-Embedding among them) keep their most
        important components first, so a longer vector may be truncated and
        renormalised. A shorter one cannot be fixed: the model is wrong.
        """
        if len(vector) < self.dim:
            raise AIProviderError(
                f"{self.model} returns {len(vector)}-dimensional vectors but the "
                f"database expects {self.dim}; pick a model with at least that many"
            )
        return l2_normalize(vector[: self.dim])

    async def _embed(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for start in range(0, len(texts), _MAX_BATCH):
            batch = texts[start : start + _MAX_BATCH]
            payload = await _post("/embeddings", {"model": self.model, "input": batch})
            data = payload.get("data")
            if not isinstance(data, list) or len(data) != len(batch):
                raise AIProviderError(
                    f"Local AI server returned {len(data) if isinstance(data, list) else 'no'} "
                    f"embeddings for {len(batch)} inputs"
                )
            # The spec allows out-of-order results; `index` says which input each is for.
            ordered = sorted(data, key=lambda item: item.get("index", 0))
            vectors.extend(self._fit(item["embedding"]) for item in ordered)
        return vectors

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        return await self._embed(texts)

    async def embed_query(self, text: str) -> list[float]:
        return (await self._embed([_QUERY_INSTRUCTION + text]))[0]


class OpenAICompatChatProvider(ChatProvider):
    name = "local"

    def __init__(self) -> None:
        self.model = settings.LOCAL_AI_CHAT_MODEL

    async def complete(
        self,
        *,
        system: str,
        messages: list[ChatMessage],
        max_tokens: int = 4096,
    ) -> str:
        payload = await _post(
            "/chat/completions",
            {
                "model": self.model,
                "messages": [{"role": "system", "content": system}, *messages],
                "max_tokens": max_tokens,
                "temperature": 0.2,
            },
        )
        try:
            message = payload["choices"][0]["message"]
        except (KeyError, IndexError, TypeError) as exc:
            raise AIProviderError("Local AI server returned no completion") from exc
        content = message.get("content") or ""
        if isinstance(content, list):  # some servers return content parts
            content = "".join(part.get("text", "") for part in content if isinstance(part, dict))
        return _THINK_BLOCK.sub("", content).strip()
