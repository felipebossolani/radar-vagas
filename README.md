# Radar de vagas

Vagas de tecnologia coletadas das páginas de carreira das empresas.

No ar: **https://radar-vagas.fbossolani.workers.dev**

É o projeto prático do [Roadmap de Engenharia de IA](https://felipebossolani.github.io/roadmap-engenharia-ia/). Cada etapa do roadmap vira uma versão deste código, marcada com uma tag (`etapa-00`, `etapa-01`…). Para ver o projeto como ele estava numa etapa, abra a tag.

## Etapa 00: a base

Ainda sem IA. Antes do modelo, a coleta, a fila, o banco e a API precisam aguentar.

| Tópico do roadmap | Onde está |
|---|---|
| [HTTP e APIs](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#http-e-apis) | API em Hono com validação de entrada: [`src/api.ts`](src/api.ts) |
| [Bancos de dados](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#bancos-de-dados) | D1 (SQLite) com migrations: [`migrations/`](migrations/) |
| [Filas e processamento assíncrono](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#filas-e-processamento-assíncrono) | Cron enfileira uma mensagem por empresa; a fila busca e grava: [`src/crawl.ts`](src/crawl.ts) |
| [Resiliência](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#resiliência) | Timeout, retry com backoff e jitter, fila de mensagens mortas, e lista vazia não apaga vagas |
| [Cache](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#cache) | `Cache-Control` nas respostas da API |
| [Observabilidade](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#observabilidade) | Logs estruturados em JSON, lidos no Workers Logs |

## Como funciona

```
Cron (a cada 6 h)
  └─> fila: uma mensagem por empresa
        └─> lista as vagas da empresa e compara com o que está no banco
              ├─ Ashby: a lista já traz a descrição, grava direto
              └─ Greenhouse: enfileira só as vagas novas ou alteradas
                    └─> busca o detalhe e grava
              └─ vaga que sumiu da lista é marcada como fechada

D1 <── API (/api/jobs, /api/jobs/:id, /api/stats) <── página em public/
```

Só vaga nova ou alterada é gravada. Isso mantém a coleta dentro do plano grátis e é a base para, nas próximas etapas, só mandar para o LLM o que mudou.

## Fontes

Só APIs públicas de vagas, feitas para outros sites lerem:

- [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html)
- [Ashby Job Posting API](https://developers.ashbyhq.com/docs/public-job-posting-api)

As requisições se identificam no `User-Agent` com o link deste repositório, e no máximo duas rodam em paralelo. Para incluir uma empresa, edite [`src/boards.ts`](src/boards.ts).

## Por que 100% Cloudflare

Tudo roda no plano grátis do Workers, sem servidor. Os limites que moldaram o código:

- **10 ms de CPU por invocação.** Por isso a coleta é dividida em mensagens pequenas na fila, e o código é TypeScript (Python nos Workers carrega o interpretador inteiro).
- **10 mil operações de fila e 100 mil escritas no D1 por dia.** Por isso só se grava o que mudou.

O roadmap ensina Postgres. Aqui o banco é D1 (SQLite) para caber no plano grátis.

## Rodar localmente

Precisa de Node 22.

```sh
npm ci
npm run db:migrate:local
npm run dev
```

Em outro terminal, dispare a coleta e abra http://localhost:8787:

```sh
curl "http://localhost:8787/__scheduled?cron=0+*/6+*+*+*"
```

Testes (rodam no runtime dos Workers, com D1 local e as APIs de vagas simuladas):

```sh
npm test
npm run typecheck
```

## Deploy

```sh
npx wrangler login
npx wrangler d1 create radar-vagas      # copie o database_id para o wrangler.jsonc
npx wrangler queues create radar-vagas-crawl
npx wrangler queues create radar-vagas-crawl-dlq
npm run deploy
```

## Licença

MIT
