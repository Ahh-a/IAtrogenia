import hashlib
import hmac
import json

import httpx
from fastapi.testclient import TestClient

from app.channels.waha import WahaClient
from app.llm_service import LLMService
from app.main import create_app
from app.privacy import mask_pii
from conftest import LAB_IMAGE, make_settings

SECRET = "segredo-de-teste"


def test_mascaramento_de_pii():
    text = ("Meu nome é Joana Prado, CPF 123.456.789-09, telefone (62) 99999-8888, "
            "email j@x.com, CNS 898 0012 3456 7890. A Maria Silva pediu.")
    out = mask_pii(text, ["Maria Aparecida da Silva (Sintético)"])
    for secret in ("Joana", "Prado", "123.456", "99999", "j@x.com", "7890", "Maria", "Silva"):
        assert secret not in out, (secret, out)
    # valores clínicos não são destruídos
    assert mask_pii("pressão 158 por 96, glicemia 188") == "pressão 158 por 96, glicemia 188"


class Spy:
    """Provedor falso: registra o que sairia para a API externa."""

    def __init__(self, answer):
        self.sent, self.answer = [], answer

    def generate(self, system, text, schema, file):
        self.sent.append(text)
        return json.dumps(self.answer)


def test_llm_recebe_texto_mascarado_e_pode_acrescentar_alarme(tmp_path):
    settings = make_settings(tmp_path)
    spy = Spy({"queixa": "mal-estar", "sinais_alarme": ["deficit_neurologico"]})
    with TestClient(create_app(settings, llm=LLMService(settings, provider=spy))) as c:
        r = c.post("/api/patients/dona-maria/messages",
                   json={"text": "Sou a Maria, CPF 11122233344, tô esquisita"}).json()
        assert "Maria" not in spy.sent[0] and "11122233344" not in spy.sent[0]
        assert r["avaliacao"]["faixaFinal"] == "URGENCIA"


def test_pergunta_insegura_do_llm_e_descartada(tmp_path):
    settings = make_settings(tmp_path)
    spy = Spy({"queixa": "dor", "pergunta_complementar": "Pode parar o remédio hoje?"})
    with TestClient(create_app(settings, llm=LLMService(settings, provider=spy))) as c:
        r = c.post("/api/patients/dona-maria/messages", json={"text": "dor no joelho"}).json()
        assert "parar" not in r["mensagens"][-1]["text"]


def test_resposta_do_llm_fora_do_schema_nao_derruba_o_fluxo(tmp_path):
    settings = make_settings(tmp_path)
    spy = Spy({"sinais_alarme": ["inventado"]})
    with TestClient(create_app(settings, llm=LLMService(settings, provider=spy))) as c:
        assert c.post("/api/patients/dona-maria/messages", json={"text": "oi"}).status_code == 200


def test_upload_invalido_e_traversal(client):
    r = client.post("/api/patients/dona-maria/exams",
                    files={"file": ("x.jpg", b"<script>alert(1)</script>", "image/jpeg")})
    assert r.status_code == 422
    assert client.get("/api/files/..%2f..%2f.env").status_code == 404


def test_senha_de_acesso_origem_e_host(tmp_path):
    with TestClient(create_app(make_settings(tmp_path, access_password="banca-2026"))) as c:
        assert c.get("/health").json()["acessoProtegido"] is True
        assert c.get("/api/patients").status_code == 401
        assert c.get("/api/files/" + "a" * 32 + ".jpg").status_code == 404   # rota de arquivo não exige login
        assert c.post("/auth/login", json={"password": "errada"}).status_code == 401
        token = c.post("/auth/login", json={"password": "banca-2026"}).json()["token"]
        ok = {"Authorization": f"Bearer {token}"}
        assert c.get("/api/patients", headers=ok).status_code == 200
        forged = {"Authorization": f"Bearer {token[:-1]}0"}
        assert c.get("/api/patients", headers=forged).status_code == 401
        evil = {**ok, "Origin": "http://mal.example"}
        assert c.post("/api/demo/reset", headers=evil).status_code == 403
        assert c.get("/health", headers={"Host": "mal.example"}).status_code == 400


def test_login_limita_tentativas(tmp_path):
    with TestClient(create_app(make_settings(tmp_path, access_password="certa"))) as c:
        codes = [c.post("/auth/login", json={"password": "x"}).status_code for _ in range(6)]
        assert codes[:5] == [401] * 5 and codes[5] == 429
        assert c.post("/auth/login", json={"password": "certa"}).status_code == 429


def test_token_expira():
    from app.auth import issue_token, valid_token
    token, expires = issue_token(b"k", hours=1, now=1000)
    assert valid_token(token, b"k", now=1000 + 3599)
    assert not valid_token(token, b"k", now=1000 + 3601)
    assert not valid_token(token, b"outra", now=1000)
    assert not valid_token("lixo", b"k")


def waha_app(tmp_path):
    sent = []

    def handler(request: httpx.Request):
        assert request.headers["X-Api-Key"] == "waha-key" and request.url.host == "localhost"
        if request.url.path.startswith("/api/files/"):
            return httpx.Response(200, content=LAB_IMAGE.read_bytes())
        if request.url.path == "/api/default/lids/777%40lid" or request.url.raw_path == b"/api/default/lids/777%40lid":
            return httpx.Response(200, json={"lid": "777@lid", "pn": "5562999990000@c.us"})
        if "/lids/" in request.url.path:
            return httpx.Response(200, json={"lid": "x", "pn": None})
        if request.url.path == "/api/sessions/default":
            return httpx.Response(200, json={"name": "default", "status": "WORKING"})
        sent.append(json.loads(request.content))
        return httpx.Response(201, json={})

    settings = make_settings(tmp_path, waha_enabled=True, waha_api_key="waha-key",
                             waha_hmac_key=SECRET, waha_demo_chats="5562999990000=caso-urgencia")
    client = WahaClient(settings, transport=httpx.MockTransport(handler))
    return create_app(settings, waha_client=client), sent


def post_event(c, msg_id, body="", signature=None, sender="5562999990000@c.us", **payload):
    event = {"event": "message", "session": "default",
             "payload": {"id": msg_id, "from": sender, "fromMe": False, "body": body, **payload}}
    raw = json.dumps(event).encode()
    signature = signature or hmac.new(SECRET.encode(), raw, hashlib.sha512).hexdigest()
    return c.post("/webhooks/waha", content=raw, headers={"X-Webhook-Hmac": signature})


def test_whatsapp_assinatura_consentimento_exame_e_privacidade(tmp_path):
    app, sent = waha_app(tmp_path)
    with TestClient(app) as c:
        assert post_event(c, "1", "oi", signature="00").status_code == 401
        post_event(c, "2", "oi", sender="5511000000000@c.us")          # fora da lista
        assert sent == []
        post_event(c, "3", "oi")
        assert "SIM" in sent[-1]["text"]
        post_event(c, "4", "Sim")
        assert c.get("/api/patients/caso-urgencia").json()["consentimento"] == "accepted"
        media = {"url": "http://atacante.example/api/files/a.jpg", "mimetype": "image/jpeg"}
        post_event(c, "5", hasMedia=True, media=media)                  # o host é ignorado
        assert c.get("/api/patients/caso-urgencia").json()["examePendente"]["creatininaExtraida"] == 1.9
        before = len(sent)
        assert post_event(c, "5", hasMedia=True, media=media).json()["status"] == "ignored"
        assert len(sent) == before
        post_event(c, "6", "dor forte no peito")
        assert "192" in sent[-1]["text"]
        assert "99999" not in c.get("/api/audit").text + c.get("/api/patients").text


def test_alarme_antes_do_consentimento_orienta_sem_gravar(tmp_path):
    app, sent = waha_app(tmp_path)
    with TestClient(app) as c:
        post_event(c, "1", "estou com dor forte no peito")
        assert "192" in sent[0]["text"]
        case = c.get("/api/patients/caso-urgencia").json()
        assert not any(m["sender"] == "patient" for m in case["mensagens"])


def test_whatsapp_lid_e_status(tmp_path):
    app, sent = waha_app(tmp_path)
    with TestClient(app) as c:
        assert c.get("/health").json()["whatsapp"] == "WORKING"
        post_event(c, "1", "oi", sender="888@lid")          # @lid sem telefone: ignorado
        assert sent == []
        post_event(c, "2", "oi", sender="777@lid")          # @lid do número cadastrado
        assert sent[-1]["chatId"] == "777@lid" and "SIM" in sent[-1]["text"]


def test_numero_em_qualquer_formato():
    from app.config import phone_key
    keys = {phone_key(x) for x in ("62999990000", "+55 (62) 99999-0000", "5562999990000@c.us", "556299990000@c.us")}
    assert keys == {"556299990000"}


def test_whatsapp_numero_sem_o_9_e_troca_de_caso(tmp_path):
    app, sent = waha_app(tmp_path)
    app.state.settings.waha_demo_chats = "62999990000=dona-maria"
    app.state.settings.__dict__.pop("demo_chats", None)
    with TestClient(app) as c:
        c.post("/api/demo/reset?blank=true")
        post_event(c, "1", "oi", sender="556299990000@c.us")          # WhatsApp sem o 9
        assert "Maria" in sent[-1]["text"] and "SIM" in sent[-1]["text"]
        post_event(c, "2", "/caso carlos", sender="556299990000@c.us")
        assert "Carlos" in sent[-1]["text"]
        post_event(c, "3", "sim", sender="556299990000@c.us")
        assert c.get("/api/patients/caso-urgencia").json()["consentimento"] == "accepted"
        post_event(c, "4", "/caso xyz", sender="556299990000@c.us")
        assert "Não conheço" in sent[-1]["text"]
