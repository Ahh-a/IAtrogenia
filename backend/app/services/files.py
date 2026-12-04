"""Upload de laudos: tipo conferido pelo conteúdo, tamanho limitado e nome gerado pelo servidor."""
from __future__ import annotations

import re
import secrets
from pathlib import Path

from app.errors import InvalidInput, PayloadTooLarge

MIME_BY_EXT = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "pdf": "application/pdf"}
STORED_NAME = re.compile(r"^[a-f0-9]{32}\.(jpg|png|webp|pdf)$")


def sniff(content: bytes) -> str:
    if content.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return "webp"
    if content.startswith(b"%PDF-"):
        return "pdf"
    raise InvalidInput("Envie uma foto (JPG, PNG, WEBP) ou um PDF.")


def save_upload(content: bytes, directory: Path, max_mb: int) -> tuple[str, str]:
    """Retorna (nome armazenado, mime)."""
    if not content:
        raise InvalidInput("Arquivo vazio.")
    if len(content) > max_mb * 1024 * 1024:
        raise PayloadTooLarge(f"Arquivo acima de {max_mb} MB.")
    ext = sniff(content)
    directory.mkdir(parents=True, exist_ok=True)
    name = f"{secrets.token_hex(16)}.{ext}"
    (directory / name).write_bytes(content)
    return name, MIME_BY_EXT[ext]


def display_name(filename: str | None) -> str:
    base = Path((filename or "exame").replace("\\", "/")).name
    return re.sub(r"[^\w.\- ]", "_", base)[:80] or "exame"
