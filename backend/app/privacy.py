"""
RNF03: mascaramento determinístico de dados identificáveis ANTES de qualquer envio de texto ao LLM.

Limite conhecido: vale para TEXTO. Imagens de laudo não são mascaradas (ver README).
"""
from __future__ import annotations

import re

_PATTERNS: list[tuple[str, re.Pattern]] = [
    ("[EMAIL]", re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")),
    ("[CPF]", re.compile(r"(?<!\d)\d{3}\.?\d{3}\.?\d{3}[-.\s]?\d{2}(?!\d)")),
    ("[CNS]", re.compile(r"(?<!\d)\d{3}\s?\d{4}\s?\d{4}\s?\d{4}(?!\d)")),
    ("[TELEFONE]", re.compile(r"(?<!\d)(?:\+?55[\s-]?)?(?:\(?\d{2}\)?[\s-]?)?9?\d{4}[\s-]?\d{4}(?!\d)")),
    ("[DATA]", re.compile(r"(?<!\d)\d{1,2}/\d{1,2}/\d{2,4}(?!\d)")),
]
_SELF_NAME = re.compile(
    r"(?i:\b(meu nome é|me chamo|aqui é (?:o |a )?|sou (?:o |a )?))\s*"
    r"((?:[A-ZÀ-Ý][\wÀ-ÿ]+)(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][\wÀ-ÿ]+)*)"
)
_NAME_STOPWORDS = {"da", "de", "do", "das", "dos", "dona", "seu", "sintético", "sintetico"}


def mask_pii(text: str, known_names: list[str] | None = None) -> str:
    """Substitui e-mail, CPF, CNS, telefone, datas e nomes por marcadores."""
    out = text or ""
    # CPF/CNS/telefone antes dos nomes, para não quebrar sequências numéricas
    for marker, pattern in _PATTERNS:
        out = pattern.sub(marker, out)
    out = _SELF_NAME.sub(lambda m: f"{m.group(1).rstrip()} [NOME]", out)
    parts: set[str] = set()
    for name in known_names or []:
        clean = re.sub(r"\(.*?\)", " ", name)
        parts.update(p for p in clean.split() if len(p) >= 3 and p.lower() not in _NAME_STOPWORDS)
    for part in sorted(parts, key=len, reverse=True):
        out = re.sub(rf"(?i)\b{re.escape(part)}\b", "[NOME]", out)
    return re.sub(r"\[NOME\](?:\s+(?:d[aeo]s?\s+)?\[NOME\])+", "[NOME]", out)
