"""Dependências HTTP: serviços compartilhados e proteção das rotas."""
from __future__ import annotations

from fastapi import Header, HTTPException, Request

from app.auth import valid_token
from app.channels.whatsapp import WhatsAppChannel
from app.services.care import CareService


def care_service(request: Request) -> CareService:
    return request.app.state.care


def whatsapp_channel(request: Request) -> WhatsAppChannel | None:
    return request.app.state.whatsapp


def check_origin(request: Request) -> None:
    """Escrita vinda de navegador só das origens permitidas (CSRF: multipart não gera preflight)."""
    settings = request.app.state.settings
    origin = request.headers.get("origin")
    own = str(request.base_url).rstrip("/")   # a página /docs do próprio backend
    if request.method not in ("GET", "HEAD", "OPTIONS") and origin and origin not in [*settings.cors_list, own]:
        raise HTTPException(403, "Origem não autorizada.")


def protect(request: Request, authorization: str | None = Header(None)) -> None:
    """Com ACCESS_PASSWORD definida, toda rota /api exige o token obtido em /auth/login."""
    check_origin(request)
    if not request.app.state.settings.access_password.get_secret_value():
        return
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not valid_token(token, request.app.state.secret):
        raise HTTPException(401, "Sessão expirada ou ausente. Entre com a senha de acesso.")
