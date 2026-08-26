"""Anthropic Claude chat provider — used for the `production` (live) profile."""

from __future__ import annotations

from app.ai.base import AIProviderError, ChatMessage, ChatProvider
from app.core.config import settings

# Server-side fallback: if a safety classifier declines the request, Anthropic
# routes it to an appropriate fallback model instead of returning an unusable
# refusal. Recommended default for Opus 5.
_FALLBACK_BETA = "server-side-fallback-2026-07-01"


class ClaudeChatProvider(ChatProvider):
    name = "anthropic"

    def __init__(self) -> None:
        self.model = settings.ANTHROPIC_CHAT_MODEL
        self._client = None

    def _get_client(self):
        if self._client is None:
            try:
                from anthropic import AsyncAnthropic
            except ImportError as exc:  # pragma: no cover
                raise AIProviderError("anthropic SDK is not installed") from exc
            if not settings.ANTHROPIC_API_KEY:
                raise AIProviderError("ANTHROPIC_API_KEY is not set")
            self._client = AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY)
        return self._client

    async def complete(
        self,
        *,
        system: str,
        messages: list[ChatMessage],
        max_tokens: int = 4096,
    ) -> str:
        client = self._get_client()
        try:
            response = await client.beta.messages.create(
                model=self.model,
                max_tokens=max_tokens,
                system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
                messages=[{"role": m["role"], "content": m["content"]} for m in messages],
                thinking={"type": "adaptive"},
                betas=[_FALLBACK_BETA],
                fallbacks="default",
            )
        except Exception as exc:  # noqa: BLE001
            raise AIProviderError(f"Claude generation failed: {exc}") from exc

        if response.stop_reason == "refusal":
            category = getattr(response.stop_details, "category", None)
            raise AIProviderError(
                f"Claude declined this request (category: {category or 'unspecified'})."
            )

        return "".join(
            block.text for block in response.content if getattr(block, "type", None) == "text"
        ).strip()
