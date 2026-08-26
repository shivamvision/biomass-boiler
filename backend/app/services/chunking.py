"""Recursive character chunking with overlap.

Splits on the most semantically meaningful boundary that fits: paragraphs first,
then lines, then sentences, then words, then raw characters. Overlap carries the
tail of each chunk into the next so a fact spanning a boundary stays retrievable.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.core.config import settings

_SEPARATORS = ["\n\n", "\n", ". ", "? ", "! ", "; ", ", ", " ", ""]


@dataclass(slots=True)
class Chunk:
    index: int
    content: str
    page_number: int | None
    token_estimate: int


def _estimate_tokens(text: str) -> int:
    """Rough heuristic: ~4 characters per token for English prose."""
    return max(1, len(text) // 4)


def _split(text: str, size: int, separators: list[str]) -> list[str]:
    if len(text) <= size:
        return [text] if text.strip() else []

    separator = separators[0]
    remaining = separators[1:]

    if separator == "":
        return [text[i : i + size] for i in range(0, len(text), size)]

    parts = text.split(separator)
    out: list[str] = []
    buffer = ""

    for part in parts:
        candidate = part if not buffer else buffer + separator + part
        if len(candidate) <= size:
            buffer = candidate
            continue
        if buffer:
            out.append(buffer)
        if len(part) > size:
            out.extend(_split(part, size, remaining))
            buffer = ""
        else:
            buffer = part

    if buffer.strip():
        out.append(buffer)
    return [c for c in out if c.strip()]


def _apply_overlap(pieces: list[str], overlap: int) -> list[str]:
    if overlap <= 0 or len(pieces) < 2:
        return pieces
    merged = [pieces[0]]
    for piece in pieces[1:]:
        tail = merged[-1][-overlap:]
        merged.append(f"{tail}\n{piece}" if tail.strip() else piece)
    return merged


def chunk_pages(
    pages: list[str],
    *,
    paginated: bool,
    size: int | None = None,
    overlap: int | None = None,
) -> list[Chunk]:
    """Chunk a document page-by-page, keeping page provenance for citations."""
    size = size or settings.CHUNK_SIZE
    overlap = overlap if overlap is not None else settings.CHUNK_OVERLAP
    if overlap >= size:
        overlap = size // 5

    chunks: list[Chunk] = []
    index = 0

    for page_offset, page_text in enumerate(pages):
        cleaned = "\n".join(line.rstrip() for line in page_text.splitlines()).strip()
        if not cleaned:
            continue
        pieces = _apply_overlap(_split(cleaned, size, _SEPARATORS), overlap)
        page_number = page_offset + 1 if paginated else None
        for piece in pieces:
            body = piece.strip()
            if not body:
                continue
            chunks.append(
                Chunk(
                    index=index,
                    content=body,
                    page_number=page_number,
                    token_estimate=_estimate_tokens(body),
                )
            )
            index += 1

    return chunks
