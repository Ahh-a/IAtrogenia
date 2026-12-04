"""Login com a senha compartilhada da demonstração."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.api.deps import check_origin
from app.auth import issue_token, password_matches

router = APIRouter(prefix="/auth", tags=["auth"], dependencies=[Depends(check_origin)])


class LoginIn(BaseModel):
    password: str = Field(..., min_length=1, max_length=200)


@router.post("/login")
def login(body: LoginIn, request: Request) -> dict:
    settings = request.app.state.settings
    expected = settings.access_password.get_secret_value()
    if not expected:
        raise HTTPException(404, "Acesso por senha desligado.")
    ip = request.client.host if request.client else "?"
    limiter = request.app.state.login_limiter
    if limiter.blocked(ip):
        raise HTTPException(429, "Muitas tentativas. Aguarde alguns minutos.")
    if not password_matches(body.password, expected):
        limiter.fail(ip)
        raise HTTPException(401, "Senha incorreta.")
    token, expires = issue_token(request.app.state.secret, settings.session_hours)
    return {"token": token, "expiraEm": expires}
