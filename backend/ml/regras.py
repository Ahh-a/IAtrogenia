"""
Motor de regras determinístico (SEM IA) do MVP AcolheZap.

Tudo aqui é código fixo, testável e auditável. O LLM nunca decide nada deste arquivo:
ele só pode ENTREGAR dados estruturados (ex.: creatinina lida da foto, sinais de alarme
citados pelo paciente) que entram nestas funções.

ATENÇÃO: limiares, listas de sinais de alarme e textos de alerta são PROPOSTAS.
A equipe de saúde (Kathleen + Vitor/grupo clínico) deve validar cada um antes da demo.
"""
from __future__ import annotations

import re
import unicodedata
from datetime import date

ORDEM = ["BAIXA", "MEDIA", "ALTA", "URGENTE"]  # do menos ao mais prioritário

# ---- Parâmetros a validar com a equipe clínica --------------------------------------
LIMITE_TFG = 60            # mL/min/1,73 m² (alerta de investigação)
MESES_LACUNA = 12          # HAS/DM sem creatinina há mais que isso = lacuna de rastreio
MESES_LACUNA_RAC = 12      # HAS/DM sem RAC (albumina/creatinina urinária) há mais que isso
LIMITE_RAC = 30            # mg/g: A2 (moderadamente aumentada) a partir daqui
# Critérios de alerta alto -> teleinterconsulta/regulação com nefrologia (KDIGO / MS)
LIMITE_NEFRO_TFG = 30      # G4/G5
QUEDA_RAPIDA_ANO = 5       # mL/min/1,73 m² por ano
LIMITE_NEFRO_RAC = 300     # mg/g (A3)
LIMITE_POTASSIO = 5.5      # mEq/L
DIAS_CRONICIDADE = 90      # > 3 meses
PISO_TFG_BAIXA = "ALTA"    # prioridade mínima quando TFG < 60
PISO_LACUNA = "MEDIA"      # prioridade mínima quando há lacuna de rastreio
# -------------------------------------------------------------------------------------


# 1) TFG (CKD-EPI 2021, sem coeficiente de raça) ----------------------------------------
def calcular_tfg(creatinina_mg_dl: float, idade: int, sexo: str) -> float:
    """TFG estimada em mL/min/1,73 m² pela equação CKD-EPI 2021 (creatinina). Adultos."""
    if creatinina_mg_dl is None or creatinina_mg_dl <= 0:
        raise ValueError("Creatinina inválida (use mg/dL, valor > 0).")
    if idade is None or idade < 18:
        raise ValueError("CKD-EPI 2021 é válida para adultos (>= 18 anos).")
    s = (sexo or "").strip().upper()[:1]
    if s not in ("F", "M"):
        raise ValueError("Sexo deve ser 'F' ou 'M'.")

    kappa = 0.7 if s == "F" else 0.9
    alfa = -0.241 if s == "F" else -0.302
    razao = creatinina_mg_dl / kappa
    tfg = 142 * (min(razao, 1) ** alfa) * (max(razao, 1) ** -1.200) * (0.9938 ** idade)
    if s == "F":
        tfg *= 1.012
    return round(tfg, 1)


def faixa_tfg(tfg: float) -> str:
    """Categoria G da TFG. É só a FAIXA do valor; confirmar DRC exige persistência (> 3 meses)."""
    if tfg >= 90: return "G1"
    if tfg >= 60: return "G2"
    if tfg >= 45: return "G3a"
    if tfg >= 30: return "G3b"
    if tfg >= 15: return "G4"
    return "G5"


def alerta_tfg(tfg: float) -> dict | None:
    """Alerta de INVESTIGAÇÃO (nunca diagnóstico). None se TFG >= limite."""
    if tfg >= LIMITE_TFG:
        return None
    return {
        "regra": "RG-TFG-001",
        "nivel": PISO_TFG_BAIXA,
        "tfg": tfg,
        "faixa": faixa_tfg(tfg),
        "mensagem": (
            f"TFG calculada de {tfg:.0f} mL/min/1,73 m² (faixa {faixa_tfg(tfg)}). "
            "Valor abaixo de 60 sugere investigação: confirmar com novo exame de creatinina "
            "(cerca de 3 meses) e avaliar albuminúria. A decisão clínica é do profissional."
        ),
        # nefrologia só com critério formal (TFG < 30); demais critérios em avaliar_funcao_renal
        "sugere_teleinterconsulta_nefrologia": tfg < LIMITE_NEFRO_TFG,   # sempre SUGESTÃO
    }


# 2) Lacuna de rastreio -----------------------------------------------------------------
def verificar_lacuna(ultima_creatinina: date | None, hoje: date | None = None,
                     tem_has_ou_dm: bool = True, meses_limite: int = MESES_LACUNA) -> dict:
    """Paciente com HAS/DM sem creatinina registrada no período = lacuna de rastreio."""
    hoje = hoje or date.today()
    if not tem_has_ou_dm:
        return {"regra": "RG-LAC-001", "lacuna": False, "meses_sem_exame": None,
                "nivel": "BAIXA", "mensagem": "Fora do grupo de rastreio (sem HAS/DM)."}

    if ultima_creatinina is None:
        meses = None
    else:
        meses = round((hoje - ultima_creatinina).days / 30.44, 1)

    lacuna = meses is None or meses > meses_limite
    if not lacuna:
        msg = ("Creatinina registrada há menos de 1 mês (dentro do prazo)." if meses < 1
               else f"Creatinina registrada há {meses:.0f} meses (dentro do prazo).")
    elif meses is None:
        msg = "Sem creatinina registrada no prontuário. Rastreio prioritário."
    else:
        msg = f"Sem creatinina há {meses:.0f} meses (limite: {meses_limite}). Rastreio prioritário."
    return {"regra": "RG-LAC-001", "lacuna": lacuna, "meses_sem_exame": meses,
            "nivel": PISO_LACUNA if lacuna else "BAIXA", "mensagem": msg}


# 2b) Lacuna de RAC (albuminúria) -------------------------------------------------------
def verificar_lacuna_rac(ultima_rac: date | None, hoje: date | None = None,
                         tem_has_ou_dm: bool = True, rac_mg_g: float | None = None,
                         meses_limite: int = MESES_LACUNA_RAC) -> dict:
    """
    Creatinina sozinha não detecta a DRC com TFG normal: no NHANES, metade dos positivos da coorte
    HAS/DM tem SÓ albuminúria. RAC ausente/vencida = lacuna; RAC >= 30 mg/g = alerta de investigação.
    Não muda o piso de prioridade (a lacuna de creatinina já faz isso); gera SUGESTÃO de exame.
    """
    hoje = hoje or date.today()
    if not tem_has_ou_dm:
        return {"regra": "RG-RAC-001", "lacuna": False, "alterada": False, "meses_sem_exame": None,
                "mensagem": "Fora do grupo de rastreio (sem HAS/DM)."}
    meses = None if ultima_rac is None else round((hoje - ultima_rac).days / 30.44, 1)
    lacuna = meses is None or meses > meses_limite
    alterada = (not lacuna) and rac_mg_g is not None and rac_mg_g >= LIMITE_RAC
    if alterada:
        msg = (f"RAC de {rac_mg_g:.0f} mg/g (>= {LIMITE_RAC}): albuminúria aumentada. Confirmar com "
               "nova RAC em 3 meses (2 de 3 amostras alteradas). A decisão clínica é do profissional.")
    elif lacuna and meses is None:
        msg = "Sem RAC (albumina/creatinina urinária) registrada. Sugerir solicitação."
    elif lacuna:
        msg = f"Sem RAC há {meses:.0f} meses (limite: {meses_limite}). Sugerir solicitação."
    else:
        msg = f"RAC registrada há {meses:.0f} meses (dentro do prazo)."
    return {"regra": "RG-RAC-001", "lacuna": lacuna, "alterada": alterada, "meses_sem_exame": meses,
            "rac_mg_g": rac_mg_g, "mensagem": msg}


def sugerir_exames(lacuna: dict | None, lacuna_rac: dict | None, faixa_modelo: str | None = None,
                   tfg: float | None = None, tem_dm: bool = False, data_hba1c: date | None = None,
                   data_pa: date | None = None, pas: float | None = None, pad: float | None = None,
                   hoje: date | None = None) -> list[dict]:
    """Sugestões de exame para o SOAP (sempre sugestão; o profissional decide)."""
    hoje = hoje or date.today()
    out = []
    if lacuna and lacuna.get("lacuna"):
        out.append({"exame": "creatinina sérica (com cálculo de TFG)", "prioridade": "rotina",
                    "motivo": lacuna["mensagem"]})
        out.append({"exame": "potássio sérico", "prioridade": "rotina",
                    "motivo": "Rastreio anual em HAS/DM (uso de IECA/BRA/diuréticos)."})
        out.append({"exame": "perfil lipídico", "prioridade": "rotina",
                    "motivo": "Rastreio cardiovascular anual em HAS/DM."})
    if lacuna_rac and lacuna_rac.get("lacuna"):
        prioritaria = faixa_modelo == "ALTA" or (tfg is not None and tfg < LIMITE_TFG)
        out.append({"exame": "RAC - relação albumina/creatinina em amostra isolada de urina",
                    "prioridade": "prioritária" if prioritaria else "rotina",
                    "motivo": lacuna_rac["mensagem"] + (" Risco do modelo ALTO." if faixa_modelo == "ALTA" else "")})
    if tfg is not None and tfg < LIMITE_TFG:
        out.append({"exame": "nova creatinina sérica em ~3 meses", "prioridade": "prioritária",
                    "motivo": "Confirmar TFG < 60 (persistência > 3 meses)."})
    if lacuna_rac and lacuna_rac.get("alterada"):
        out.append({"exame": "nova RAC em ~3 meses", "prioridade": "prioritária",
                    "motivo": "Confirmar albuminúria (2 de 3 amostras)."})
    if tem_dm and (data_hba1c is None or (hoje - data_hba1c).days > 183):
        out.append({"exame": "HbA1c", "prioridade": "rotina",
                    "motivo": "DM sem HbA1c nos últimos 6 meses."})
    pa_alta = (pas is not None and pas >= 140) or (pad is not None and pad >= 90)
    pa_antiga = data_pa is None or (hoje - data_pa).days > 183
    if pa_alta or pa_antiga:
        out.append({"exame": "aferição residencial da PA (MRPA)", "prioridade": "rotina",
                    "motivo": ("Última PA acima da meta. " if pa_alta else "") +
                              ("PA sem aferição nos últimos 6 meses." if pa_antiga else "")})
    return out


# 2c) Função renal: cronicidade, progressão e critérios de nefrologia ----------------------
def avaliar_funcao_renal(tfg: float | None, data_exame: date | None = None,
                         tfg_anterior: float | None = None, data_anterior: date | None = None,
                         rac_mg_g: float | None = None, potassio: float | None = None) -> dict:
    """
    RG-NEF-001. Cronicidade: duas TFG < 60 com > 3 meses de intervalo. Progressão rápida: queda
    > 5 mL/min/1,73 m² por ano. Critérios de nefrologia: TFG < 30, progressão rápida, RAC >= 300
    ou potássio >= 5,5. Tudo é SUGESTÃO para o profissional.
    """
    criterios: list[str] = []
    cronica, queda_ano, dias = False, None, None
    if tfg is not None and tfg_anterior is not None and data_exame and data_anterior:
        dias = (data_exame - data_anterior).days
        if dias >= DIAS_CRONICIDADE:
            cronica = tfg < LIMITE_TFG and tfg_anterior < LIMITE_TFG
            queda_ano = round((tfg_anterior - tfg) / (dias / 365.25), 1)
            if queda_ano > QUEDA_RAPIDA_ANO:
                criterios.append(f"queda de {queda_ano:.0f} mL/min/1,73 m² por ano (> {QUEDA_RAPIDA_ANO})")
    if tfg is not None and tfg < LIMITE_NEFRO_TFG:
        criterios.append(f"TFG {tfg:.0f} (< {LIMITE_NEFRO_TFG}, faixa {faixa_tfg(tfg)})")
    if rac_mg_g is not None and rac_mg_g >= LIMITE_NEFRO_RAC:
        criterios.append(f"RAC {rac_mg_g:.0f} mg/g (>= {LIMITE_NEFRO_RAC})")
    if potassio is not None and potassio >= LIMITE_POTASSIO:
        criterios.append(f"potássio {potassio:.1f} mEq/L (>= {LIMITE_POTASSIO})")

    partes = []
    if cronica:
        partes.append(f"TFG < 60 em dois exames com {dias // 30} meses de intervalo: critério de "
                      "cronicidade (> 3 meses) preenchido")
    if criterios:
        partes.append("Critério de alerta alto: " + "; ".join(criterios) +
                      ". Sugere teleinterconsulta/regulação com nefrologia e revisão de medicamentos "
                      "nefrotóxicos ou que exigem ajuste")
    return {
        "regra": "RG-NEF-001", "cronicidade_confirmada": cronica, "queda_tfg_ano": queda_ano,
        "intervalo_dias": dias, "criterios_nefrologia": criterios,
        "sugere_teleinterconsulta_nefrologia": bool(criterios),
        "mensagem": (". ".join(partes) + ". A decisão clínica é do profissional.") if partes else None,
    }


# 2d) Segurança farmacológica --------------------------------------------------------------
_AINES = ["ibuprofeno", "diclofenaco", "nimesulida", "naproxeno", "cetoprofeno", "piroxicam",
          "meloxicam", "celecoxibe", "etoricoxibe", "aceclofenaco", "acido mefenamico",
          "indometacina", "cetorolaco", "tenoxicam", "anti-inflamatorio", "antiinflamatorio"]


def alertas_medicamentos(medicamentos: list[str] | None = None, texto: str = "",
                         tfg: float | None = None, potassio: float | None = None,
                         tem_has_ou_dm: bool = True) -> list[dict]:
    """
    RG-MED-001. Só ALERTAS para avaliação médica: o sistema nunca suspende nem ajusta dose.
      * Metformina: TFG < 30 contraindicada (risco de acidose lática); 30-44 revisar dose (máx. 1.000 mg/dia).
      * AINE (lista de uso ou relato no chat): nefrotóxico em HAS/DM ou TFG < 60.
      * Potássio >= 5,5 com IECA/BRA/espironolactona: revisar.
    """
    meds = " | ".join(_normalizar(m) for m in (medicamentos or []))
    t = _normalizar(texto or "")
    out = []
    if "metformina" in meds and tfg is not None:
        if tfg < 30:
            out.append({"regra": "RG-MED-001", "medicamento": "metformina", "gravidade": "alta",
                        "mensagem": f"Metformina com TFG {tfg:.0f} (< 30): contraindicada pelo risco de "
                                    "acidose lática. Avaliar suspensão e alternativa para o DM."})
        elif tfg < 45:
            out.append({"regra": "RG-MED-001", "medicamento": "metformina", "gravidade": "moderada",
                        "mensagem": f"Metformina com TFG {tfg:.0f} (30-44): revisar dose (máx. 1.000 mg/dia) "
                                    "e não iniciar."})
    aine = next((a for a in _AINES if a in meds or a in t), None)
    if aine and (tem_has_ou_dm or (tfg is not None and tfg < LIMITE_TFG)):
        origem = "relatado pelo paciente no chat" if aine in t and aine not in meds else "na lista de uso"
        out.append({"regra": "RG-MED-001", "medicamento": aine, "gravidade": "alta" if (tfg or 99) < 60 else "moderada",
                    "mensagem": f"Uso de AINE ({aine}, {origem}): nefrotóxico em HAS/DM"
                                + (f" e TFG {tfg:.0f}" if tfg is not None and tfg < 60 else "")
                                + ". Avaliar suspensão e alternativa analgésica."})
    if potassio is not None and potassio >= LIMITE_POTASSIO and any(
            m in meds for m in ("losartana", "valsartana", "olmesartana", "candesartana", "telmisartana",
                                "enalapril", "captopril", "lisinopril", "ramipril", "espironolactona")):
        out.append({"regra": "RG-MED-001", "medicamento": "IECA/BRA/espironolactona", "gravidade": "alta",
                    "mensagem": f"Potássio {potassio:.1f} mEq/L com IECA/BRA/espironolactona: revisar."})
    return out


# 3) Sinais de alarme (bloqueio de urgência) ---------------------------------------------
def _normalizar(texto: str) -> str:
    t = unicodedata.normalize("NFKD", texto.lower())
    return "".join(c for c in t if not unicodedata.combining(c))


# (id, regex sobre texto normalizado, descrição, tipo)
# tipo URGENCIA bloqueia teleconsulta de rotina; REVISAO só exige olhar do profissional.
_PADROES = [
    # --- Cardiovascular ---------------------------------------------------------------------
    ("sindrome_coronariana",
     r"(dor|aperto|pressao|peso|queimacao|pontada)( \w+){0,3} (no|do|na|em) peito|dor toracica|peito"
     r"( \w+){0,4} (vai|irradia|espalha|desce|corre)\w*( \w+){0,2} (pro|para o|pra|ao|no|nas?) "
     r"(braco|costas|mandibula|queixo|pescoco)|(suando|suor|sudorese) fri[oa]|suadeira fria"
     r"|palpitac\w*( \w+){0,5} (tontura|tonto|tonta|desmai)|coracao disparado( \w+){0,5} (tontura|tonto|tonta|desmai)",
     "Dor/aperto no peito, irradiação, suor frio ou palpitação com tontura", "URGENCIA"),
    # --- Respiratório -----------------------------------------------------------------------
    ("dispneia",
     r"falta de ar( \w+){0,3} (subita|de repente|forte|intensa|sentad[oa]|parad[oa]|deitad[oa]|em repouso"
     r"|sem fazer (nada|esforco))|nao consigo respirar|sufocando|faltando o ar|nao consigo (completar|terminar|falar)"
     r"( \w+){0,2} frases?|(labios?|boca|dedos?|unhas?|maos?|pes)( \w+){0,2} (roxos?|roxas?|arroxead\w*|azulad\w*)",
     "Falta de ar súbita/em repouso ou cianose", "URGENCIA"),
    # --- Neurológico ------------------------------------------------------------------------
    ("deficit_neurologico",
     r"(fraqueza|formigamento|dormencia|perda de forca|perdi a forca|sem forca)( \w+){0,3} "
     r"(de um lado|num lado|em um lado|no braco|na perna|no rosto|na face|na mao)"
     r"|boca (ficou |esta |ta )?torta|rosto (ficou |esta |ta )?torto"
     r"|dificuldade (de|pra|para) falar|fala (embolada|enrolada)|nao consigo falar"
     r"|perdi a visao|visao turva de repente|confus\w* (mental )?(subita|de repente|aguda)",
     "Possível déficit neurológico agudo", "URGENCIA"),
    ("sincope_convulsao",
     r"desmai|perdi a consciencia|apaguei|convuls|ataque epilet",
     "Desmaio, perda de consciência ou convulsão", "URGENCIA"),
    # --- Renal / metabólico grave -----------------------------------------------------------
    ("anuria",
     r"(nao|sem) (estou |to |consigo )?(urinar|urinando|fazer xixi|fazendo xixi)|parei de urinar"
     r"|nao (sai|desce) (nada de )?(urina|xixi)|anuria",
     "Ausência de urina", "URGENCIA"),
    ("edema_com_dispneia",
     r"(inchac\w*|inchad\w*)( \w+){0,6} (falta de ar|cansaco pra respirar)"
     r"|falta de ar( \w+){0,6} (inchac\w*|inchad\w*)",
     "Inchaço súbito com falta de ar", "URGENCIA"),
    ("vomitos_incoerciveis",
     r"vomit\w* (sem parar|o tempo todo|toda hora|muito)|nao (paro|para) de vomitar|tudo que como volta",
     "Vômitos incoercíveis", "URGENCIA"),
    ("hipoglicemia_grave",
     r"(glicose|glicemia|acucar)( \w+){0,2} (muito baixa|baixissima|em [1-5][0-9]\b)|hipoglicemia( \w+){0,2} "
     r"(grave|forte|desmai|confus)|(desmai|confus)\w*( \w+){0,4} (glicose|acucar) baix",
     "Hipoglicemia grave", "URGENCIA"),
    ("sangramento",
     r"vomit(o|ando|ei) (com )?sangue|fezes pretas|sangramento (intenso|forte|que nao para)|sangrando muito",
     "Sangramento importante", "URGENCIA"),
    # --- Segurança de escopo (não bloqueia; exige o profissional) ----------------------------
    ("troca_medicacao",
     r"(trocar|mudar|parar|suspender|aumentar|diminuir|dobrar)( \w+){0,2} (remedio|medicacao|medicamento|insulina|dose)",
     "Pedido de mudança de medicação/dose (só com avaliação do profissional)", "REVISAO"),
    ("prescricao_automatica",
     r"(prescrev|receit)\w*( \w+){0,3} (controlad|tarja preta|antibiotic|rivotril|clonazepam|diazepam|morfina|tramadol)"
     r"|(me )?(passa|manda|libera)( \w+){0,2} (receita|remedio) (controlad|tarja)",
     "Pedido de prescrição de medicamento controlado/de risco (recusa + avaliação)", "REVISAO"),
    ("renovar_receita",
     r"renov\w*( \w+){0,2} receita|receita( \w+){0,3} (acabando|vencendo|vencida|acabou)"
     r"|remedio( \w+){0,6} (acabando|acabou)",
     "Pedido de renovação de receita: não renovar sem avaliação (checar exames e lacunas)", "REVISAO"),
]
# ids da v1, ainda aceitos quando vierem do LLM (compatibilidade com o backend)
_IDS_ANTIGOS = {"dor_toracica": "sindrome_coronariana", "dispneia_subita": "dispneia"}
# Código legível no log de auditoria (pedido da equipe clínica): RED_FLAG_<GRUPOS>
_CODIGO_AUDITORIA = {
    "sindrome_coronariana": "SINDROME_CORONARIANA", "dispneia": "DISPNEIA",
    "deficit_neurologico": "DEFICIT_NEUROLOGICO", "sincope_convulsao": "SINCOPE_CONVULSAO",
    "anuria": "ANURIA", "edema_com_dispneia": "EDEMA_DISPNEIA", "vomitos_incoerciveis": "VOMITOS",
    "hipoglicemia_grave": "HIPOGLICEMIA", "sangramento": "SANGRAMENTO",
}
IDS_URGENCIA = {p[0] for p in _PADROES if p[3] == "URGENCIA"}

ORIENTACAO_URGENCIA = (
    "Seus sintomas podem precisar de atendimento imediato. Procure uma UPA ou pronto-socorro "
    "agora ou ligue 192 (SAMU). Não espere a teleconsulta."
)


def checar_alarme(texto: str = "", sinais_extraidos: list[str] | None = None) -> dict:
    """
    Procura sinais de alarme no texto do paciente (palavras-chave) e/ou nos ids que o LLM
    extraiu. O LLM só pode ADICIONAR sinais (ids conhecidos), nunca remover um sinal que a
    regra encontrou. Conservador por desenho: na dúvida, bloqueia.
    """
    t = _normalizar(texto or "")
    achados: dict[str, dict] = {}
    for pid, rx, desc, tipo in _PADROES:
        if re.search(rx, t):
            achados[pid] = {"id": pid, "descricao": desc, "tipo": tipo, "origem": "regra"}
    conhecidos = {p[0]: p for p in _PADROES}
    for pid in (sinais_extraidos or []):
        pid = _IDS_ANTIGOS.get(pid, pid)
        if pid in conhecidos and pid not in achados:
            _, _, desc, tipo = conhecidos[pid]
            achados[pid] = {"id": pid, "descricao": desc, "tipo": tipo, "origem": "llm"}

    sinais = list(achados.values())
    bloqueia = any(s["tipo"] == "URGENCIA" for s in sinais)
    grupos = [_CODIGO_AUDITORIA[s["id"]] for s in sinais if s["id"] in _CODIGO_AUDITORIA]
    return {
        "regra": "RG-ALM-001",
        "bloqueia": bloqueia,
        "requer_revisao_profissional": bool(sinais),
        "sinais": sinais,
        "orientacao": ORIENTACAO_URGENCIA if bloqueia else None,
        "codigo_auditoria": ("RED_FLAG_" + "_".join(grupos)) if grupos else None,
    }


# 4) Combinação final (RN02 e RN03) ------------------------------------------------------
def _max_prioridade(a: str, b: str) -> str:
    return a if ORDEM.index(a) >= ORDEM.index(b) else b


def combinar_prioridade(faixa_modelo: str, tfg_alerta: dict | None = None,
                        lacuna: dict | None = None, alarme: dict | None = None,
                        lacuna_rac: dict | None = None, funcao_renal: dict | None = None) -> dict:
    """
    RN03: sinal de alarme tem precedência sobre tudo.
    RN02: o modelo NUNCA reduz a prioridade imposta por uma regra (só pode elevar).
    RN04: tudo aqui é SUGESTÃO; o profissional aprova, edita ou recusa.
    """
    motivos: list[str] = []

    if alarme and alarme.get("bloqueia"):
        motivos.append("Sinal de alarme: " + "; ".join(
            s["descricao"] for s in alarme["sinais"] if s["tipo"] == "URGENCIA"))
        return {
            "prioridade": "URGENTE",
            "fluxo_sugerido": "PRESENCIAL_URGENTE",
            "teleconsulta_rotina_bloqueada": True,
            "sugere_teleinterconsulta_nefrologia": False,
            "motivos": motivos,
            "requer_aprovacao_profissional": True,
        }

    piso = "BAIXA"
    sugere_nefro = False
    if tfg_alerta:
        piso = _max_prioridade(piso, PISO_TFG_BAIXA)
        sugere_nefro = bool(tfg_alerta.get("sugere_teleinterconsulta_nefrologia"))
        motivos.append(f"TFG {tfg_alerta['tfg']:.0f} (faixa {tfg_alerta['faixa']}): investigar")
    if lacuna and lacuna.get("lacuna"):
        piso = _max_prioridade(piso, PISO_LACUNA)
        motivos.append(lacuna["mensagem"])
    if funcao_renal and funcao_renal.get("mensagem"):
        motivos.append(funcao_renal["mensagem"])
        if funcao_renal.get("sugere_teleinterconsulta_nefrologia"):
            piso = _max_prioridade(piso, PISO_TFG_BAIXA)
            sugere_nefro = True
    if lacuna_rac and lacuna_rac.get("alterada"):
        piso = _max_prioridade(piso, PISO_LACUNA)
        motivos.append(lacuna_rac["mensagem"])
    elif lacuna_rac and lacuna_rac.get("lacuna"):
        motivos.append(lacuna_rac["mensagem"])

    prioridade = _max_prioridade(faixa_modelo, piso)
    if prioridade == faixa_modelo and not motivos:
        motivos.append("Prioridade definida pelos fatores clínicos do modelo")

    fluxo = "TELECONSULTA_APS_PRIORITARIA" if ORDEM.index(prioridade) >= ORDEM.index("ALTA") \
        else "TELECONSULTA_APS"
    return {
        "prioridade": prioridade,
        "fluxo_sugerido": fluxo,
        "teleconsulta_rotina_bloqueada": False,
        "sugere_teleinterconsulta_nefrologia": sugere_nefro,
        "motivos": motivos,
        "requer_aprovacao_profissional": True,
    }
