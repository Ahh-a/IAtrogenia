"""
AcolheZap · API.

Monólito modular, com dependências apontando para dentro:
  api/ e channels/   entrada e saída (REST, webhook e WhatsApp)
  services/          casos de uso da jornada
  engine.py          Camadas 1 e 2 (backend/ml)
  llm_service.py     Camada 3
  privacy.py         mascaramento antes de qualquer chamada externa
  storage.py         SQLite e auditoria
"""
from __future__ import annotations

import secrets
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse

from app import engine
from app.api import auth_routes, routes, webhooks
from app.auth import LoginLimiter
from app.channels.waha import WahaClient
from app.channels.whatsapp import WhatsAppChannel
from app.config import Settings
from app.errors import DomainError
from app.llm_service import LLMService
from app.services.care import CareService
from app.storage import Storage


def create_app(settings: Settings | None = None, llm: LLMService | None = None,
               waha_client: WahaClient | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        engine.versions()   # carrega o modelo na subida: falha cedo, não no meio da demo
        client = None
        if settings.waha_enabled:
            if not settings.waha_hmac_key.get_secret_value():
                raise RuntimeError("WAHA_ENABLED=true exige WAHA_HMAC_KEY.")
            client = waha_client or WahaClient(settings)
        storage = Storage(settings.database_path)
        care = CareService(storage, llm or LLMService(settings), settings)
        if storage.count_patients() == 0:
            care.reset()
        app.state.care = care
        app.state.whatsapp = WhatsAppChannel(care, client, settings) if client else None
        yield
        if client:
            client.close()
        storage.close()

    docs = {} if settings.enable_docs else {"docs_url": None, "redoc_url": None, "openapi_url": None}
    app = FastAPI(title="AcolheZap", version="0.1.0", lifespan=lifespan, **docs,
                  description="Protótipo de apoio à decisão com dados sintéticos. Não realiza diagnóstico.")
    app.state.settings = settings
    app.state.secret = settings.secret_key.get_secret_value().encode() or secrets.token_bytes(32)
    app.state.login_limiter = LoginLimiter()
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list,
                       allow_methods=["GET", "POST", "PATCH"], allow_headers=["Content-Type", "Authorization"])
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.hosts_list)

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        if request.url.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(DomainError)
    async def domain_error(_: Request, exc: DomainError):
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})

    @app.get("/health")
    def health(request: Request) -> dict:
        whatsapp = request.app.state.whatsapp
        return {"status": "ok", "versoes": engine.versions(),
                "llm": "online" if request.app.state.care.llm.online else "offline",
                "whatsapp": whatsapp.status() if whatsapp else "DESLIGADO",
                "acessoProtegido": bool(settings.access_password.get_secret_value())}

    app.include_router(auth_routes.router)
    app.include_router(routes.router)
    app.include_router(routes.files_router)
    app.include_router(webhooks.router)
    return app


app = create_app()
