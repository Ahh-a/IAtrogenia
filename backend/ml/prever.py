"""
Uso do modelo treinado no NHANES: faixa de prioridade, até 3 fatores em linguagem humana e
contrafactuais de controle (PA < 130/80, HbA1c < 7%) para o resumo pré-consulta.

Escolha automática do modelo (arquitetura "dois_modelos"):
  * creatinina informada e TFG < 60  -> faixa ALTA pela regra RG-TFG-001 (o modelo não decide)
  * creatinina informada e TFG >= 60 -> M1: risco de ALBUMINÚRIA (variáveis clínicas + TFG)
  * sem creatinina, HbA1c conhecida  -> M0: risco basal
  * sem creatinina e sem HbA1c       -> M0-triagem: troca HbA1c por anos de DM + insulina
                                        (se o modelo foi treinado com os módulos extras)
A probabilidade fica só em _debug (RN06: a interface mostra faixa, fatores e motivos).
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from dataset_nhanes import ROTULOS_ESCOLARIDADE, TFG_REFERENCIA
from regras import LIMITE_TFG, calcular_tfg, faixa_tfg

ARQUIVO_MODELO = str(Path(__file__).resolve().parent / "modelo_risco_nhanes.joblib")
PESO_MIN_FATOR = 0.10            # contribuições menores que isso não aparecem como "fator"
META_PAS, META_PAD, META_HBA1C = 129.0, 79.0, 6.9

_ROTULOS = {
    "idade": lambda v: f"idade ({v:.0f} anos)",
    "sexo_feminino": lambda v: "sexo feminino" if v >= 0.5 else "sexo masculino",
    "imc": lambda v: f"IMC {v:.1f}",
    "pas": lambda v: f"pressão sistólica {v:.0f} mmHg",
    "pad": lambda v: f"pressão diastólica {v:.0f} mmHg",
    "hba1c": lambda v: f"HbA1c {v:.1f}%",
    "has_diagnosticada": lambda v: "hipertensão diagnosticada" if v >= 0.5 else "sem diagnóstico de hipertensão",
    "dm_diagnosticado": lambda v: "diabetes diagnosticado" if v >= 0.5 else "sem diagnóstico de diabetes",
    "anos_dm": lambda v: f"diabetes há {v:.0f} anos",
    "anos_has": lambda v: f"hipertensão há {v:.0f} anos",
    "insulina": lambda v: "uso de insulina" if v >= 0.5 else "sem insulina",
    "rcest": lambda v: f"relação cintura-estatura {v:.2f}",
    "escolaridade": lambda v: f"escolaridade: {ROTULOS_ESCOLARIDADE.get(int(round(v)), '?')}",
    "razao_renda_pobreza": lambda v: f"renda familiar de {v:.1f}x a linha de pobreza",
    "tfg_c": lambda v: f"TFG {v + TFG_REFERENCIA:.0f} mL/min/1,73 m² (faixa {faixa_tfg(v + TFG_REFERENCIA)})",
}
_NUNCA_EXPLICAR = {"creat_ok"}
AVISO_CONTRAFACTUAL = ("Estimativa por associação num estudo transversal (NHANES), não efeito causal "
                       "do tratamento. Use como apoio à conversa com o paciente, não como promessa.")


@lru_cache(maxsize=2)
def _carregar(caminho: str = ARQUIVO_MODELO) -> dict:
    import warnings

    import sklearn
    m = joblib.load(caminho)
    v = m.get("sklearn_versao")
    if v and v != sklearn.__version__:
        warnings.warn(f"Modelo salvo com scikit-learn {v}, ambiente com {sklearn.__version__}. "
                      "Regere com: python treinar_nhanes.py --demo <extras> (ou fixe a versão).")
    return m


def _faixa(p: float, lim) -> str:
    return "BAIXA" if p < lim[0] else "MEDIA" if p < lim[1] else "ALTA"


def _escolher(m: dict, paciente: dict, tfg: float | None):
    """Retorna (nome_regime, pipeline, features, limiares) ou None quando a regra decide."""
    if m.get("arquitetura") != "dois_modelos":                     # compatibilidade com v1
        nome = "com_creatinina" if tfg is not None else "sem_creatinina"
        return nome, m["pipeline"], m["features"], m["limiares"][nome]
    if tfg is not None:
        if tfg < LIMITE_TFG:
            return None
        return "com_creatinina", m["m1"], m["f1"], m["limiares"]["com_creatinina"]
    sem_hba1c = paciente.get("hba1c") is None or pd.isna(paciente.get("hba1c"))
    if sem_hba1c and "m0_triagem" in m:
        return "sem_creatinina_sem_hba1c", m["m0_triagem"], m["f0_triagem"], m["limiares"]["sem_creatinina_sem_hba1c"]
    return "sem_creatinina", m["m0"], m["f0"], m["limiares"]["sem_creatinina"]


def _linha(paciente: dict, feats: list[str], tfg: float | None) -> pd.DataFrame:
    dados = {f: paciente.get(f, np.nan) for f in feats}
    if "tfg_c" in feats:
        dados["tfg_c"] = (min(max(tfg, 5.0), 120.0) - TFG_REFERENCIA) if tfg is not None else 0.0
    if "creat_ok" in feats:
        dados["creat_ok"] = int(tfg is not None)
    return pd.DataFrame([{f: (np.nan if dados[f] is None else dados[f]) for f in feats}])


def _contrafactuais(pipe, feats, x: pd.DataFrame, lim, p: float, paciente: dict) -> list[dict]:
    cenarios = []
    pas, pad = x.iloc[0].get("pas"), x.iloc[0].get("pad")
    if ("pas" in feats and pd.notna(pas) and pas > META_PAS + 1) or \
       ("pad" in feats and pd.notna(pad) and pad > META_PAD + 1):
        cenarios.append(("PA controlada (< 130/80 mmHg)",
                         {"pas": min(pas, META_PAS) if pd.notna(pas) else pas,
                          "pad": min(pad, META_PAD) if pd.notna(pad) else pad}))
    h = x.iloc[0].get("hba1c") if "hba1c" in feats else np.nan
    if pd.notna(h) and h > META_HBA1C + 0.05 and paciente.get("dm_diagnosticado"):
        cenarios.append(("HbA1c < 7%", {"hba1c": META_HBA1C}))
    if len(cenarios) == 2:
        cenarios.append(("PA e HbA1c controladas", {**cenarios[0][1], **cenarios[1][1]}))
    out = []
    for nome, mudancas in cenarios:
        xc = x.copy()
        for k, v in mudancas.items():
            xc[k] = v
        pc = float(pipe.predict_proba(xc)[:, 1][0])
        out.append({
            "cenario": nome,
            "faixa_atual": _faixa(p, lim), "faixa_no_cenario": _faixa(pc, lim),
            "reducao_relativa_risco": round(1 - pc / p, 2) if p > 0 else 0.0,
            "_debug": {"p_atual": round(p, 3), "p_cenario": round(pc, 3)},
        })
    return out


def _explicar(pipe, feats, x: pd.DataFrame, top: int) -> tuple[list[dict], list[str]]:
    z = pipe.named_steps["scaler"].transform(pipe.named_steps["imputer"].transform(x))[0]
    contrib = pipe.named_steps["lr"].coef_[0] * z
    ausentes = sorted(f for f in feats if f not in ("tfg_c", "creat_ok") and pd.isna(x.iloc[0][f]))
    candidatos = sorted(((c, f) for c, f in zip(contrib, feats)
                         if c >= PESO_MIN_FATOR and f not in ausentes and f not in _NUNCA_EXPLICAR),
                        reverse=True)
    fatores = [{"variavel": f, "texto": _ROTULOS.get(f, lambda v, f=f: f)(float(x.iloc[0][f])),
                "peso": round(float(c), 2)} for c, f in candidatos[:top]]
    return fatores, ausentes


def prever_faixa(paciente: dict, creatinina: float | None = None,
                 caminho_modelo: str = ARQUIVO_MODELO, top: int = 3) -> dict:
    """
    paciente: idade, sexo_feminino, imc, pas, pad, hba1c, has_diagnosticada, dm_diagnosticado
              (+ anos_dm, insulina para a triagem sem HbA1c). Ausentes são imputados pela mediana.
    creatinina: mg/dL do exame DENTRO do prazo e CONFERIDO pelo profissional, ou None.
    """
    m = _carregar(caminho_modelo)
    tfg = None
    if creatinina is not None:
        tfg = calcular_tfg(creatinina, int(paciente["idade"]), "F" if paciente.get("sexo_feminino") else "M")

    escolha = _escolher(m, paciente, tfg)
    if escolha is None:
        # TFG < 60: a regra decide a faixa (ALTA). Os fatores clínicos vêm do modelo basal (M0),
        # para o profissional ver o que, além da TFG, pesa no perfil do paciente.
        tfg_fator = {"variavel": "tfg_c", "texto": _ROTULOS["tfg_c"](tfg - TFG_REFERENCIA), "peso": None}
        fatores, ausentes, cf = [tfg_fator], [], []
        if m.get("arquitetura") == "dois_modelos":
            sem_hba1c = paciente.get("hba1c") is None or pd.isna(paciente.get("hba1c"))
            pipe0, f0, lim0 = ((m["m0_triagem"], m["f0_triagem"], m["limiares"]["sem_creatinina_sem_hba1c"])
                               if sem_hba1c and "m0_triagem" in m else
                               (m["m0"], m["f0"], m["limiares"]["sem_creatinina"]))
            x0 = _linha(paciente, f0, None)
            p0 = float(pipe0.predict_proba(x0)[:, 1][0])
            f_clin, ausentes = _explicar(pipe0, f0, x0, top)
            fatores += f_clin
            cf = _contrafactuais(pipe0, f0, x0, lim0, p0, paciente)
        return {
            "faixa": "ALTA", "regime": "regra_tfg_menor_60", "tfg": tfg, "fatores": fatores,
            "contrafactuais": cf, "aviso_contrafactuais": AVISO_CONTRAFACTUAL, "dados_ausentes": ausentes,
            "versao_modelo": m.get("versao"), "_debug": {"probabilidade": None},
        }
    nome, pipe, feats, lim = escolha
    x = _linha(paciente, feats, tfg)
    p = float(pipe.predict_proba(x)[:, 1][0])
    fatores, ausentes = _explicar(pipe, feats, x, top)

    return {
        "faixa": _faixa(p, lim),
        "regime": nome,
        "tfg": tfg,
        "fatores": fatores,
        "contrafactuais": _contrafactuais(pipe, feats, x, lim, p, paciente),
        "aviso_contrafactuais": AVISO_CONTRAFACTUAL,
        "dados_ausentes": ausentes,
        "versao_modelo": m.get("versao"),
        "_debug": {"probabilidade": round(p, 3), "limiares": tuple(lim)},
    }
