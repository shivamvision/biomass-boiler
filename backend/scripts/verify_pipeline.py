"""Self-test the ingestion + vector search stack WITHOUT any AI provider key.

    python -m scripts.verify_pipeline

Swaps in a deterministic hashing embedder, then runs the real code path:
extract -> chunk -> embed -> insert into pgvector -> cosine search. Use it to
confirm the database, pgvector extension, HNSW index and storage layer are all
wired correctly before you spend a single provider token.

The vectors it writes are NOT semantically meaningful - re-index with a real
provider (POST /documents/{id}/reprocess) before trusting search quality.
"""

from __future__ import annotations

import hashlib
import math
import re
import sys

from sqlalchemy import func, select

from app.ai.base import EmbeddingProvider
from app.core.config import settings
from app.core.runtime import run_async
from app.db.session import AsyncSessionLocal, engine
from app.models.document import Document, DocumentChunk, DocumentStatus
from app.schemas.document import SearchRequest

_TOKEN = re.compile(r"[a-z0-9]+")


class HashingEmbedder(EmbeddingProvider):
    """Bag-of-words hashed into EMBEDDING_DIM buckets, L2-normalised.

    Deterministic and offline. Behaves enough like a real embedder for lexical
    overlap to produce sensible rankings, which is all this check needs.
    """

    name = "hashing-selftest"

    def __init__(self) -> None:
        self.model = "sha1-bow"
        self.dim = settings.EMBEDDING_DIM

    def _vector(self, text: str) -> list[float]:
        vector = [0.0] * self.dim
        for token in _TOKEN.findall(text.lower()):
            bucket = int(hashlib.sha1(token.encode()).hexdigest(), 16) % self.dim
            vector[bucket] += 1.0
        norm = math.sqrt(sum(v * v for v in vector)) or 1.0
        return [v / norm for v in vector]

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._vector(t) for t in texts]

    async def embed_query(self, text: str) -> list[float]:
        return self._vector(text)


def install_fake_embedder() -> None:
    from app.services import ingestion, search

    embedder = HashingEmbedder()
    ingestion.get_embedding_provider = lambda: embedder
    search.get_embedding_provider = lambda: embedder


QUERIES = [
    "what moisture content is allowed for the wood chip fuel",
    "when does the boiler trip on flue gas temperature",
    "who replaced the bag filters and how long did it take",
]


async def main() -> int:
    install_fake_embedder()
    from app.services.ingestion import process_document
    from app.services.search import search as run_search

    async with AsyncSessionLocal() as db:
        documents = list((await db.execute(select(Document))).scalars())

    if not documents:
        print("No documents in the database - upload something first.")
        return 1

    print(f"Re-indexing {len(documents)} document(s) with the offline embedder\n")
    for document in documents:
        await process_document(document.id)

    async with AsyncSessionLocal() as db:
        rows = (
            await db.execute(
                select(Document.original_filename, Document.status, Document.chunk_count,
                       Document.char_count, Document.error_message)
                .order_by(Document.original_filename)
            )
        ).all()
        for filename, status, chunks, chars, error in rows:
            flag = "OK " if status == DocumentStatus.READY else "ERR"
            detail = f"{chunks:>3} chunks, {chars:>6} chars" if not error else error[:60]
            print(f"  {flag} {filename:<24} {detail}")

        total_chunks = (
            await db.execute(select(func.count()).select_from(DocumentChunk))
        ).scalar_one()
        print(f"\n{total_chunks} chunk vector(s) stored in pgvector\n")

        if total_chunks == 0:
            print("Nothing was indexed - the vector path could not be verified.")
            return 1

        failures = 0
        for query in QUERIES:
            print(f'  query: "{query}"')
            response = await run_search(db, SearchRequest(query=query, limit=3))
            if not response.hits:
                print("    (no hits)")
                failures += 1
            for hit in response.hits:
                snippet = " ".join(hit.content.split())[:88]
                print(f"    {hit.score:.3f}  {hit.document_title:<18} {snippet}")
            print(f"    took {response.took_ms} ms\n")

    await engine.dispose()
    print("Vector search path verified." if not failures else "Some queries returned nothing.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(run_async(main()))
