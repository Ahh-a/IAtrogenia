"""
Conversa pelo WhatsApp: traduz eventos do WAHA para os mesmos casos de uso do canal web.

Privacidade: só números da lista WAHA_DEMO_CHATS (aparelhos da equipe) são atendidos, cada um
ligado a um paciente FICTÍCIO. O número não é gravado no banco nem na auditoria e não vai ao LLM.
"""
from __future__ import annotations

import logging
import threading
import time
from collections import OrderedDict

from app import engine
from app.channels.waha import WahaClient
from app.config import Settings, phone_key
from app.errors import DomainError
from app.services.care import CareService

log = logging.getLogger("acolhezap.whatsapp")

CONSENT_TEXT = (
    "Olá! Aqui é o *AcolheZap*, um *protótipo com dados fictícios* de apoio a uma UBS. Não substitui avaliação "
    "profissional e não faz diagnóstico.\n\n"
    "Para continuar, você autoriza:\n• uso de IA para organizar mensagens e exames;\n"
    "• compartilhamento com a equipe da UBS;\n• orientações e lembretes por aqui.\n\n"
    "Responda *SIM* para aceitar ou *NÃO* para recusar."
)
ACCEPTED_TEXT = "Obrigado! Pode me contar o que precisa ou enviar a foto de um exame."
# Atalhos para a equipe trocar de paciente fictício durante a demonstração
CASES = {"maria": "dona-maria", "joao": "seu-joao", "joão": "seu-joao", "carlos": "caso-urgencia"}
CASES_HELP = ("Comandos da demonstração:\n• */caso maria*, */caso joao* ou */caso carlos*: escolher o paciente "
              "fictício\n• */caso*: ver qual está ativo")
DECLINED_TEXT = ("Tudo bem, nada será registrado. Procure sua UBS presencialmente. "
                 "Se mudar de ideia, responda SIM.")
FAILURE_TEXT = "Não consegui processar sua mensagem. Tente novamente ou procure a UBS."
_YES = {"sim", "aceito", "s"}
_NO = {"não", "nao", "recuso", "n"}


class WhatsAppChannel:
    def __init__(self, care: CareService, client: WahaClient, settings: Settings):
        self.care, self.client, self.settings = care, client, settings
        self._seen: OrderedDict[str, None] = OrderedDict()
        self._lock = threading.Lock()
        self._lids: dict[str, str | None] = {}          # @lid -> @c.us (só em memória)
        self._last_chat: dict[str, str] = {}             # paciente -> chat que escreveu por último
        self._chosen: dict[str, str] = {}                # telefone -> paciente escolhido com /caso
        self._status: tuple[float, str] = (0.0, "")

    def _phone_chat(self, chat_id: str) -> str | None:
        """O WhatsApp identifica conversas diretas por @lid; a lista da demo usa telefone."""
        if chat_id.endswith("@c.us"):
            return chat_id
        if not chat_id.endswith("@lid"):
            return None
        if chat_id not in self._lids:
            try:
                self._lids[chat_id] = self.client.phone_for_lid(chat_id)
            except Exception as exc:
                log.warning("não consegui converter @lid em telefone: %s", type(exc).__name__)
                return None   # não guarda a falha: tenta de novo na próxima mensagem
            if len(self._lids) > 5000:
                self._lids.clear()
        return self._lids[chat_id]

    def member_key(self, chat_id: str) -> str | None:
        """Chave do integrante na lista autorizada, ou None se o número não está nela."""
        chats = self.settings.demo_chats
        if chat_id in chats:
            return chat_id
        phone = self._phone_chat(chat_id)
        key = phone_key(phone) if phone else None
        return key if key in chats else None

    def patient_for(self, chat_id: str) -> str | None:
        key = self.member_key(chat_id)
        return None if key is None else self._chosen.get(key, self.settings.demo_chats[key])

    def chats_for(self, patient_id: str) -> list[str]:
        if patient_id in self._last_chat:   # responde onde a pessoa falou (pode ser @lid)
            return [self._last_chat[patient_id]]
        return [c if "@" in c else f"{c}@c.us"
                for c, p in self.settings.demo_chats.items() if p == patient_id]

    def status(self) -> str:
        """Estado da sessão do WhatsApp, com cache de 30 s (o /health é consultado a cada 4 s)."""
        checked, value = self._status
        if time.monotonic() - checked > 30:
            try:
                value = self.client.session_status()
            except Exception:
                value = "INDISPONIVEL"
            self._status = (time.monotonic(), value)
        return value

    def is_duplicate(self, message_id: str) -> bool:
        """O WAHA reenvia eventos quando demoramos: cada mensagem é tratada uma vez."""
        with self._lock:
            if message_id in self._seen:
                return True
            self._seen[message_id] = None
            if len(self._seen) > 1000:
                self._seen.popitem(last=False)
            return False

    def send(self, chat_id: str, text: str) -> None:
        try:
            self.client.send_text(chat_id, text)
        except Exception as exc:   # o WhatsApp é um canal a mais: falha nele não derruba o fluxo
            log.warning("falha ao enviar pelo WAHA: %s", type(exc).__name__)

    def notify_patient(self, patient_id: str, text: str) -> None:
        for chat in self.chats_for(patient_id):
            self.send(chat, text)

    def _case_command(self, key: str, text: str) -> str:
        choice = text[len("/caso"):].strip().lower()
        if choice in CASES:
            self._chosen[key] = CASES[choice]
        elif choice:
            return f"Não conheço o caso “{choice}”.\n\n{CASES_HELP}"
        record = self.care.storage.get(self._chosen.get(key, self.settings.demo_chats[key]))
        return (f"Você está como *{record.nomeFicticio}*, paciente fictício.\n"
                "Mande uma mensagem para começar.\n\n" + CASES_HELP)

    def handle(self, payload: dict) -> None:
        chat_id = str(payload.get("from") or "")
        key = self.member_key(chat_id)
        if key is None:
            if self.settings.waha_log_unknown_chats:
                log.warning("chat fora da lista de demonstração: %s", chat_id)
            return
        text = str(payload.get("body") or "").strip()
        if text.lower().startswith(("/caso", "/ajuda")):
            self.send(chat_id, self._case_command(key, text) if text.lower().startswith("/caso") else CASES_HELP)
            return
        patient_id = self.patient_for(chat_id)
        self._last_chat[patient_id] = chat_id
        try:
            for reply in self._route(patient_id, payload):
                self.send(chat_id, reply)
        except DomainError as exc:
            self.send(chat_id, exc.message)
        except Exception:
            log.exception("erro ao processar mensagem do WhatsApp")
            self.send(chat_id, FAILURE_TEXT)

    def _route(self, patient_id: str, payload: dict) -> list[str]:
        text = str(payload.get("body") or "").strip()[:2000]
        word = text.lower().strip(" .!*")
        record = self.care.storage.get(patient_id)

        if record.consentimento != "accepted":
            if word in _YES:
                self.care.set_consent(patient_id, True)
                return [ACCEPTED_TEXT]
            # segurança antes do consentimento: orientar urgência, sem armazenar o relato
            if engine.check_alarm(text)["bloqueia"]:
                return [engine.urgency_guidance(), CONSENT_TEXT]
            if word in _NO:
                self.care.set_consent(patient_id, False)
                return [DECLINED_TEXT]
            return [f"_Demonstração: você está como {record.nomeFicticio}. Troque com /caso._\n\n{CONSENT_TEXT}"]

        if payload.get("hasMedia"):
            media = payload.get("media") or {}
            if not media.get("url"):
                return ["Não consegui baixar o arquivo. Envie novamente, por favor."]
            content = self.client.download(media["url"])
            _, replies = self.care.upload_exam(patient_id, media.get("filename") or "exame-whatsapp",
                                               content, channel="whatsapp_waha")
            if text:   # legenda da foto também é relato
                replies += self.care.receive_message(patient_id, text, "whatsapp_waha")[1]
            return replies

        if not text:
            return ["Por enquanto entendo apenas texto, foto ou PDF."]
        if record.plano.enviado and record.plano.checkInStatus == "waiting" and word in {"1", "2"}:
            return self.care.check_in(patient_id, "stable" if word == "1" else "worsened",
                                      channel="whatsapp_waha")[1]
        return self.care.receive_message(patient_id, text, "whatsapp_waha")[1]
