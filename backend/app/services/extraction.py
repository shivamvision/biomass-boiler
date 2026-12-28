"""Text extraction from uploaded files.

Every extractor returns ``(pages, metadata)`` where ``pages`` is a list of page
texts. Formats without real pagination return a single entry; the chunker then
records ``page_number = None`` for those.
"""

from __future__ import annotations

import csv
import io
import logging
from pathlib import Path

from app.core.config import settings

logger = logging.getLogger(__name__)

# A page with fewer visible characters than this has no real text layer: it is
# a scan (or a drawing), and OCR is tried on it.
_MIN_PAGE_CHARS = 20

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

    blank = [i for i, text in enumerate(pages) if _visible_chars(text) < _MIN_PAGE_CHARS]
    if blank and settings.OCR_ENABLED:
        try:
            recognised, skipped = _ocr_pdf_pages(path, blank)
        except UnrenderablePDF as exc:
            if not any(pages):
                raise ExtractionError(
                    "This scanned PDF cannot be opened for OCR - the file is damaged "
                    f"({exc}). Re-save it (for example Print to PDF) and upload it as a new version."
                ) from exc
            # Partly scanned: index the pages that do have text rather than nothing.
            logger.warning("OCR skipped for %s, file cannot be rendered: %s", path.name, exc)
            meta["ocr_error"] = str(exc)
        except OCRUnavailable as exc:
            if not any(pages):
                raise ExtractionError(str(exc)) from exc
            logger.warning("OCR skipped for %s: %s", path.name, exc)
            meta["ocr_error"] = str(exc)
        else:
            for index, text in recognised.items():
                if _visible_chars(text) > _visible_chars(pages[index]):
                    pages[index] = text
            meta["ocr_pages"] = len(recognised)
            if skipped:
                meta["ocr_pages_skipped"] = skipped

    if not any(pages):
        if not settings.OCR_ENABLED:
            raise ExtractionError(
                "No selectable text found - this looks like a scanned PDF. "
                "OCR is turned off on this server (OCR_ENABLED=false)."
            )
        raise ExtractionError(
            "No text found, even with OCR - the scan may be blank, too faint, "
            "or only drawings."
        )
    return pages, meta


class OCRUnavailable(Exception):
    """Tesseract (or a language pack) is missing, so pages cannot be read."""


class UnrenderablePDF(Exception):
    """PDFium cannot open the file, even after pypdf rewrote it."""


def open_pdf_for_rendering(path: Path):
    """Open a PDF with PDFium, repairing it through pypdf if PDFium rejects it.

    PDFium is stricter than pypdf: a file with a broken cross-reference table or
    trailing junk reads fine as text but fails here with "Data format error".
    pypdf can usually rebuild such a file into a clean copy PDFium accepts.
    """
    import pypdfium2 as pdfium

    try:
        return pdfium.PdfDocument(str(path))
    except pdfium.PdfiumError as first:
        try:
            from pypdf import PdfReader, PdfWriter

            reader = PdfReader(str(path), strict=False)
            if reader.is_encrypted:
                reader.decrypt("")
            writer = PdfWriter()
            for page in reader.pages:
                writer.add_page(page)
            buffer = io.BytesIO()
            writer.write(buffer)
            document = pdfium.PdfDocument(buffer.getvalue())
        except Exception as second:  # noqa: BLE001
            raise UnrenderablePDF(f"{first}; repair failed: {second}") from second
        logger.info("Opened %s through a pypdf repair (%s)", path.name, first)
        return document


def _visible_chars(text: str) -> int:
    return sum(1 for ch in text if not ch.isspace())


def _ocr_pdf_pages(path: Path, indexes: list[int]) -> tuple[dict[int, str], int]:
    """Render the given PDF pages and read them with Tesseract.

    Returns the recognised text per page index, and how many pages were left
    out because of OCR_MAX_PAGES.
    """
    try:
        import pytesseract
    except ImportError as exc:  # pragma: no cover
        raise ExtractionError(f"OCR is not available: {exc}") from exc
    if settings.TESSERACT_CMD:
        pytesseract.pytesseract.tesseract_cmd = settings.TESSERACT_CMD

    limit = max(0, settings.OCR_MAX_PAGES)
    todo, skipped = indexes[:limit], max(0, len(indexes) - limit)
    scale = max(72, settings.OCR_DPI) / 72
    recognised: dict[int, str] = {}

    pdf = open_pdf_for_rendering(path)
    try:
        for index in todo:
            page = pdf[index]
            try:
                image = page.render(scale=scale, grayscale=True).to_pil()
            finally:
                page.close()
            try:
                text = pytesseract.image_to_string(image, lang=settings.OCR_LANGUAGES)
            except pytesseract.TesseractNotFoundError as exc:
                raise OCRUnavailable(
                    "This looks like a scanned PDF, and OCR is not available: Tesseract "
                    "is not installed on the server (or set TESSERACT_CMD)."
                ) from exc
            except pytesseract.TesseractError as exc:
                raise OCRUnavailable(
                    f"OCR failed: {exc}. Check that the Tesseract language packs "
                    f"'{settings.OCR_LANGUAGES}' are installed."
                ) from exc
            recognised[index] = text.strip()
    finally:
        pdf.close()

    if skipped:
        logger.warning("OCR read %d pages of %s and skipped %d (OCR_MAX_PAGES)", len(todo), path.name, skipped)
    return recognised, skipped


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
