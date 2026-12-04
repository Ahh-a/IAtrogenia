"""
Acesso por senha compartilhada (banca e equipe). Não é controle de acesso por usuário.

O login devolve um token assinado (HMAC-SHA256) com validade; o front o envia em
"Authorization: Bearer". Token em cabeçalho, e não em cookie, porque front (Vercel) e API
ficam em domínios diferentes e navegadores bloqueiam cookies de terceiros.
"""
from __future__ import annotations

import hashlib
import hmac
import threading
import time
from collections import defaultdict, deque


def issue_token(secret: bytes, hours: float, now: float | None = None) -> tuple[str, int]:
    expires = int((now or time.time()) + hours * 3600)
    signature = hmac.new(secret, f"v1.{expires}".encode(), hashlib.sha256).hexdigest()
    return f"v1.{expires}.{signature}", expires


def valid_token(token: str | None, secret: bytes, now: float | None = None) -> bool:
    try:
        version, expires, signature = (token or "").split(".")
        expected = hmac.new(secret, f"{version}.{expires}".encode(), hashlib.sha256).hexdigest()
        return (version == "v1" and hmac.compare_digest(expected, signature)
                and int(expires) > (now or time.time()))
    except ValueError:
        return False


def password_matches(given: str, expected: str) -> bool:
    return hmac.compare_digest(given.encode(), expected.encode())


class LoginLimiter:
    """Até `attempts` tentativas erradas por IP a cada `window` segundos."""

    def __init__(self, attempts: int = 5, window: float = 300):
        self.attempts, self.window = attempts, window
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _recent(self, ip: str, now: float) -> deque[float]:
        failures = self._failures[ip]
        while failures and now - failures[0] > self.window:
            failures.popleft()
        return failures

    def blocked(self, ip: str, now: float | None = None) -> bool:
        with self._lock:
            return len(self._recent(ip, now or time.time())) >= self.attempts

    def fail(self, ip: str, now: float | None = None) -> None:
        with self._lock:
            now = now or time.time()
            self._recent(ip, now).append(now)
            if len(self._failures) > 10_000:     # evita crescer sem limite
                self._failures.clear()
