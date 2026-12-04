"""Configuração por variáveis de ambiente (arquivo backend/.env, nunca versionado)."""
from __future__ import annotations

from datetime import date
import re
from functools import cached_property
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]


def phone_key(raw: str) -> str:
    """
    Chave única para um telefone, aceitando "62999990000", "+55 (62) 99999-0000" ou o id do WhatsApp.
    Celulares brasileiros aparecem no WhatsApp com e sem o 9 extra (5562999990000 / 556299990000):
    a chave usa sempre a forma sem o 9.
    """
    digits = re.sub(r"\D", "", raw.split("@")[0])
    if len(digits) in (10, 11):                       # sem o 55
        digits = "55" + digits
    if len(digits) == 13 and digits.startswith("55") and digits[4] == "9":
        digits = digits[:4] + digits[5:]
    return digits


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    # LLM (Camada 3)
    gemini_api_key: SecretStr = SecretStr("")
    gemini_model: str = "gemini-3.8-flash"
    llm_timeout_seconds: float = 25.0
    use_offline_cache: bool = False          # true = nunca chama a API externa
    allow_external_image_analysis: bool = True   # imagem não pode ser mascarada: só laudos fictícios

    # Persistência
    database_path: Path = BACKEND_DIR / "data" / "conecta.db"
    upload_dir: Path = BACKEND_DIR / "data" / "uploads"
    llm_cache_dir: Path = BACKEND_DIR / "data" / "llm_cache"
    demo_today: date | None = None           # fixa o "hoje" das regras (casos validados em 2026-12-04)
    max_upload_mb: int = 8

    # HTTP
    public_base_url: str = "http://127.0.0.1:8000"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    allowed_hosts: str = "localhost,127.0.0.1,host.docker.internal,testserver"
    access_password: SecretStr = SecretStr("")  # senha da banca/equipe; vazia = sem login (só local)
    secret_key: SecretStr = SecretStr("")       # assina os tokens; vazia = aleatória a cada reinício
    session_hours: float = 12
    enable_docs: bool = True                    # /docs; desligado em produção

    # WhatsApp via WAHA
    waha_enabled: bool = False
    waha_url: str = "http://localhost:3001"
    waha_api_key: SecretStr = SecretStr("")
    waha_hmac_key: SecretStr = SecretStr("")
    waha_session: str = "default"
    waha_demo_chats: str = ""                # "5562999990000=dona-maria,123456@lid=seu-joao"
    waha_log_unknown_chats: bool = False

    @cached_property
    def cors_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @cached_property
    def hosts_list(self) -> list[str]:
        return [h.strip() for h in self.allowed_hosts.split(",") if h.strip()]

    @cached_property
    def demo_chats(self) -> dict[str, str]:
        """
        Telefones autorizados -> paciente fictício inicial. Formato do .env:
          WAHA_DEMO_CHATS=62999990000=dona-maria,62999990001=seu-joao
        Telefone em qualquer formato; id @lid completo também é aceito.
        """
        out: dict[str, str] = {}
        for item in self.waha_demo_chats.split(","):
            chat, _, patient_id = item.partition("=")
            chat, patient_id = chat.strip(), patient_id.strip() or "dona-maria"
            if chat:
                out[chat if chat.endswith("@lid") else phone_key(chat)] = patient_id
        return out

    def today(self) -> date:
        return self.demo_today or date.today()
