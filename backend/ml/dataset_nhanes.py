"""
Monta o dataset de treino a partir do CSV da coorte HAS/DM do NHANES 2017-2018
(nhanes_2017_2018_coorte_has_dm.csv).

Colunas usadas do arquivo: SEQN, RIDAGEYR, RIAGENDR, WTMEC2YR, BMXBMI, BPXSY1-3, BPXDI1-3,
LBXGH, LBXSCR, URDACT, BPQ020, DIQ010, tem_has, tem_dm.

As colunas derivadas do arquivo (pas_media, pad_media, egfr_ckd_epi_2021, target_drc) são
RECALCULADAS aqui, porque:
  * pad_media inclui PAD = 0 (o NHANES grava 0 como 5,4e-79), o que puxa a média para baixo;
  * target_drc trata exame AUSENTE como NEGATIVO (147 pessoas com uma medida normal e a outra
    ausente aparecem como alvo = 0). Aqui, ausência não é negativo: essas pessoas ficam sem rótulo.

Coorte (já definida no arquivo):
  tem_has = BPQ020 == 1 (diagnóstico referido) OU PA média >= 140/90
  tem_dm  = DIQ010 == 1 (diagnóstico referido) OU HbA1c >= 6,5
Como parte de tem_has/tem_dm é função de pas/pad/hba1c, as FEATURES usam só o diagnóstico
referido (has_diagnosticada, dm_diagnosticado), que é o que existe no prontuário da UBS.

Desfecho (KDIGO, simplificado, medida ÚNICA -> "sinal de investigação", não diagnóstico):
  alvo = 1 se TFG < 60 (CKD-EPI 2021, regras.calcular_tfg) OU URDACT >= 30 mg/g
  alvo = 0 só quando AS DUAS medidas existem e estão normais.
O treino usa só quem tem AS DUAS medidas (`completos`). URDACT e o alvo NUNCA são features.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from regras import calcular_tfg, faixa_tfg

LIMITE_TFG = 60.0
LIMITE_ALBUMINURIA = 30.0   # mg/g
PAD_MINIMA_PLAUSIVEL = 30   # mmHg; abaixo disso (inclui o "zero" do NHANES) vira NaN
IDADE_TETO_NHANES = 80      # NHANES codifica >= 80 como 80

FEATURES_BASAIS = ["idade", "sexo_feminino", "imc", "pas", "pad", "hba1c",
                   "has_diagnosticada", "dm_diagnosticado"]
# Regime com creatinina: a TFG entra DE PROPÓSITO (ver treinar_nhanes.py).
FEATURES_REGIME_CREAT = ["creat_ok", "tfg_c"]
FEATURES = FEATURES_BASAIS + FEATURES_REGIME_CREAT

# Camada sociodemográfica (opcional; vem do DEMO_J via extrair_demo_j.py)
FEATURES_SOCIO = ["escolaridade", "razao_renda_pobreza"]
ROTULOS_ESCOLARIDADE = {1: "< 9ª série", 2: "9ª-11ª série", 3: "ensino médio",
                        4: "superior incompleto", 5: "superior completo"}
CORTES_RENDA = (1.3, 3.5)   # cortes usuais em análises do NHANES (PIR)


# Variáveis clínicas extras de fácil coleta no chat (vêm do extrair_modulos_nhanes.py).
# Medicamentos (IECA/BRA, AINE, iSGLT2) NÃO entram como preditores: num estudo transversal o
# IECA/BRA é prescrito POR CAUSA da albuminúria (confusão por indicação), e o modelo "aprenderia"
# que o remédio aumenta o risco. Eles ficam só para a análise de lacuna terapêutica.
FEATURES_EXTRAS = ["anos_has", "anos_dm", "rcest", "insulina"]
# Substitutos da HbA1c na triagem pelo chat (o paciente sabe há quanto tempo tem DM e se usa insulina)
FEATURES_TRIAGEM_EXTRAS = ["anos_dm", "insulina"]
COLUNAS_ANALISE = ["usa_ieca_bra", "usa_aine_prescrito", "usa_isglt2", "sabe_doenca_renal",
                   "SDMVPSU", "SDMVSTRA"]


# nomes alternativos aceitos nos CSVs extras (ex.: script próprio do grupo)
ALIASES = {"anos_diabetes": "anos_dm", "relacao_cintura_estatura": "rcest",
           "usa_insulina": "insulina", "usa_aine": "usa_aine_prescrito"}


def lista_features(com_socio: bool = False, com_extras: bool | list[str] = False) -> tuple[list[str], list[str]]:
    """Retorna (features_basais, features_completas). com_extras pode ser a lista disponível."""
    extras = (FEATURES_EXTRAS if com_extras is True else list(com_extras) if com_extras else [])
    basais = FEATURES_BASAIS + extras + (FEATURES_SOCIO if com_socio else [])
    return basais, basais + FEATURES_REGIME_CREAT


def grupo_escolaridade(v: float) -> str | None:
    if pd.isna(v):
        return None
    return "ate_fundamental" if v <= 2 else "ensino_medio" if v == 3 else "superior_incompleto_ou_mais"


def grupo_renda(v: float) -> str | None:
    if pd.isna(v):
        return None
    return ("pir_<1.3" if v < CORTES_RENDA[0] else
            "pir_1.3-3.5" if v < CORTES_RENDA[1] else "pir_>=3.5")

TFG_REFERENCIA = 90.0       # tfg_c = 0 equivale a "TFG 90" (e é o valor usado quando creat_ok = 0)
TFG_CLIP = (5.0, 120.0)


def adicionar_features_renais(df: pd.DataFrame, mascara: np.ndarray | None = None) -> pd.DataFrame:
    """
    Cria creat_ok e tfg_c a partir da coluna 'tfg'.
    mascara (bool, opcional): linhas em que a creatinina é ESCONDIDA de propósito (regime sem
    creatinina). Linhas com 'tfg' NaN também ficam com creat_ok = 0.
    """
    df = df.copy()
    tfg = df["tfg"].astype(float)
    if mascara is not None:
        tfg = tfg.where(~np.asarray(mascara, dtype=bool))
    df["creat_ok"] = tfg.notna().astype(int)
    df["tfg_c"] = np.where(tfg.notna(), tfg.clip(*TFG_CLIP) - TFG_REFERENCIA, 0.0)
    return df


def _media_pa(raw: pd.DataFrame, cols: list[str], minimo: float | None = None) -> tuple[pd.Series, int]:
    v = raw[cols].astype(float)
    n_artefatos = 0
    if minimo is not None:
        ruim = v < minimo
        n_artefatos = int(ruim.sum().sum())
        v = v.mask(ruim)
    return v.mean(axis=1), n_artefatos


def montar_dataset(caminho_csv: str, idade_minima: int = 18,
                   caminho_demo: str | None = None) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    """
    Retorna (coorte, completos, info).
      caminho_demo: CSV por SEQN do extrair_modulos_nhanes.py (ou do antigo extrair_demo_j.py).
                    Cria as colunas que existirem: escolaridade/renda e grupos, anos_has,
                    anos_dm, rcest, insulina, medicamentos, sabe_doenca_renal e o desenho amostral.
      coorte    : todos os adultos da coorte HAS/DM, com 'alvo' NaN quando indeterminado.
      completos : só quem tem TFG e URDACT medidas (base de treino/teste).
    """
    raw = pd.read_csv(caminho_csv)
    n_inicial = len(raw)
    raw = raw[(raw["RIDAGEYR"] >= idade_minima) & ((raw["tem_has"] == 1) | (raw["tem_dm"] == 1))]
    raw = raw.drop_duplicates("SEQN").reset_index(drop=True)
    caminhos = [c for c in (caminho_demo.split(",") if caminho_demo else []) if c.strip()]
    seqn_extras = set()
    for caminho in caminhos:      # aceita vários CSVs extras separados por vírgula
        demo = pd.read_csv(caminho.strip()).rename(columns=ALIASES)
        demo = demo.drop(columns=[c for c in demo.columns if c != "SEQN" and c in raw.columns])
        demo["SEQN"] = demo["SEQN"].astype(int)
        seqn_extras |= set(demo["SEQN"])
        raw["SEQN"] = raw["SEQN"].astype(int)
        raw = raw.merge(demo.drop_duplicates("SEQN"), on="SEQN", how="left", validate="1:1")

    pas, _ = _media_pa(raw, ["BPXSY1", "BPXSY2", "BPXSY3"])
    pad, n_pad_artefato = _media_pa(raw, ["BPXDI1", "BPXDI2", "BPXDI3"], PAD_MINIMA_PLAUSIVEL)

    d = pd.DataFrame({
        "seqn": raw["SEQN"].astype(int),
        "peso_amostral": raw["WTMEC2YR"].astype(float),
        "idade": raw["RIDAGEYR"].astype(float),
        "sexo_feminino": (raw["RIAGENDR"] == 2).astype(int),   # NHANES: 1 = masc., 2 = fem.
        "imc": raw["BMXBMI"].astype(float),
        "pas": pas,
        "pad": pad,
        "hba1c": raw["LBXGH"].astype(float),
        "has_diagnosticada": (raw["BPQ020"] == 1).astype(int),
        "dm_diagnosticado": (raw["DIQ010"] == 1).astype(int),
        "tem_has": raw["tem_has"].astype(int),
        "tem_dm": raw["tem_dm"].astype(int),
        "creat": raw["LBXSCR"].astype(float),
        "urdact": raw["URDACT"].astype(float),   # só para o alvo e diagnósticos; nunca é feature
    })
    if caminhos:
        if "DMDEDUC2" in raw:
            d["escolaridade"] = raw["DMDEDUC2"].where(raw["DMDEDUC2"].isin([1, 2, 3, 4, 5])).astype(float)
            d["grupo_escolaridade"] = d["escolaridade"].map(grupo_escolaridade)
        if "INDFMPIR" in raw:
            d["razao_renda_pobreza"] = raw["INDFMPIR"].astype(float).clip(0, 5)
            d["grupo_renda"] = d["razao_renda_pobreza"].map(grupo_renda)
        for c in FEATURES_EXTRAS + COLUNAS_ANALISE:
            if c in raw.columns:
                d[c] = raw[c].astype(float)
        if "rcest" in d:
            d.loc[(d["rcest"] < 0.3) | (d["rcest"] > 1.2), "rcest"] = np.nan   # implausível
    d["tfg"] = [
        calcular_tfg(c, int(i), "F" if f == 1 else "M") if pd.notna(c) else np.nan
        for c, i, f in zip(d["creat"], d["idade"], d["sexo_feminino"])
    ]
    d["faixa_g"] = d["tfg"].map(lambda t: faixa_tfg(t) if pd.notna(t) else None)

    pos_tfg = d["tfg"] < LIMITE_TFG
    pos_alb = d["urdact"] >= LIMITE_ALBUMINURIA
    ambos = d["tfg"].notna() & d["urdact"].notna()
    d["alvo"] = np.where(pos_tfg | pos_alb, 1.0, np.where(ambos, 0.0, np.nan))
    d["alvo_tfg"] = pos_tfg.astype(int)
    d["alvo_alb"] = pos_alb.astype(int)

    completos = d[ambos].reset_index(drop=True)
    completos["alvo"] = completos["alvo"].astype(int)

    alvo_arquivo = raw["target_drc"].astype(int)
    w = completos["peso_amostral"]
    info = {
        "linhas_arquivo": int(n_inicial),
        "coorte_has_dm": int(len(d)),
        "so_has": int(((d.tem_has == 1) & (d.tem_dm == 0)).sum()),
        "so_dm": int(((d.tem_has == 0) & (d.tem_dm == 1)).sum()),
        "has_e_dm": int(((d.tem_has == 1) & (d.tem_dm == 1)).sum()),
        "has_so_por_pa_medida": int(((d.tem_has == 1) & (d.has_diagnosticada == 0)).sum()),
        "dm_so_por_hba1c": int(((d.tem_dm == 1) & (d.dm_diagnosticado == 0)).sum()),
        "completos_tfg_e_urdact": int(len(completos)),
        "positivos_com_uma_medida_ausente": int((d["alvo"].eq(1) & ~ambos).sum()),
        "indeterminados_uma_normal_outra_ausente": int(d["alvo"].isna().sum()),
        "target_drc_do_arquivo_marca_0_em_indeterminados": int((d["alvo"].isna() & alvo_arquivo.eq(0)).sum()),
        "prevalencia_completos": round(float(completos["alvo"].mean()), 3),
        "prevalencia_completos_ponderada_wtmec2yr": round(float(np.average(completos["alvo"], weights=w)), 3),
        "positivos_completos": int(completos["alvo"].sum()),
        "positivos_so_por_tfg": int(((completos.alvo_tfg == 1) & (completos.alvo_alb == 0)).sum()),
        "positivos_so_por_albuminuria": int(((completos.alvo_tfg == 0) & (completos.alvo_alb == 1)).sum()),
        "positivos_pelos_dois": int(((completos.alvo_tfg == 1) & (completos.alvo_alb == 1)).sum()),
        "leituras_pad_artefato_para_nan": n_pad_artefato,
        "idade_no_teto_80": int((d["idade"] >= IDADE_TETO_NHANES).sum()),
    }
    if caminhos:
        extra = {
            "sem_seqn_nos_extras": int((~raw["SEQN"].isin(seqn_extras)).sum()),
            "colunas_extras_encontradas": [c for c in FEATURES_EXTRAS + COLUNAS_ANALISE if c in d],
            "ausentes_nos_completos": {c: int(completos[c].isna().sum())
                                       for c in FEATURES_EXTRAS + FEATURES_SOCIO if c in completos},
        }
        for col, nome in (("grupo_escolaridade", "prevalencia_por_escolaridade"),
                          ("grupo_renda", "prevalencia_por_renda")):
            if col in completos:
                extra[nome] = completos.groupby(col)["alvo"].agg(["size", "mean"]).round(3).to_dict("index")
        info["extras"] = extra
    return d, completos, info


if __name__ == "__main__":
    import json
    import sys
    _, _, info = montar_dataset(sys.argv[1] if len(sys.argv) > 1 else "nhanes_2017_2018_coorte_has_dm.csv",
                                caminho_demo=sys.argv[2] if len(sys.argv) > 2 else None)
    print(json.dumps(info, ensure_ascii=False, indent=2))
