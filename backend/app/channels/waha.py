"""Cliente mínimo da API do WAHA (gateway WhatsApp self-hosted, NÃO oficial)."""
from __future__ import annotations

import hashlib
import hmac
from urllib.parse import quote, urlsplit

import httpx

from app.config import Settings


def valid_signature(raw_body: bytes, signature: str | None, secret: str) -> bool:
    """X-Webhook-Hmac = HMAC-SHA512 (hex) do corpo bruto."""
    if not signature or not secret:
        return False
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha512).hexdigest()
    return hmac.compare_digest(expected.encode(), signature.strip().lower().encode("utf-8", "ignore"))


class WahaClient:
    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None):
        self._session = settings.waha_session
        self._max_bytes = settings.max_upload_mb * 1024 * 1024
        self._http = httpx.Client(
            base_url=settings.waha_url.rstrip("/"), timeout=20, transport=transport,
            headers={"X-Api-Key": settings.waha_api_key.get_secret_value()}, follow_redirects=False)

    def send_text(self, chat_id: str, text: str) -> None:
        response = self._http.post("/api/sendText",
                                   json={"session": self._session, "chatId": chat_id, "text": text})
        response.raise_for_status()

    def phone_for_lid(self, lid: str) -> str | None:
        """'123@lid' -> '5562999990000@c.us' (None se o WhatsApp não revelar o número)."""
        response = self._http.get(f"/api/{quote(self._session, safe='')}/lids/{quote(lid, safe='')}",
                                  timeout=5)
        response.raise_for_status()
        return (response.json() or {}).get("pn")

    def session_status(self) -> str:
        """WORKING, SCAN_QR_CODE, STARTING, STOPPED, FAILED..."""
        response = self._http.get(f"/api/sessions/{quote(self._session, safe='')}", timeout=3)
        response.raise_for_status()
        return str((response.json() or {}).get("status") or "DESCONHECIDO")

    def download(self, media_url: str) -> bytes:
        # Só o caminho é aproveitado: o host vem da configuração (evita SSRF e vazar a API key).
        path = urlsplit(media_url).path
        if not path.startswith("/api/files/") or ".." in path:
            raise ValueError("URL de mídia inesperada")
        with self._http.stream("GET", path) as response:
            response.raise_for_status()
            data = bytearray()
            for chunk in response.iter_bytes():
                data += chunk
                if len(data) > self._max_bytes:
                    raise ValueError("mídia acima do limite")
        return bytes(data)

    def close(self) -> None:
        self._http.close()
