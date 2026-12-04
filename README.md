# AcolheZap

**Cuidado da Atenção Primária pelo WhatsApp, com IA de apoio à decisão e o profissional no centro.**

Projeto da equipe **IAtrogenia** no **1º IA Med Challenge 2026**, Trilha 1 (IA para Atenção Primária e Saúde Digital),
desafio Conecta APS.

> **Protótipo de apoio à decisão clínica com dados 100% sintéticos.** Não substitui avaliação profissional e não
> realiza diagnóstico autônomo. Nenhum dado real de paciente está no código, no repositório ou nas chamadas à IA.

## O problema

Na experiência do PET-Saúde Digital (UFG) no rastreamento de Doença Renal Crônica (DRC) numa Unidade de Saúde da
Família, apareceu um padrão: hipertensos e diabéticos com dificuldade de ir ao posto, creatinina que não é pedida todo
ano, TFG que não é calculada e exames que se perdem. A DRC avança em silêncio.

## A solução

O paciente fala com a UBS pelo **WhatsApp**: conta o que precisa e manda a foto do exame. Do outro lado, a equipe vê
um **painel inspirado no PEC (e-SUS APS)** com a fila já priorizada, os alertas e o resumo pronto para a teleconsulta.
O profissional decide, e o plano volta ao paciente em linguagem simples, pelo mesmo WhatsApp.

A IA foi dividida em três camadas, cada uma com um papel limitado:

| Camada | O que faz | O que **não** faz |
|---|---|---|
| **1. Modelo preditivo** (regressão logística, NHANES 2017-2018) | Estima a faixa de prioridade (baixa, média, alta) a partir de idade, sexo, pressão, HbA1c, IMC e diagnósticos, e mostra os 3 fatores que mais pesaram | Não usa exame não conferido; nunca reduz a prioridade dada pelas regras; não mostra percentual de risco |
| **2. Motor de regras** (código fixo, sem IA) | Calcula a TFG (CKD-EPI 2021), detecta lacuna de rastreio, alertas de medicamentos, critérios de nefrologia e sinais de alarme | Nada aqui depende do LLM |
| **3. LLM** (Gemini, via API) | Organiza a conversa, lê o laudo da foto, redige o plano em linguagem simples | Não decide prioridade, conduta nem alerta; só recebe texto com nome, CPF e telefone mascarados |

Regras de segurança que o sistema garante:

- Sem consentimento (LGPD), nada é registrado.
- Sinal de alarme (dor no peito, falta de ar súbita, sinais neurológicos) bloqueia a teleconsulta na hora e orienta
  UPA/SAMU 192, sem esperar a IA.
- O valor lido da foto só entra no cálculo depois que o profissional confere.
- Nenhuma sugestão chega ao paciente sem o profissional aprovar, editar ou recusar.
- Cada passo fica numa trilha de auditoria com data, hora e verificação de integridade.

### Os três casos da demonstração

| Paciente (fictício) | O que mostra |
|---|---|
| **Dona Maria**, 68 anos, HAS + DM | Pede renovação de receita e manda um exame nunca avaliado. Após a conferência: TFG 28,4 (G4), queda rápida, alertas de metformina e ibuprofeno, sugestão de teleinterconsulta com nefrologia. |
| **Seu João**, 59 anos, HAS + DM | Sem creatinina há 22 meses: rastreio prioritário, exames sugeridos e lembrete. Editar a pressão recalcula a faixa do modelo na hora. |
| **Carlos**, 63 anos, HAS | Relata aperto no peito e falta de ar: bloqueio imediato e orientação de urgência. |

## Rodar localmente

### Pré-requisitos

- **Python 3.12 ou 3.13** (o modelo exige `scikit-learn` 1.9.1)
- **Node.js 20 ou 22**
- Git
- Docker Desktop: **só** para o WhatsApp (opcional)

### 1. API (terminal 1)

Windows (PowerShell):

```powershell
cd backend
py -3.13 -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

macOS / Linux:

```bash
cd backend
python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
cp .env.example .env
.venv/bin/python -m uvicorn app.main:app --port 8000
```

Teste: <http://127.0.0.1:8000/health> deve responder `"status":"ok"`.

### 2. Front (terminal 2)

```bash
cd frontend
npm ci
npm run dev
```

Abra <http://localhost:3000>.

### Gemini (opcional)

Sem chave, tudo funciona em **modo offline**: as regras e o modelo rodam normalmente, o laudo da Dona Maria usa uma
leitura pré-gravada e o plano é montado com frases prontas. Para usar o LLM, preencha `GEMINI_API_KEY` em
`backend/.env` e reinicie a API. As respostas ficam em cache em `backend/data/llm_cache/`.

### Roteiro rápido da demonstração

1. No cabeçalho, clique na **estrela** para começar em branco.
2. **Canal do Paciente:** escolha a Dona Maria, aceite o termo, mande uma mensagem e use o atalho "Foto laudo".
3. **Painel do Profissional:** confira a creatinina, veja a TFG e os alertas, vá em "SOAP & Teleconsulta", aprove a
   sugestão e envie o plano.
4. **Canal do Paciente:** veja o plano e responda "Piorei". O caso volta ao topo da fila.
5. Repita com o Carlos e o atalho "Simular Red Flag".
6. Veja a aba **Auditoria**.

O botão de seta circular recarrega os casos prontos, já no meio da jornada.

### WhatsApp (opcional)

O fluxo também funciona por WhatsApp de verdade, com o [WAHA](https://waha.devlike.pro) rodando no Docker. Veja o
passo a passo e os comandos da equipe em [`backend/README.md`](backend/README.md#whatsapp-opcional-via-waha).

O WAHA não é a API oficial do WhatsApp: serve para o MVP. Numa solução real, a integração seria pela API oficial,
sem mudar o resto da arquitetura.

## Testes

```powershell
cd backend
.venv\Scripts\python -m pytest -q tests ml/test_regras.py
```

Os testes cobrem os critérios de aceite (os três casos de ponta a ponta, consentimento, recálculo, aprovação
obrigatória, auditoria), o modo offline, o mascaramento de dados e o webhook do WhatsApp.

## Estrutura

```text
backend/
├── app/                 API FastAPI: rotas, casos de uso, LLM, mascaramento, auditoria, WhatsApp
├── ml/                  Camadas 1 e 2: modelo treinado (.joblib), regras clínicas e ficha do modelo (MODELO.md)
├── prompts/             Prompts versionados do LLM
├── data/                Casos sintéticos e leitura pré-gravada do laudo
├── tests/               Testes automatizados
└── docker-compose.waha.yml   API + WAHA para o teste com WhatsApp
frontend/                Next.js: Canal do Paciente (estilo WhatsApp) e Painel do Profissional (inspirado no PEC)
deploy/                  Publicação opcional: front na Vercel, API e WAHA num servidor
```

Detalhes técnicos (arquitetura, contrato da API, segurança e limites): [`backend/README.md`](backend/README.md).

## Limites

- Protótipo não validado clinicamente. O modelo foi treinado com dados dos EUA (NHANES) e não foi validado na
  população brasileira.
- A prioridade é um **sinal de investigação**, nunca um diagnóstico: DRC exige confirmação em mais de 3 meses.
- A integração com o PEC/e-SUS e a RNDS é um roteiro futuro, não está implementada. O painel é apenas inspirado no
  PEC e não se apresenta como o sistema oficial.

## Equipe IAtrogenia

Bianca Helena Medeiros Mendes, Kathleen Caroline Barbosa Oliveira, Renato Calebe Mendes de Souza e
Vitor Vitorette Serafim de Pina.
