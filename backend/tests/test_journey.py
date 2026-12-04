"""Critérios de aceite da seção 8 dos requisitos, via API."""
import sqlite3

import pytest

from conftest import LAB_IMAGE


def url(pid, path=""):
    return f"/api/patients/{pid}{path}"


def upload(client, pid):
    return client.post(url(pid, "/exams"), files={"file": ("laudo.jpg", LAB_IMAGE.read_bytes(), "image/jpeg")})


def test_dona_maria_ponta_a_ponta_offline(client):
    assert client.post("/api/demo/reset?blank=true").status_code == 200
    client.post(url("dona-maria", "/consent"), json={"accept": True})
    r = client.post(url("dona-maria", "/messages"), json={
        "text": "Meu remédio tá acabando, tem como renovar a receita? Tô tomando ibuprofeno."}).json()
    assert r["avaliacao"]["tfgCkdEpi"] is None and r["redFlagDetectado"] is None

    r = upload(client, "dona-maria").json()
    exam = r["examePendente"]
    assert exam["creatininaExtraida"] == 1.9 and not exam["confirmadoPorProfissional"]
    assert "pré-gravada" in exam["fonteExtracao"]
    assert r["avaliacao"]["tfgCkdEpi"] is None          # RF04: sem conferência, sem cálculo
    assert client.get(exam["imageUrl"].replace("http://localhost:8000", "")).status_code == 200

    r = client.post(url("dona-maria", "/exams/confirm"), json={"creatinina": 1.9}).json()
    ev = r["avaliacao"]
    assert ev["tfgCkdEpi"] == 28.4 and ev["estagioKdigo"] == "G4" and ev["faixaFinal"] == "ALTA"
    assert ev["tfgAnterior"] == 37.7 and ev["progressaoRapida"] and ev["cronicidadeConfirmada"]
    assert r["sugestaoEncaminhamento"] == "TELEINTERCONSULTA_NEFRO"
    assert {a["medicamento"] for a in ev["alertasFarmacologicos"]} == {"metformina", "ibuprofeno"}

    assert client.post(url("dona-maria", "/finalize")).status_code == 409      # RN04
    client.post(url("dona-maria", "/decision"), json={"action": "approved"})
    r = client.post(url("dona-maria", "/finalize")).json()
    plan = r["planoPosConsulta"]
    assert plan["enviado"] and plan["sinaisAlerta"]
    patient_text = plan["resumoSimples"] + " ".join(plan["lembretes"])
    assert "especialista em rins" in patient_text          # RF13: linguagem simples também sem LLM
    for jargon in ("TFG", "acidose", "AINE", "RAC "):
        assert jargon not in patient_text

    r = client.post(url("dona-maria", "/check-in"), json={"status": "worsened"}).json()
    assert r["reabertoPorCheckIn"] and r["decisaoProfissional"] == "pending"
    assert client.get("/api/patients").json()[0]["id"] == "dona-maria"          # topo da fila

    actions = " ".join(e["acao"] for e in client.get("/api/audit").json())
    for expected in ("Consentimento", "Exame conferido", "APROVADA", "plano enviado", "PIORA"):
        assert expected in actions
    assert client.get("/api/audit/verify").json()["integra"]


def test_seu_joao_lacuna_e_foto_nao_conferida(client):
    r = client.get(url("seu-joao")).json()
    assert r["avaliacao"]["lacunaRastreio"] and r["avaliacao"]["faixaFinal"] == "MEDIA"
    assert any("creatinina" in x for x in r["examesSugeridos"])
    # uma foto ainda não conferida não pode apagar a lacuna nem baixar a prioridade
    r = upload(client, "seu-joao").json()
    assert r["avaliacao"]["lacunaRastreio"] and r["avaliacao"]["faixaFinal"] == "MEDIA"
    assert r["avaliacao"]["tfgCkdEpi"] is None and r["avaliacao"]["pendencias"]


def test_consentimento_bloqueia_o_fluxo(client):
    assert client.post(url("caso-urgencia", "/messages"), json={"text": "oi"}).status_code == 403
    assert upload(client, "caso-urgencia").status_code == 403
    client.post(url("caso-urgencia", "/consent"), json={"accept": False})
    assert client.post(url("caso-urgencia", "/messages"), json={"text": "oi"}).status_code == 403


def test_alarme_bloqueia_teleconsulta(client):
    client.post(url("caso-urgencia", "/consent"), json={"accept": True})
    r = client.post(url("caso-urgencia", "/messages"), json={
        "text": "Tô com um aperto forte no peito que vai pro braço esquerdo e falta de ar até sentado."}).json()
    assert r["avaliacao"]["faixaFinal"] == "URGENCIA"
    assert r["redFlagDetectado"]["code"] == "RED_FLAG_SINDROME_CORONARIANA_DISPNEIA"
    assert r["sugestaoEncaminhamento"] == "PRESENCIAL_UPA"
    assert r["mensagens"][-1]["sender"] == "system_alert"
    client.post(url("caso-urgencia", "/decision"), json={"action": "approved"})
    assert client.post(url("caso-urgencia", "/finalize")).status_code == 409
    assert client.get("/api/patients").json()[0]["id"] == "caso-urgencia"


def test_editar_dados_recalcula_ao_vivo(client):
    before = client.get(url("seu-joao")).json()["avaliacao"]
    r = client.patch(url("seu-joao", "/clinical-data"), json={"idade": 79, "pas": 190}).json()
    assert before["faixaMl"] == "MEDIA" and r["avaliacao"]["faixaMl"] == "ALTA"
    assert client.patch(url("seu-joao", "/clinical-data"), json={"pas": 0}).status_code == 422


def test_recusa_nao_permite_enviar_a_sugestao_da_ia(client):
    r = client.post(url("seu-joao", "/decision"), json={"action": "rejected"}).json()
    assert r["condutaEditada"] == ""
    assert client.post(url("seu-joao", "/finalize")).status_code == 409
    client.post(url("seu-joao", "/decision"), json={"action": "edited", "conduct_text": "Solicitar creatinina."})
    r = client.post(url("seu-joao", "/finalize")).json()
    assert "Solicitar creatinina." in r["planoPosConsulta"]["resumoSimples"]


def test_mudanca_de_dados_invalida_aprovacao(client):
    client.post(url("dona-maria", "/decision"), json={"action": "approved"})
    r = client.post(url("dona-maria", "/exams/confirm"), json={"creatinina": 1.9}).json()
    assert r["decisaoProfissional"] == "pending"


def test_auditoria_e_append_only(client, tmp_path):
    db = sqlite3.connect(tmp_path / "t.db")
    for sql in ("DELETE FROM audit", "UPDATE audit SET doc = '{}'"):
        with pytest.raises(sqlite3.DatabaseError):
            db.execute(sql)
    db.close()
    assert all("tecnico" not in e for e in client.get("/api/audit").json())


def test_probabilidade_nunca_vai_para_a_interface(client):
    assert "probabilidade" not in client.get("/api/patients").text


def test_foto_nao_conferida_nao_apaga_alerta_do_prontuario(client):
    client.post("/api/demo/reset?blank=true")
    client.post(url("dona-maria", "/consent"), json={"accept": True})
    before = client.get(url("dona-maria")).json()["avaliacao"]
    after = upload(client, "dona-maria").json()["avaliacao"]
    assert before["alertaTfg"] and after["alertaTfg"] == before["alertaTfg"]
    assert after["tfgCkdEpi"] is None and any("conferência" in p for p in after["pendencias"])
