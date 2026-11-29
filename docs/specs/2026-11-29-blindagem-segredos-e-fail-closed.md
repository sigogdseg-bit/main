# Especificação Viva — Blindagem de Segredos e Correção Fail-Closed (`dev-blindagem-segredos`)

## 1. Premissas e Contexto

- Auditoria de AppSec (`dev-blindagem-segredos`) identificou exposição de token do gateway WhatsApp no bundle cliente (`chatbotxBridge.ts`), rotas sem autenticação (`/api/whatsapp/send`, `/api/whatsapp/qrcode`, `/api/whatsapp/disconnect`, `/api/ocr-cnh`, `/api/ocr-nf`), `CRON_SECRET` em texto plano no `wrangler.json` e fallbacks hardcoded compartilhados entre Worker Cloudflare, containers na Oracle Cloud (`gd-gps-gateway`, `gd-whatsapp-gateway`) e `pg_cron` no Supabase.

## 2. Escopo Executado

- **Prioridade 1 (Cliente, Auth de APIs, Config e CSP/HSTS):**
  - Remoção de `VITE_WHATSAPP_GATEWAY_TOKEN`, `VITE_CHATBOTX_TOKEN` e literal do gateway em `src/shared/lib/chatbotxBridge.ts`.
  - Autenticação obrigatória por JWT ou token interno em `POST /api/whatsapp/send`, `GET /api/whatsapp/qrcode`, `POST /api/whatsapp/disconnect`, `POST /api/ocr-cnh` e `POST /api/ocr-nf`, com ajuste dos chamadores `vigilanteService.ts`, `motoristasService.ts`, `ocrNfService.ts` e `ModalEnvioRapidoWhatsapp.tsx`.
  - Remoção de `VITE_GEMINI_API_KEY` e chamada direta Gemini no cliente (`motoristasService.ts`) e em `getGeminiApiKey` (`src/server.ts`).
  - Limpeza de origens legadas `*.fly.dev`, IPs obsoletos e HTTP sem TLS do CSP `connect-src` e adição de `Strict-Transport-Security`.
  - Desindexação de `.gd-config-local.md` do Git e remoção de senhas/tokens padrão fracos em `deploy/chatbotx/docker-compose.yml`.
- **Prioridade 2 (Rotação Coordenada e Fail-Closed):**
  - Provisionamento de segredos fortes em Cloudflare Secrets (`GD_CRON_SECRET`, `GD_GPS_GATEWAY_TOKEN`, `GD_WHATSAPP_TOKEN`), Supabase Vault (`gd_cron_secret` na `cron_disparar_relatorio_gerencial()`) e `~/docker-compose.yml` na Oracle Cloud (`gd-gps-gateway` e `gd-whatsapp-gateway`), mantendo `hunter-gps-gateway` e `hunter-whatsapp-gateway` isolados e intactos.
  - Remoção integral dos literais hardcoded de WhatsApp, Gateway GPS e Cron no código (`src/server.ts`, `wrangler.json`, `whatsappAutoMonitoramentoService.ts`, `relatorioDiarioMetricasService.ts`, `hunter-gps-gateway.ts`, `deploy/hunter-whatsapp-gateway/*`) com leitura dinâmica de `__CLOUDFLARE_ENV__` / `process.env` em modo _fail-closed_.

## 3. Fora de Escopo nesta Entrega (Prioridade 3 Futura)

- Separação física de helpers server-only com `SUPABASE_SERVICE_ROLE_KEY` para módulos `.server.ts`, verificação HIBP na troca de senha, MFA `AAL2` e padronização global de `SET search_path` em migrations legadas.

## 4. Fronteiras Operacionais

- **Sempre:** Ler segredos dinamicamente via `env` / `__CLOUDFLARE_ENV__` / `process.env` e falhar explicitamente (`401`/`500`/aborto seguro) se ausentes; preservar containers do SIGO Guardião intocados.
- **Perguntar antes:** Publicar nova versão (`Gate 6`), alterar MFA/bloqueio offline de usuários ou rodar `git commit`/`push`/`tag`.
- **Nunca:** Imprimir segredos em logs/respostas ou remover fallbacks ativos sem provisionar o Secret nos provedores antes.

## 5. Validação (Gates 2 a 5 e Varredura)

- Atualizado após a última edição nos testes e build (sem publicação).
