"""
Ponto único de integração da Camada 1 (modelo) + Camada 2 (regras) com o backend FastAPI.

Uso no backend (FastAPI já existente):
    from servico_priorizacao import router
    app.include_router(router)            # expõe POST /priorizar e GET /priorizar/versao

Ou chamando a função direto (LLM, jobs de busca ativa, testes):
    from servico_priorizacao import EntradaPriorizacao, priorizar
    saida = priorizar(EntradaPriorizacao(**payload))

Princípios (RN02-RN06):
  * a creatinina extraída da foto pelo LLM só entra no modelo depois de CONFERIDA pelo profissional;
  * o modelo nunca reduz a prioridade imposta por uma regra; sinal de alarme precede tudo;
  * a saída é SUGESTÃO: requer_aprovacao_profissional = True sempre;
  * a probabilidade não vai para a interface (só para o bloco de auditoria).
"""
from __future__ import annotations

import hashlib
import json
from datetime import date, datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field

from prever import prever_faixa
from regras import (alerta_tfg, alertas_medicamentos, avaliar_funcao_renal, calcular_tfg,
                    checar_alarme, combinar_prioridade, sugerir_exames, verificar_lacuna,
                    verificar_lacuna_rac)

VERSAO_REGRAS = "regras-2026-12-04"


class EntradaPriorizacao(BaseModel):
    paciente_id: str = Field(..., description="pseudônimo; nunca nome/CPF/telefone")
    idade: int = Field(..., ge=18, le=120)
    sexo: Literal["F", "M"]
    imc: float | None = None
    pas: float | None = Field(None, description="PA sistólica média (mmHg)")
    pad: float | None = Field(None, description="PA diastólica média (mmHg)")
    hba1c: float | None = Field(None, description="% ; None se o paciente não sabe")
    tem_has: bool = True
    tem_dm: bool = False
    anos_has: float | None = Field(None, description="anos desde o diagnóstico de HAS (contexto; não é feature)")
    anos_dm: float | None = Field(None, description="anos desde o diagnóstico de DM (triagem sem HbA1c)")
    usa_insulina: bool | None = None
    tabagista: bool | None = None
    medicamentos: list[str] = Field(default_factory=list, description="medicamentos em uso (texto livre do PEC)")
    data_pa: date | None = Field(None, description="data da última aferição de PA")
    data_hba1c: date | None = None
    creatinina: float | None = Field(None, description="mg/dL")
    data_creatinina: date | None = None
    creatinina_conferida: bool = Field(False, description="o profissional conferiu o valor extraído?")
    creatinina_anterior: float | None = Field(None, description="creatinina prévia do PEC (cronicidade/progressão)")
    data_creatinina_anterior: date | None = None
    potassio: float | None = Field(None, description="mEq/L")
    rac_mg_g: float | None = Field(None, description="relação albumina/creatinina urinária")
    data_rac: date | None = None
    texto_paciente: str = ""
    sinais_extraidos: list[str] = Field(default_factory=list, description="ids de alarme vindos do LLM")
    hoje: date | None = None


class SaidaPriorizacao(BaseModel):
    paciente_id: str
    prioridade: Literal["BAIXA", "MEDIA", "ALTA", "URGENTE"]
    fluxo_sugerido: str
    teleconsulta_rotina_bloqueada: bool
    sugere_teleinterconsulta_nefrologia: bool
    orientacao_urgencia: str | None
    motivos: list[str]
    faixa_modelo: str | None
    regime_modelo: str | None
    tfg: float | None
    fatores: list[dict]
    contrafactuais: list[dict]
    sugestoes_exames: list[dict]
    alertas_medicamentos: list[dict]
    funcao_renal: dict | None
    fatores_registrados: list[str]
    renovacao_automatica_de_receita: bool
    acompanhamento: list[dict]
    pendencias: list[str]
    avisos: list[str]
    requer_aprovacao_profissional: bool = True
    auditoria: dict


AVISOS_FIXOS = [
    "Sinal de investigação, não diagnóstico: DRC exige persistência por mais de 3 meses (KDIGO).",
    "Modelo treinado no NHANES 2017-2018 (EUA); não validado em população brasileira.",
]


def priorizar(e: EntradaPriorizacao) -> SaidaPriorizacao:
    hoje = e.hoje or date.today()
    tem_has_ou_dm = e.tem_has or e.tem_dm
    pendencias: list[str] = []

    lacuna = verificar_lacuna(e.data_creatinina if e.creatinina is not None else None, hoje, tem_has_ou_dm)
    lacuna_rac = verificar_lacuna_rac(e.data_rac if e.rac_mg_g is not None else None, hoje,
                                      tem_has_ou_dm, e.rac_mg_g)
    creat_modelo = None
    if e.creatinina is not None and not lacuna["lacuna"]:
        if e.creatinina_conferida:
            creat_modelo = e.creatinina
        else:
            pendencias.append("Creatinina extraída aguardando conferência do profissional; "
                              "TFG e modelo com creatinina só depois da conferência.")

    paciente = {
        "idade": e.idade, "sexo_feminino": int(e.sexo == "F"), "imc": e.imc, "pas": e.pas, "pad": e.pad,
        "hba1c": e.hba1c, "has_diagnosticada": int(e.tem_has), "dm_diagnosticado": int(e.tem_dm),
        "anos_dm": e.anos_dm if e.tem_dm else 0.0,
        "insulina": None if e.usa_insulina is None else int(e.usa_insulina),
    }
    modelo = prever_faixa(paciente, creatinina=creat_modelo)
    tfg = modelo["tfg"]
    alerta = alerta_tfg(tfg) if tfg is not None else None
    tfg_ant = (calcular_tfg(e.creatinina_anterior, e.idade, e.sexo)
               if e.creatinina_anterior is not None else None)
    renal = (avaliar_funcao_renal(tfg, e.data_creatinina, tfg_ant, e.data_creatinina_anterior,
                                  e.rac_mg_g, e.potassio) if tfg is not None else None)
    alarme = checar_alarme(e.texto_paciente, e.sinais_extraidos)
    res = combinar_prioridade(modelo["faixa"], alerta, lacuna, alarme, lacuna_rac, renal)
    exames = [] if alarme["bloqueia"] else sugerir_exames(
        lacuna, lacuna_rac, modelo["faixa"], tfg, e.tem_dm, e.data_hba1c, e.data_pa, e.pas, e.pad, hoje)
    meds = alertas_medicamentos(e.medicamentos, e.texto_paciente, tfg, e.potassio, tem_has_ou_dm)

    pediu_renovacao = any(x["id"] == "renovar_receita" for x in alarme["sinais"])
    if pediu_renovacao and not alarme["bloqueia"]:
        pendencias.append("Pedido de renovação de receita: não renovar automaticamente; avaliar na "
                          "teleconsulta com os exames e alertas acima.")
    registrados = []
    if e.anos_has and e.anos_has >= 10:
        registrados.append(f"hipertensão há {e.anos_has:.0f} anos")
    if e.tem_dm and e.anos_dm and e.anos_dm >= 10:
        registrados.append(f"diabetes há {e.anos_dm:.0f} anos")
    if e.imc and e.imc >= 30:
        registrados.append(f"obesidade (IMC {e.imc:.1f})")
    if e.tabagista:
        registrados.append("tabagismo")
    registrados += [f"uso de {x['medicamento']}" for x in meds if x["medicamento"] not in ("metformina",)]

    acompanhamento = []
    if alarme["bloqueia"]:
        acompanhamento.append({"tipo": "aviso_equipe", "prazo_dias": 1,
                               "mensagem": "Paciente orientado a procurar urgência. Equipe da UBS: "
                                           "contato de acompanhamento após o atendimento."})
    elif exames:
        acompanhamento.append({"tipo": "lembrete_paciente", "prazo_dias": 15,
                               "mensagem": "Lembrar o paciente de coletar os exames e enviar a foto do "
                                           "resultado pelo WhatsApp."})

    entrada_json = e.model_dump_json(exclude={"texto_paciente"})
    auditoria = {
        "momento_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "versao_modelo": modelo.get("versao_modelo"),
        "versao_regras": VERSAO_REGRAS,
        "hash_entrada": hashlib.sha256(entrada_json.encode()).hexdigest()[:16],
        "regime_modelo": modelo["regime"],
        "probabilidade_modelo": modelo["_debug"].get("probabilidade"),
        "codigo_alarme": alarme.get("codigo_auditoria"),
        "regras_acionadas": ["RG-ALM-001"] if alarme["bloqueia"] else (["RG-ALM-001"] if alarme["sinais"] else []) +
                            (["RG-NEF-001"] if renal and renal["mensagem"] else []) +
                            (["RG-MED-001"] if meds else []) +
                            (["RG-TFG-001"] if alerta else []) +
                            (["RG-LAC-001"] if lacuna["lacuna"] else []) +
                            (["RG-RAC-001"] if lacuna_rac["lacuna"] or lacuna_rac["alterada"] else []),
        "dados_ausentes": modelo["dados_ausentes"],
    }
    contrafactuais = [] if alarme["bloqueia"] else \
        [{k: v for k, v in c.items() if k != "_debug"} for c in modelo["contrafactuais"]]
    return SaidaPriorizacao(
        paciente_id=e.paciente_id,
        prioridade=res["prioridade"],
        fluxo_sugerido=res["fluxo_sugerido"],
        teleconsulta_rotina_bloqueada=res["teleconsulta_rotina_bloqueada"],
        sugere_teleinterconsulta_nefrologia=res["sugere_teleinterconsulta_nefrologia"],
        orientacao_urgencia=alarme.get("orientacao"),
        motivos=res["motivos"],
        faixa_modelo=modelo["faixa"],
        regime_modelo=modelo["regime"],
        tfg=tfg,
        fatores=modelo["fatores"],
        contrafactuais=contrafactuais,
        sugestoes_exames=exames,
        alertas_medicamentos=[] if alarme["bloqueia"] else meds,
        funcao_renal=renal,
        fatores_registrados=registrados,
        renovacao_automatica_de_receita=False,
        acompanhamento=acompanhamento,
        pendencias=pendencias,
        avisos=AVISOS_FIXOS + ([modelo["aviso_contrafactuais"]] if contrafactuais else []),
        auditoria=auditoria,
    )


def resumo_para_llm(s: SaidaPriorizacao) -> str:
    """Bloco estruturado para o prompt do SOAP (Camada 3). O LLM redige; não decide nada daqui."""
    d = s.model_dump(exclude={"auditoria"})
    return ("DADOS DO MOTOR DE PRIORIZAÇÃO (não alterar prioridade, fluxo ou alertas; "
            "apenas redigir):\n" + json.dumps(d, ensure_ascii=False, indent=2, default=str))


try:                                   # o router só existe se o backend tiver FastAPI instalado
    from fastapi import APIRouter

    router = APIRouter(prefix="/priorizar", tags=["priorizacao"])

    @router.post("", response_model=SaidaPriorizacao)
    def endpoint_priorizar(e: EntradaPriorizacao) -> SaidaPriorizacao:
        return priorizar(e)

    @router.get("/versao")
    def endpoint_versao() -> dict:
        from prever import _carregar
        m = _carregar()
        return {"versao_modelo": m.get("versao"), "arquitetura": m.get("arquitetura"),
                "versao_regras": VERSAO_REGRAS, "limiares": m.get("limiares")}
except ImportError:                    # pragma: no cover
    router = None
