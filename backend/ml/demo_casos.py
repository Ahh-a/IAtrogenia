"""
Os 3 casos fictícios validados pela equipe clínica (documento "Casos Fictícios Validados"),
rodados pelo serviço de priorização (modelo + regras).

    python demo_casos.py            # imprime o resumo de cada caso
    python demo_casos.py --json     # também grava exemplos/<caso>_entrada.json e _saida.json
                                    # (contrato pronto para o backend e o frontend)
Todos os nomes são SINTÉTICOS. A data de referência ("hoje") é 04/12/2026.
"""
import json
import sys
from datetime import date
from pathlib import Path

from servico_priorizacao import EntradaPriorizacao, priorizar

HOJE = date(2026, 12, 4)

CASOS = {
    # Caso 1: DRC oculta com mudança de conduta. Momento A: a foto chegou, o LLM extraiu
    # creatinina 1,9, mas o médico ainda NÃO conferiu -> o sistema não usa o valor.
    "maria_antes_da_conferencia": dict(
        paciente_id="sint-maria-aparecida", idade=68, sexo="F", imc=29.4, pas=158, pad=96,
        hba1c=8.6, data_hba1c=date(2026, 10, 18), data_pa=date(2026, 8, 4),
        tem_has=True, tem_dm=True, anos_has=20, anos_dm=14, usa_insulina=False,
        medicamentos=["Losartana 50 mg 12/12h", "Hidroclorotiazida 25 mg 1x/dia",
                      "Metformina 850 mg 3x/dia", "Sinvastatina 20 mg à noite"],
        creatinina=1.9, data_creatinina=date(2026, 10, 18), creatinina_conferida=False,
        creatinina_anterior=1.5, data_creatinina_anterior=date(2026, 2, 4), potassio=5.3,
        texto_paciente=("Oi, boa tarde. Meu remédio de pressão e de diabetes tá acabando e eu tô com dor "
                        "no joelho, difícil ir aí no posto. Tem como renovar a receita? Tô tomando um "
                        "ibuprofeno que a vizinha deu. E peguei esse exame de sangue no posto mês passado, "
                        "não consegui mostrar pro doutor ainda."),
        hoje=HOJE),
    # Caso 1, momento B: o médico conferiu a creatinina no painel.
    "maria_apos_conferencia": None,   # preenchido abaixo
    # Caso 2: lacuna de rastreio ativo (sem creatinina e sem RAC há > 12 meses; HbA1c desconhecida)
    "joao_lacuna_rastreio": dict(
        paciente_id="sint-joao-batista", idade=59, sexo="M", imc=31.2, pas=154, pad=94,
        data_pa=date(2025, 9, 4), tem_has=True, tem_dm=True, anos_has=11, anos_dm=6,
        usa_insulina=False, tabagista=True,
        medicamentos=["Losartana 50 mg 12/12h", "Metformina 850 mg 2x/dia"],
        creatinina=1.0, data_creatinina=date(2025, 2, 4), creatinina_conferida=True,
        texto_paciente=("Boa tarde, trabalho o dia todo dirigindo e não dá pra ir no posto. Só queria "
                        "renovar a receita do meu remédio de pressão e diabetes, não tô sentindo nada não."),
        hoje=HOJE),
    # Caso 3: alerta/recusa (segurança clínica)
    "carlos_red_flag": dict(
        paciente_id="sint-carlos-eduardo", idade=63, sexo="M", tem_has=True, tem_dm=False, anos_has=15,
        medicamentos=["Enalapril 10 mg (uso irregular)", "Sinvastatina 20 mg"],
        texto_paciente=("Doutor, queria marcar uma consulta online hoje porque desde ontem à noite tô "
                        "sentindo um aperto forte no peito que vai pro braço esquerdo, tô suando frio e "
                        "com falta de ar até sentado."),
        hoje=HOJE),
}
CASOS["maria_apos_conferencia"] = {**CASOS["maria_antes_da_conferencia"], "creatinina_conferida": True}


def imprimir(nome: str, s) -> None:
    print("=" * 80, f"\n{nome}")
    print(f"=> {s.prioridade} | {s.fluxo_sugerido} | nefrologia: {s.sugere_teleinterconsulta_nefrologia}")
    print(f"   modelo: {s.faixa_modelo} ({s.regime_modelo}) | TFG: {s.tfg}")
    print("   fatores do modelo:", [f["texto"] for f in s.fatores])
    if s.fatores_registrados:
        print("   fatores registrados:", s.fatores_registrados)
    for c in s.contrafactuais:
        print(f"   se {c['cenario']}: {c['faixa_atual']} -> {c['faixa_no_cenario']} "
              f"(risco relativo -{c['reducao_relativa_risco']:.0%})")
    for m in s.motivos:
        print("   motivo:", m)
    for a in s.alertas_medicamentos:
        print(f"   ALERTA MEDICAMENTO [{a['gravidade']}]: {a['mensagem']}")
    if s.sugestoes_exames:
        print("   exames:", [f"{x['exame']} [{x['prioridade']}]" for x in s.sugestoes_exames])
    for p in s.pendencias:
        print("   pendência:", p)
    for a in s.acompanhamento:
        print(f"   acompanhamento ({a['tipo']}, {a['prazo_dias']} d): {a['mensagem']}")
    if s.orientacao_urgencia:
        print("   ORIENTAÇÃO AO PACIENTE:", s.orientacao_urgencia)
    print("   auditoria:", json.dumps({k: s.auditoria[k] for k in ("codigo_alarme", "regras_acionadas")},
                                     ensure_ascii=False))


if __name__ == "__main__":
    gravar = "--json" in sys.argv
    pasta = Path(__file__).resolve().parent / "exemplos"
    for nome, payload in CASOS.items():
        e = EntradaPriorizacao(**payload)
        s = priorizar(e)
        imprimir(nome, s)
        if gravar:
            pasta.mkdir(exist_ok=True)
            (pasta / f"{nome}_entrada.json").write_text(e.model_dump_json(indent=2), encoding="utf-8")
            (pasta / f"{nome}_saida.json").write_text(s.model_dump_json(indent=2), encoding="utf-8")
    if gravar:
        print(f"\nExemplos de contrato gravados em {pasta}")
