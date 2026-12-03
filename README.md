# Conecta APS — Equipe IAtrogenia

> **Aviso importante:** Protótipo de apoio à decisão clínica desenvolvido com **dados 100% sintéticos** para o **1º IA Med Challenge 2026 (Trilha 1 — IA para Atenção Primária e Saúde Digital)**. Não substitui avaliação profissional e não realiza diagnóstico autônomo.

## Visão Geral
Plataforma web que integra telemedicina e inteligência artificial em **três camadas** para apoiar equipes da Atenção Primária à Saúde (APS) no rastreamento de risco de Doença Renal Crônica (DRC) em pacientes com hipertensão e diabetes, organização da fila de teleatendimento e acompanhamento pós-consulta:

1. **Camada 1 — Modelo Preditivo (ML tabular):** estima faixa de prioridade (alta/média/baixa) e exibe os 3 fatores de maior peso, sem usar creatinina/TFG como entrada.
2. **Camada 2 — Motor de Regras Determinístico (sem IA):** cálculo exato de TFG (CKD-EPI 2021), detecção de lacuna de rastreio (> 12 meses) e bloqueio de urgência por sinais de alarme (com precedência absoluta).
3. **Camada 3 — LLM (API com mascaramento PII e cache offline):** conversa com o paciente, extração estruturada de texto e foto de exame (com confirmação humana), geração de resumo SOAP rastreável e tradução do plano pós-consulta para linguagem simples.

## Stack
- **Back-end:** Python, FastAPI, scikit-learn, SQLite/JSON
- **Front-end:** Next.js (React)

## Estrutura de Pastas

```text
IAtrogenia/
├── backend/
│   ├── app/          # API FastAPI, schemas, motor de regras, ML, LLM, PII e auditoria
│   ├── ml/           # Script de treino e modelo serializado (.joblib)
│   ├── prompts/      # Prompts versionados para auditoria da banca (RNF07)
│   ├── data/         # Casos fictícios, cache offline da demo e laudos sintéticos
│   └── tests/        # Testes unitários e bateria de casos sintéticos
├── frontend/         # App Next.js (Canal do Paciente + Painel do Profissional)
└── docs/             # Requisitos, roteiro do pitch e resumo executivo
```

## Fluxo de Trabalho (Branches)
Para evitar conflitos durante o hackathon, cada frente trabalha na sua branch e abre PR para `main`:
- `feat/ml-rules` — Modelo preditivo + motor de regras determinístico
- `feat/backend-llm` — API FastAPI, integração LLM, mascaramento PII, auditoria e cache
- `feat/frontend` — App Next.js (Tela do Paciente + Painel do Profissional)
- `docs/clinica-pitch` — Casos sintéticos, laudo fictício, resumo executivo e slides
