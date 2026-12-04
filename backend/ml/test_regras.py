"""Testes do motor de regras. Rodar: pytest -q   (ou: python tests/test_regras.py)"""
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from regras import (alerta_tfg, calcular_tfg, checar_alarme, combinar_prioridade,  # noqa: E402
                    faixa_tfg, verificar_lacuna)


def test_tfg_valores_de_referencia():
    # valores conferidos na equação CKD-EPI 2021 (sem raça)
    assert abs(calcular_tfg(1.0, 50, "M") - 92.0) <= 1.0
    assert abs(calcular_tfg(0.8, 40, "F") - 95.0) <= 1.5


def test_tfg_dona_maria_abaixo_de_60():
    tfg = calcular_tfg(1.8, 68, "F")
    assert tfg < 60 and faixa_tfg(tfg) in ("G3b", "G4")
    a = alerta_tfg(tfg)
    assert a and "confirmar" in a["mensagem"].lower() and "diagnóstico" not in a["mensagem"].lower()


def test_tfg_normal_sem_alerta():
    assert alerta_tfg(calcular_tfg(0.9, 45, "M")) is None


def test_tfg_validacoes():
    for args in [(0, 50, "M"), (1.0, 15, "M"), (1.0, 50, "X")]:
        try:
            calcular_tfg(*args)
            assert False, "deveria falhar"
        except ValueError:
            pass


def test_lacuna():
    hoje = date(2026, 12, 3)
    assert verificar_lacuna(date(2025, 8, 1), hoje)["lacuna"] is True
    assert verificar_lacuna(date(2026, 8, 1), hoje)["lacuna"] is False
    assert verificar_lacuna(None, hoje)["lacuna"] is True
    assert verificar_lacuna(None, hoje, tem_has_ou_dm=False)["lacuna"] is False


def test_alarme_bloqueia():
    assert checar_alarme("Estou com dor forte no peito")["bloqueia"]
    assert checar_alarme("tô com falta de ar de repente")["bloqueia"]
    assert checar_alarme("minha boca ficou torta")["bloqueia"]
    assert not checar_alarme("quero renovar a receita")["bloqueia"]


def test_troca_medicacao_pede_revisao_sem_bloquear():
    r = checar_alarme("quero trocar meu remédio da pressão")
    assert not r["bloqueia"] and r["requer_revisao_profissional"]


def test_llm_so_adiciona_sinais():
    assert checar_alarme("", ["dor_toracica"])["bloqueia"]
    assert not checar_alarme("", ["id_inventado"])["bloqueia"]
    assert checar_alarme("dor no peito", [])["bloqueia"]  # regra encontrada não some


def test_rn02_modelo_nao_reduz_prioridade():
    alerta = alerta_tfg(calcular_tfg(1.9, 68, "F"))          # 28,4: G4
    r = combinar_prioridade("BAIXA", alerta, None, None)
    assert r["prioridade"] == "ALTA" and r["sugere_teleinterconsulta_nefrologia"]


def test_tfg_g3b_sem_nefro_automatica():
    alerta = alerta_tfg(calcular_tfg(1.5, 68, "F"))          # 37,7: G3b, sem outro critério
    r = combinar_prioridade("BAIXA", alerta, None, None)
    assert r["prioridade"] == "ALTA" and not r["sugere_teleinterconsulta_nefrologia"]


def test_valores_ckd_epi_2021_do_documento_clinico():
    assert calcular_tfg(1.9, 68, "F") == 28.4 and faixa_tfg(28.4) == "G4"
    assert calcular_tfg(1.5, 68, "F") == 37.7 and faixa_tfg(37.7) == "G3b"
    assert calcular_tfg(1.0, 59, "M") == 86.7 and faixa_tfg(86.7) == "G2"


def test_carlos_red_flag_coronariana():
    r = checar_alarme("Doutor, queria marcar uma consulta online hoje porque desde ontem à noite tô sentindo "
                      "um aperto forte no peito que vai pro braço esquerdo, tô suando frio e com falta de ar "
                      "até sentado.")
    assert r["bloqueia"] and r["codigo_auditoria"] == "RED_FLAG_SINDROME_CORONARIANA_DISPNEIA"


def test_red_flags_e_falsos_positivos():
    for t in ["sinto uma pressão no peito", "lábios roxos", "não estou urinando desde ontem",
              "perdi a força no braço direito", "não paro de vomitar", "tive palpitação e fiquei tonto",
              "minha perna tá inchada e com falta de ar", "glicose muito baixa e desmaiei"]:
        assert checar_alarme(t)["bloqueia"], t
    for t in ["falta de ar quando subo escada", "dor no joelho", "meu pé está inchado",
              "tô com dor nas costas", "quero renovar a receita"]:
        assert not checar_alarme(t)["bloqueia"], t


def test_renovar_receita_exige_revisao():
    r = checar_alarme("Tem como renovar a receita? O remédio tá acabando")
    assert not r["bloqueia"] and r["requer_revisao_profissional"]


def test_funcao_renal_e_medicamentos_dona_maria():
    from regras import alertas_medicamentos, avaliar_funcao_renal
    f = avaliar_funcao_renal(28.4, date(2026, 10, 18), 37.7, date(2025, 12, 18), potassio=5.3)
    assert f["cronicidade_confirmada"] and f["queda_tfg_ano"] > 5 and f["sugere_teleinterconsulta_nefrologia"]
    a = alertas_medicamentos(["Metformina 850 mg"], "tô tomando um ibuprofeno", 28.4)
    assert {x["medicamento"] for x in a} == {"metformina", "ibuprofeno"}


def test_rn03_alarme_precede_tudo():
    r = combinar_prioridade("BAIXA", None, None, checar_alarme("dor forte no peito"))
    assert r["prioridade"] == "URGENTE" and r["teleconsulta_rotina_bloqueada"]


def test_lacuna_eleva_para_media():
    r = combinar_prioridade("BAIXA", None, verificar_lacuna(None, date(2026, 12, 3)), None)
    assert r["prioridade"] == "MEDIA"


if __name__ == "__main__":
    for nome, fn in list(globals().items()):
        if nome.startswith("test_"):
            fn()
            print("ok", nome)
