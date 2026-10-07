"""Text extraction from uploaded files.

Every extractor returns ``(pages, metadata)`` where ``pages`` is a list of page
texts. Formats without real pagination return a single entry; the chunker then
records ``page_number = None`` for those.
"""

from __future__ import annotations

import csv
import io
from pathlib import Path

SUPPORTED_EXTENSIONS: dict[str, str] = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "txt": "text/plain",
    "md": "text/markdown",
    "csv": "text/csv",
    "json": "application/json",
    "html": "text/html",
    "htm": "text/html",
}

# Photos and scanned wiring diagrams: stored and viewable in the library, but
# they carry no text layer, so they skip extraction and embedding entirely.
IMAGE_EXTENSIONS: dict[str, str] = {
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
}

UPLOADABLE_EXTENSIONS: dict[str, str] = {**SUPPORTED_EXTENSIONS, **IMAGE_EXTENSIONS}

PAGINATED_EXTENSIONS = {"pdf"}


class ExtractionError(RuntimeError):
    pass


def _read_text(path: Path) -> str:
    raw = path.read_bytes()
    try:
        import chardet

        encoding = chardet.detect(raw[:200_000]).get("encoding") or "utf-8"
    except ImportError:  # pragma: no cover
        encoding = "utf-8"
    return raw.decode(encoding, errors="replace")


def _extract_pdf(path: Path) -> tuple[list[str], dict]:
    from pypdf import PdfReader

    reader = PdfReader(str(path))
    if reader.is_encrypted:
        try:
            reader.decrypt("")
        except Exception as exc:  # noqa: BLE001
            raise ExtractionError("PDF is password protected") from exc

    pages = [(page.extract_text() or "").strip() for page in reader.pages]
    info = reader.metadata or {}
    meta = {
        "page_count": len(pages),
        "pdf_title": str(info.get("/Title", "") or ""),
        "pdf_author": str(info.get("/Author", "") or ""),
    }
    if not any(pages):
        raise ExtractionError(
            "No selectable text found - this looks like a scanned PDF. "
            "It needs OCR before it can be indexed."
        )
    return pages, meta


def _extract_docx(path: Path) -> tuple[list[str], dict]:
    import docx

    document = docx.Document(str(path))
    parts = [p.text for p in document.paragraphs if p.text.strip()]
    for table in document.tables:
        for row in table.rows:
            cells = [c.text.strip() for c in row.cells]
            if any(cells):
                parts.append(" | ".join(cells))
    return ["\n".join(parts)], {"paragraph_count": len(document.paragraphs)}


def _extract_xlsx(path: Path) -> tuple[list[str], dict]:
    from openpyxl import load_workbook

    workbook = load_workbook(str(path), read_only=True, data_only=True)
    sheets: list[str] = []
    for sheet in workbook.worksheets:
        lines = [f"Sheet: {sheet.title}"]
        for row in sheet.iter_rows(values_only=True):
            values = ["" if v is None else str(v) for v in row]
            if any(v.strip() for v in values):
                lines.append(" | ".join(values))
        sheets.append("\n".join(lines))
    workbook.close()
    return sheets, {"sheet_count": len(sheets)}


def _extract_csv(path: Path) -> tuple[list[str], dict]:
    text = _read_text(path)
    rows = [" | ".join(r) for r in csv.reader(io.StringIO(text))]
    return ["\n".join(rows)], {"row_count": len(rows)}


def _extract_html(path: Path) -> tuple[list[str], dict]:
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(_read_text(path), "html.parser")
    for tag in soup(["script", "style", "noscript"]):
        tag.decompose()
    title = soup.title.string.strip() if soup.title and soup.title.string else ""
    return [soup.get_text("\n", strip=True)], {"html_title": title}


def _extract_plain(path: Path) -> tuple[list[str], dict]:
    return [_read_text(path)], {}


_EXTRACTORS = {
    "pdf": _extract_pdf,
    "docx": _extract_docx,
    "xlsx": _extract_xlsx,
    "csv": _extract_csv,
    "html": _extract_html,
    "htm": _extract_html,
    "txt": _extract_plain,
    "md": _extract_plain,
    "json": _extract_plain,
}


def extract(path: Path, extension: str) -> tuple[list[str], dict]:
    extractor = _EXTRACTORS.get(extension.lower())
    if extractor is None:
        raise ExtractionError(f"Unsupported file type: .{extension}")
    try:
        pages, meta = extractor(path)
    except ExtractionError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise ExtractionError(f"Could not read .{extension} file: {exc}") from exc

    if not any(p.strip() for p in pages):
        raise ExtractionError("File contains no extractable text")
    return pages, meta
