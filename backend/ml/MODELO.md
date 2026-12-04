# Ficha do modelo: priorização de rastreio de DRC na APS (v2)

> **Nota desta versão:** o modelo `M0-triagem` (sem HbA1c) descrito abaixo não está no `modelo_risco_nhanes.joblib` publicado. Sem HbA1c, o sistema usa o modelo basal (M0) com o valor ausente imputado pela mediana; no caso do Seu João, a faixa continua MÉDIA.

**Versão:** `nhanes-2017-2018-v2` · **Regras:** `regras-2026-12-04` · **Status:** protótipo, não validado clinicamente nem em população brasileira.

## 1. Para que serve (e para que não serve)

O modelo **ordena a fila** de hipertensos e diabéticos da UBS por chance de ter sinal de DRC (TFG < 60 ou RAC ≥ 30 mg/g). Ele **não decide quem faz exame**. As diretrizes indicam creatinina e RAC anuais para todo hipertenso e diabético, e a curva de decisão confirma isso: com limiar baixo, "rastrear todos" e "usar o modelo" empatam. O modelo agrega valor quando a capacidade é limitada, isto é, para decidir quem chamar primeiro na busca ativa e quem tem RAC prioritária.

| Situação do paciente | Quem decide | Saída |
|---|---|---|
| Sinal de alarme | Regra RG-ALM-001 | URGENTE (UPA/SAMU) |
| Creatinina conferida, TFG < 60 | Regra RG-TFG-001 | ALTA + sugestão de nefrologia |
| Creatinina conferida, TFG ≥ 60 | **M1**: risco de albuminúria | BAIXA/MÉDIA/ALTA (ALTA = RAC prioritária) |
| Sem creatinina (ou vencida), HbA1c conhecida | **M0**: risco basal | MÉDIA/ALTA (a lacuna já impõe o piso MÉDIA; ALTA = busca ativa prioritária) |
| Sem creatinina, HbA1c desconhecida (chat) | **M0-triagem**: anos de DM + insulina no lugar da HbA1c | idem |

Em todas as situações: a creatinina lida da foto só entra depois de conferida pelo profissional; o modelo nunca reduz a prioridade de uma regra; e a saída é sempre sugestão.

## 2. Dados

- **Fonte:** NHANES 2017–2018, adultos com HAS (diagnóstico referido ou PA ≥ 140/90) ou DM (diagnóstico referido ou HbA1c ≥ 6,5%), num total de 2.734 pessoas. O treino usa as **2.516 com TFG e RAC medidas**.
- **Desfecho:** TFG < 60 (CKD-EPI 2021) **ou** RAC ≥ 30 mg/g, em **medida única**. É um *sinal de investigação*, não um diagnóstico KDIGO, que exige persistência por mais de 3 meses.
- **Correções aplicadas ao CSV de origem:** o `target_drc` original marcava como negativas 147 pessoas com exame ausente; a PAD = 0 (66 leituras) virou ausente; e as features usam o diagnóstico *referido*, não `tem_has`/`tem_dm`, que dependem da própria PA e da HbA1c.
- **Variáveis:** idade, sexo, IMC, PAS, PAD, HbA1c, HAS diagnosticada e DM diagnosticado. M1 acrescenta a TFG; M0-triagem troca a HbA1c por anos de DM e insulina.
- **Excluídas de propósito:**
  - raça/cor;
  - IECA/BRA, que é prescrito *por causa* da albuminúria (confusão por indicação);
  - AINE;
  - escolaridade e renda, que não trouxeram ganho (+0,005 [−0,002; 0,011]) e não têm equivalente direto no e-SUS.

## 3. Validação

**Método:** validação cruzada estratificada repetida e **aninhada** (5 folds × 10 repetições); os limiares das faixas são escolhidos dentro do treino de cada fold.

| Modelo | AUC (IC 95%) | Calibração: intercepto / inclinação | Brier (referência*) |
|---|---|---|---|
| M0 sem creatinina | **0,728** (0,707–0,749) | 0,00 / 0,96 | 0,180 (0,210) |
| M1 com creatinina, TFG ≥ 60 | **0,713** (0,686–0,741) | 0,00 / 0,94 | 0,132 (0,148) |
| M0-triagem sem HbA1c | **0,724** (0,702–0,746) | 0,00 / 0,96 | 0,179 (0,210) |
| Sistema regra + M1, com creatinina | 0,852 | – | – |

\* Brier de referência = o de prever a prevalência para todos.

Na escala de 0 a 1, o intercepto ideal é 0 e a inclinação ideal é 1. A variação da AUC entre as repetições foi de ±0,003.

**Por que dois modelos:** a v1 usava um modelo único com metade da creatinina mascarada no treino. No grupo com TFG ≥ 60 ela superestimava o risco em 28% (inclinação 0,45, AUC 0,65). A v2 treina cada modelo só na população em que ele será usado.

**Faixas, sem creatinina (M0):**

| Faixa | Fração dos pacientes | Positivos na faixa |
|---|---|---|
| BAIXA | 25% | 12% |
| MÉDIA | 58% | 29% |
| ALTA | 17% | 60% |

A sensibilidade de MÉDIA + ALTA é de 90%.

**Equidade:**
- **Sexo:** AUC e calibração iguais nos dois sexos.
- **Idade:** o ponto fraco está nos **pacientes com menos de 60 anos**. Sem creatinina, 39% dos positivos dessa faixa caem em BAIXA (contra 0,3% nos de 60 ou mais), porque neles a DRC costuma ser só albuminúria.
- **Mitigação já implementada:**
  - a regra de lacuna eleva para MÉDIA todo paciente sem creatinina no prazo;
  - a regra RG-RAC-001 sugere RAC para todos, independentemente da faixa do modelo.

## 4. Epidemiologia (ponderada pelo `WTMEC2YR`, EUA)

Domínio: adultos com HAS ou DM, cerca de 98 milhões de pessoas.

| Indicador | Estimativa | IC 95%† |
|---|---|---|
| Sinal de DRC | **24,5%** | 22,1–27,0 |
| Sinal de DRC, só HAS | 18,3% | – |
| Sinal de DRC, com DM | 37,7% | – |
| Sinal de DRC, 60 anos ou mais | 33,7% | – |
| **Positivos detectáveis só pela RAC** (creatinina normal) | **54%** | 49–60 |
| **Albuminúria sem IECA/BRA** (lacuna terapêutica) | **45%** | 39–52 |
| AINE prescrito entre os positivos | 6% | – |

† Os IC estão em modo **aproximado**: falta o desenho amostral (`SDMVPSU`/`SDMVSTRA` do DEMO_J). Rode `extrair_modulos_nhanes.py`, que traz o desenho e o `KIQ022`; a estimativa de **DRC oculta** (quem tem sinal de DRC e nunca foi informado) também depende disso.

## 5. Contrafactuais (PA < 130/80, HbA1c < 7%)

O sistema recalcula o risco com a PA e/ou a HbA1c na meta e mostra a mudança de faixa e a redução relativa. **É uma associação num estudo transversal, não o efeito causal do tratamento**, e esse aviso acompanha a saída. Use como apoio à decisão compartilhada, nunca como promessa ao paciente.

## 6. Limitações

1. **População:** dados dos EUA. Antes de qualquer uso real é preciso validação externa e recalibração do intercepto, por exemplo na PNS laboratorial (creatinina, só para a parte da TFG).
2. **Desfecho:** medida única, que superestima a DRC confirmada.
3. **Dados ausentes:** a análise usa casos completos.
4. **Variáveis:** HbA1c e PA vêm de exame e aferição padronizados. No chat são autorreferidas, o que tende a reduzir a AUC.
5. **Limiares:** sensibilidade ≥ 90% para sair de BAIXA, e VPP ≥ 60% (sem creatinina) ou ≥ 40% (com creatinina) para ALTA. São propostas e **precisam ser validadas pela equipe clínica**.

## 7. Regras determinísticas (Camada 2) e casos validados

| Regra | Gatilho | Efeito |
|---|---|---|
| RG-ALM-001 | Red flags cardiovasculares, respiratórias, neurológicas e renais/metabólicas graves | URGENTE, bloqueio da teleconsulta, orientação UPA/SAMU 192, código `RED_FLAG_*` |
| RG-ALM-001 (escopo) | Troca de dose, prescrição de controlado, renovação de receita | Revisão profissional, sem renovação automática |
| RG-TFG-001 | TFG < 60 (CKD-EPI 2021, sem raça) | Piso ALTA, investigar e repetir em 3 meses |
| RG-NEF-001 | TFG < 30, queda > 5 mL/min/ano, RAC ≥ 300 ou K ≥ 5,5; cronicidade por 2 TFG < 60 com mais de 3 meses de intervalo | Sugere teleinterconsulta/regulação com nefrologia |
| RG-MED-001 | Metformina com TFG < 30 (contraindicada) ou 30–44 (ajustar); AINE em HAS/DM; K ≥ 5,5 com IECA/BRA | Alerta para avaliação médica |
| RG-LAC-001 | HAS/DM sem creatinina há mais de 12 meses | Piso MÉDIA + rastreio anual (creatinina, K, perfil lipídico, HbA1c, MRPA) |
| RG-RAC-001 | HAS/DM sem RAC há mais de 12 meses, ou RAC ≥ 30 | Sugere RAC (prioritária se ALTA ou TFG < 60) |

A CKD-EPI 2021 confere com os valores do documento clínico: 28,4 (G4), 37,7 (G3b) e 86,7 (G2).

**Casos validados (`demo_casos.py`):**
- **Dona Maria:** antes da conferência, ALTA pelo modelo, com a creatinina pendente. Depois da conferência:
  - TFG 28,4 (G4), cronicidade e progressão de 13 mL/min/ano;
  - nefrologia sugerida;
  - alertas de metformina e ibuprofeno;
  - sem renovação automática da receita.
- **Seu João:** lacuna de rastreio e exames do rastreio anual, com lembrete em 15 dias. O modelo (triagem sem HbA1c) dá **MÉDIA**: risco estimado de cerca de 41%, contra 30% na coorte e 45% necessários para ALTA. A prioridade final MÉDIA vem da regra de lacuna.
- **Carlos:** URGENTE, código `RED_FLAG_SINDROME_CORONARIANA_DISPNEIA` e aviso à equipe.

## 8. Integração (time do backend)

```python
from servico_priorizacao import router, priorizar, EntradaPriorizacao, resumo_para_llm
app.include_router(router)      # POST /priorizar · GET /priorizar/versao
```

- **Entrada:** pseudônimo e dados clínicos estruturados; a creatinina vai com `creatinina_conferida`.
- **Saída:** prioridade, fluxo, motivos, fatores, contrafactuais, sugestões de exame, pendências, avisos e bloco de `auditoria` (versão, hash da entrada, regras acionadas, probabilidade). A probabilidade fica fora da interface.
- **LLM do SOAP:** `resumo_para_llm(saida)` gera o bloco para o prompt. O LLM redige o texto, mas não altera prioridade, fluxo nem alertas.
- **Para regerar tudo:** `py rodar_pipeline.py`. O guia completo para backend e frontend está no `README.md`.
