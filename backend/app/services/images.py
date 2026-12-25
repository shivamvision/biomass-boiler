"""Image derivatives: document cover thumbnails and boiler model photos.

Everything is re-encoded to WebP at a bounded size, so the mobile app never
downloads a 20 MB camera original to draw a 90 px card.
"""

from __future__ import annotations

import io
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

THUMBNAIL_WIDTH = 360
PHOTO_MAX_SIDE = 1400
PHOTO_MAX_UPLOAD_BYTES = 15 * 1024 * 1024

# Decompression-bomb guard: refuse images that would expand past ~120 MP.
Image.MAX_IMAGE_PIXELS = 120_000_000


class ImageError(ValueError):
    pass


def _encode_webp(image: Image.Image, quality: int) -> bytes:
    if image.mode not in ("RGB", "RGBA"):
        image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
    buffer = io.BytesIO()
    image.save(buffer, "WEBP", quality=quality, method=4)
    return buffer.getvalue()


def _open(source: bytes | Path) -> Image.Image:
    try:
        image = Image.open(io.BytesIO(source) if isinstance(source, bytes) else source)
        image.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ImageError("The file is not a readable image") from exc
    return ImageOps.exif_transpose(image)


def boiler_photo(data: bytes) -> bytes:
    """A product photo, oriented and capped at PHOTO_MAX_SIDE, keeping transparency."""
    image = _open(data)
    image.thumbnail((PHOTO_MAX_SIDE, PHOTO_MAX_SIDE), Image.Resampling.LANCZOS)
    return _encode_webp(image, quality=85)


def _pdf_first_page(path: Path) -> Image.Image:
    from app.services.extraction import UnrenderablePDF, open_pdf_for_rendering

    try:
        pdf = open_pdf_for_rendering(path)
    except UnrenderablePDF as exc:
        raise ImageError(f"PDF cannot be rendered: {exc}") from exc
    try:
        if len(pdf) == 0:
            raise ImageError("PDF has no pages")
        page = pdf[0]
        width_pt = page.get_width() or 612
        # Render straight at thumbnail width (x2 for sharp phone screens).
        scale = min(4.0, (THUMBNAIL_WIDTH * 2) / width_pt)
        return page.render(scale=scale).to_pil()
    finally:
        pdf.close()


def document_thumbnail(path: Path, extension: str) -> bytes | None:
    """Cover image for a PDF (page 1) or an image upload; None for other types."""
    extension = extension.lower()
    if extension == "pdf":
        try:
            image = _pdf_first_page(path)
        except ImageError:
            raise
        except Exception as exc:  # noqa: BLE001 - pdfium raises its own error types
            raise ImageError(f"Could not render the PDF cover: {exc}") from exc
    elif extension in {"png", "jpg", "jpeg", "webp"}:
        image = _open(path)
    else:
        return None

    image = image.convert("RGB") if extension == "pdf" else image
    ratio = THUMBNAIL_WIDTH * 2 / image.width
    if ratio < 1:
        image = image.resize(
            (THUMBNAIL_WIDTH * 2, max(1, round(image.height * ratio))), Image.Resampling.LANCZOS
        )
    return _encode_webp(image, quality=78)
