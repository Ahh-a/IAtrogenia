# AcolheZap · Back-end

API FastAPI que liga o canal do paciente (web e WhatsApp) e o painel do profissional às três camadas de IA.
**Protótipo com dados sintéticos. Não realiza diagnóstico.**

Para instalar e rodar, veja o [README principal](../README.md#rodar-localmente).
Documentação interativa da API: <http://127.0.0.1:8000/docs>.

## Arquitetura

Monólito modular, com dependências apontando para dentro. Um processo só, sem fila nem banco externo.

```
 Front (Next.js) ──REST──► api/ ─────┐
 WhatsApp ─► WAHA ─webhook─► channels/ ─┤
                                     ▼
                            services/care.py ──► engine.py ──► ml/  (Camadas 1 e 2)
                                     │      └──► llm_service.py ──► Gemini  (Camada 3)
                                     ▼                 ▲
                                storage.py         privacy.py (mascara antes de sair)
                          (SQLite + auditoria)
```

| Garantia | Onde |
|---|---|
| Sinal de alarme precede tudo e não depende do LLM | `services/care.py` + `ml/regras.py` |
| O LLM só acrescenta sinais; nunca decide prioridade ou conduta | `llm_service.py` |
| Foto não conferida não calcula TFG nem apaga alerta do prontuário | `engine.py` |
| Nada de plano sem aprovação ou edição; dado novo invalida a aprovação | `services/care.py` |
| SOAP montado por código, cada frase com origem | `services/case_view.py` |
| Probabilidade fica só no log de auditoria | `storage.py` |

## Contrato para o front

As respostas de paciente seguem `PatientCase` (`frontend/src/lib/types.ts`) e trazem a mais o campo
`avaliacao` (formato `EvaluationResult`, acrescido de `motivos`, `fatoresRegistrados`, `pendencias`, `avisos`).
O front não calcula nada: `lib/clinicalEngine.ts` e `lib/mockData.ts` foram removidos.

| Método e rota | Corpo | Devolve |
|---|---|---|
| `GET /health` | | status, versões, `llm` online/offline, `whatsapp` |
| `GET /api/patients` | | fila ordenada |
| `GET /api/patients/{id}` | | paciente |
| `POST /api/patients/{id}/consent` | `{accept: true \| false \| null}` | paciente |
| `POST /api/patients/{id}/messages` | `{text}` | paciente |
| `POST /api/patients/{id}/exams` | multipart `file` | paciente |
| `POST /api/patients/{id}/exams/confirm` | `{creatinina, data_exame?}` | paciente |
| `PATCH /api/patients/{id}/clinical-data` | campos alterados (`hba1c: null` apaga) | paciente |
| `POST /api/patients/{id}/decision` | `{action, conduct_text?}` | paciente |
| `POST /api/patients/{id}/plan/preview` | | rascunho do plano para revisão |
| `POST /api/patients/{id}/finalize` | `{plano?}` | paciente |
| `POST /api/patients/{id}/check-in` | `{status, note?}` | paciente |
| `GET /api/audit`, `GET /api/audit/verify` | | eventos; integridade da cadeia |
| `POST /api/demo/reset?blank=true` | | recomeça (com `blank`, sem consentimento nem mensagens) |

Pontos de atenção no contrato:
- `mesesSemCreatinina` pode ser `null` (paciente sem creatinina registrada).
- `examePendente.creatininaExtraida` pode ser `null` (foto ilegível): o profissional digita.
- Recusar a sugestão zera `condutaEditada`; para enviar o plano, o profissional precisa registrar a própria conduta.
- Erros vêm como `{detail}`: 403 sem consentimento, 409 ação não permitida, 422 dado inválido.

## LLM e modo offline

Ordem de cada chamada: cache local → Gemini → resposta pré-gravada → regra local.
A auditoria informa qual foi usada.

- `data/demo_fixtures.json` tem **uma** resposta, para o laudo da Dona Maria. Ela foi **transcrita à mão** da
  imagem, não é saída de LLM. Digam isso à banca se perguntarem.
- Sem chave, mensagens não são resumidas pelo LLM (o SOAP cita a fala do paciente). O plano usa frases
  prontas quando a sugestão é aprovada; quando o profissional escreve a conduta, ela é repetida para ele revisar.
- Antes da apresentação, com a chave preenchida, rodem os três casos uma vez: as respostas reais ficam em
  `data/llm_cache/` e a demo passa a funcionar sem internet.

## WhatsApp (opcional, via WAHA)

A tela web é o caminho principal da demo. O WhatsApp precisa de internet, de Docker e de um número ativo.

O `docker-compose.waha.yml` sobe **a API e o WAHA juntos**, na mesma rede interna do Docker: o WAHA entrega as
mensagens direto à API, e as portas ficam presas a `127.0.0.1`. Nesse modo, a API roda no Docker; não rode o
uvicorn ao mesmo tempo (os dois usam a porta 8000). O front continua com `npm run dev`.

1. Instale o Docker Desktop e deixe-o aberto (em Settings → General, marque a opção de iniciar com o Windows).
2. No `backend/.env`:
   - `WAHA_API_KEY`, `WAHA_HMAC_KEY` e `WAHA_DASHBOARD_PASSWORD`: gere valores aleatórios
     (`python -c "import secrets; print(secrets.token_hex(32))"`);
   - `WAHA_DEMO_CHATS`: os celulares da equipe que farão papel de paciente (ver abaixo).
3. Na pasta `backend/`: `docker compose -f docker-compose.waha.yml up -d --build`
4. Em <http://localhost:3001/dashboard> (usuário `admin`, senha `WAHA_DASHBOARD_PASSWORD`), inicie a sessão
   `default` e leia o QR code com o **número da UBS**: um chip de teste que **não** está em `WAHA_DEMO_CHATS`
   (o sistema ignora mensagens enviadas pelo próprio número conectado). A sessão fica salva no Docker.
5. No painel, use o reinício em branco (estrela) e mande "oi" de um celular cadastrado.

Depois de mudar o `.env`: `docker compose -f docker-compose.waha.yml up -d --force-recreate api`.
Logs: `docker compose -f docker-compose.waha.yml logs -f api waha`.

### Celulares da equipe e comandos

`WAHA_DEMO_CHATS` aceita o número em qualquer formato (com ou sem 55, com ou sem o 9):
`WAHA_DEMO_CHATS=62999990000=dona-maria,62999990001=seu-joao,62999990002=caso-urgencia`.
Cada número começa num paciente fictício e pode trocar pelo próprio WhatsApp:

| Mensagem no WhatsApp | Efeito |
|---|---|
| `/caso maria`, `/caso joao`, `/caso carlos` | passa a falar como esse paciente fictício |
| `/caso` ou `/ajuda` | mostra o paciente ativo e os comandos |
| `SIM` / `NÃO` | aceita ou recusa o consentimento |
| `1` / `2` | check-in depois do plano (bem / piorou) |

O plano enviado pelo painel chega no celular que falou por último como aquele paciente. Números fora da lista são
ignorados e o telefone não é gravado no banco nem na auditoria.

Já testado com o WAHA real (versão gratuita 2026.11): sessão, chave de API e webhook assinado chegando à API.
A troca de mensagens com celulares é coberta por testes automatizados que simulam o WAHA.

Para publicar (front na Vercel, API e WAHA num servidor), veja [`deploy/README.md`](../deploy/README.md).

## Segurança e limites conhecidos

Feito: assinatura HMAC no webhook; lista fechada de números; telefone não persiste; CORS, checagem de origem e
de host; upload validado pelo conteúdo, com limite e nome aleatório; download de mídia preso ao host do WAHA;
segredos só no `.env`; mascaramento de PII no texto; auditoria append-only com hash encadeado.

Limites:
- **Imagens não são mascaradas.** Só laudos fictícios (`ALLOW_EXTERNAL_IMAGE_ANALYSIS=false` desliga o envio).
- O mascaramento por padrões não pega todo nome ou endereço escrito livremente.
- Uma senha compartilhada, sem usuários nem perfis: quem tem a senha age como profissional.
- Os arquivos enviados são servidos por URL aleatória, sem autenticação.
- A auditoria detecta alteração de linhas, mas não impede a troca do arquivo inteiro.
- Não há agendador: o lembrete de 15 dias aparece no plano, mas não é disparado sozinho.

## Motor (`ml/`)

Cópia dos arquivos de execução entregues pela frente de ML, com uma correção em `prever.py` (o caminho do modelo
dependia da pasta em que o servidor era iniciado). O CSV do NHANES e os scripts de treino não foram copiados.
Ao retreinar, substituam o `.joblib` e mantenham a mesma versão do `scikit-learn` de `requirements.txt`.
