"""Webhook do WAHA: valida a assinatura, descarta o que não interessa e responde rápido."""
from __future__ import annotations

import json

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

from app.channels.waha import valid_signature

router = APIRouter(prefix="/webhooks", tags=["webhooks"])
MAX_BODY = 1_000_000


@router.post("/waha")
async def waha(request: Request, background: BackgroundTasks) -> dict:
    channel = request.app.state.whatsapp
    settings = request.app.state.settings
    if channel is None:
        raise HTTPException(404, "Integração com WhatsApp desligada.")
    raw = bytearray()
    async for chunk in request.stream():
        raw += chunk
        if len(raw) > MAX_BODY:
            raise HTTPException(413, "Corpo grande demais.")
    if not valid_signature(bytes(raw), request.headers.get("x-webhook-hmac"),
                           settings.waha_hmac_key.get_secret_value()):
        raise HTTPException(401, "Assinatura inválida.")
    try:
        event = json.loads(bytes(raw))
        payload = event["payload"]
        chat = str(payload.get("from") or "")
        message_id = str(payload["id"])
    except (ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(422, "Evento inválido.") from None

    ignored = (event.get("event") != "message" or event.get("session") != settings.waha_session
               or payload.get("fromMe") or chat.endswith(("@g.us", "@newsletter", "@broadcast"))
               or channel.is_duplicate(message_id))
    if not ignored:
        background.add_task(channel.handle, payload)
    return {"status": "ignored" if ignored else "accepted"}
