# Publicar o AcolheZap

```
 Navegador ──► Vercel (front Next.js)
     │
     └──HTTPS──► Servidor (VPS)
                   Caddy :443 ──► API FastAPI ──► WAHA ◄──► WhatsApp
                                     ▲              │
                                     └── webhook ───┘   (rede interna)
```

- **Front:** Vercel. Não guarda dado nenhum.
- **API e WAHA:** um servidor com Docker. A Vercel não serve para eles: o banco, as fotos e a sessão do
  WhatsApp precisam de disco e de um processo sempre ligado.
- **Acesso:** uma senha compartilhada (`ACCESS_PASSWORD`) para a banca e a equipe. O WhatsApp só atende os
  números de `WAHA_DEMO_CHATS`.
- **HTTPS:** o Caddy obtém o certificado sozinho.

Tempo estimado: cerca de 40 minutos na primeira vez.

## 1. Servidor

1. Crie um VPS Ubuntu 24.04 com pelo menos **2 GB de RAM** (o WAHA usa um navegador por dentro).
   Opções: Hetzner, DigitalOcean, Oracle Cloud (camada gratuita).
2. Libere as portas **22, 80 e 443** no firewall do provedor. A 3001 (painel do WAHA) fica fechada.
3. Instale o Docker:
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```
4. Defina o domínio da API. Sem domínio próprio, use o sslip.io, que não exige configuração:
   o IP `203.0.113.5` vira `203-0-113-5.sslip.io`. Com domínio próprio, crie um registro A para o IP.

## 2. API e WAHA

```bash
git clone <url-do-repositorio> acolhezap && cd acolhezap/deploy
cp .env.example .env
nano .env            # preencha tudo; segredos: openssl rand -hex 32
docker compose up -d --build
docker compose logs -f api   # Ctrl+C para sair
```

Teste: `https://SEU_DOMINIO/health` deve responder `"acessoProtegido": true`.

`FRONTEND_ORIGIN` só é conhecido depois do passo 3. Preencha com o endereço da Vercel e rode
`docker compose up -d` de novo.

## 3. Front na Vercel

1. Em vercel.com, **Add New → Project** e importe o repositório do GitHub.
2. **Root Directory:** `frontend`. O framework (Next.js) é detectado sozinho.
3. **Environment Variables:** `NEXT_PUBLIC_API_URL = https://SEU_DOMINIO`, sem barra no final.
4. Faça o deploy e copie o endereço de produção (ex.: `https://acolhezap.vercel.app`) para
   `FRONTEND_ORIGIN` no `.env` do servidor.

Só o endereço de produção é liberado na API. Os de *preview* da Vercel (`...-git-branch-...vercel.app`)
recebem "Origem não autorizada".

## 4. Conectar o WhatsApp

Use um **número de teste**, não pessoal: o WAHA não é a API oficial e o número pode ser banido.

1. No seu computador, abra um túnel até o painel do WAHA:
   ```bash
   ssh -L 3001:127.0.0.1:3001 usuario@IP_DO_SERVIDOR
   ```
2. Acesse <http://localhost:3001/dashboard> (usuário `admin`, senha `WAHA_DASHBOARD_PASSWORD`).
   A chave da API é `WAHA_API_KEY`.
3. Inicie a sessão `default` e leia o QR code com o celular do número de teste.
4. No front, o selo do cabeçalho deve mostrar `WhatsApp WORKING` ao passar o mouse.
5. De um celular listado em `WAHA_DEMO_CHATS`, mande "oi". A resposta deve pedir o consentimento.

Se um número cadastrado não receber resposta, rode `docker compose logs api`. O aviso
"não consegui converter @lid" indica que o WhatsApp não revelou o telefone daquele contato. Salve o número
de teste nos contatos do celular da pessoa (e vice-versa) e tente de novo.

## 5. Antes da apresentação

- Entre com a senha e rode os três casos uma vez. As respostas do Gemini ficam em cache no servidor e a demo
  passa a funcionar mesmo se a API do Gemini falhar.
- Use o botão de reinício (estrela) para começar a demonstração em branco.
- Mantenha a versão local (README do back-end) pronta como plano B, caso a internet do local falhe.

## Operação

| Ação | Comando (na pasta `deploy/`) |
|---|---|
| Atualizar depois de um `git pull` | `docker compose up -d --build` |
| Ver logs | `docker compose logs -f api waha` |
| Parar tudo | `docker compose down` (os dados ficam nos volumes) |
| Apagar banco e fotos | `docker compose down && docker volume rm deploy_api_data` |

## Limites desta publicação

- Quem tem a senha age como profissional e vê todos os casos; não há usuários individuais.
- Todos usam os mesmos três casos: se duas pessoas mexerem ao mesmo tempo, uma vê as ações da outra.
- O token de acesso fica no navegador até a aba ser fechada (ou por `SESSION_HOURS`, padrão 12 h).
- As fotos enviadas ficam acessíveis por um endereço aleatório, sem senha.
- Não há backup. Os dados são fictícios e podem ser recriados pelo botão de reinício.
