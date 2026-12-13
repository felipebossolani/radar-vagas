# Radar de vagas

Vagas de tecnologia coletadas das páginas de carreira de 23 empresas brasileiras, mostrando só as vagas de tecnologia no Brasil.

No ar: **https://radar-vagas.fbossolani.workers.dev**

É o projeto prático do [Roadmap de Engenharia de IA](https://felipebossolani.github.io/roadmap-engenharia-ia/). Cada etapa do roadmap vira uma versão deste código, marcada com uma tag (`etapa-00`, `etapa-01`…). Para ver o projeto como ele estava numa etapa, abra a tag.

> Projeto educacional. Não tem vínculo com as empresas listadas: as vagas são publicadas por elas, e a candidatura é feita no site de cada uma.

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
              ├─ Ashby e Lever: a lista já traz a descrição, grava direto
              └─ Greenhouse: enfileira só as vagas novas ou alteradas, 4 por mensagem
                    └─> busca o detalhe e grava
              └─ vaga que sumiu da lista é marcada como fechada

D1 <── API (/api/jobs, /api/jobs/:id, /api/stats) <── página em public/
```

Ao gravar, cada vaga ganha duas marcas: se é no Brasil (pelo local) e se é de tecnologia (pelo cargo e departamento). São regras de palavra-chave em [`src/classify.ts`](src/classify.ts), simples de propósito: a etapa 02 troca isso por extração com LLM.

Só vaga nova ou alterada é gravada. Isso mantém a coleta dentro do plano grátis e é a base para, nas próximas etapas, só mandar para o LLM o que mudou.

## Fontes

Só APIs públicas de vagas, feitas para outros sites lerem:

- [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html)
- [Ashby Job Posting API](https://developers.ashbyhq.com/docs/public-job-posting-api)
- [Lever Postings API](https://github.com/lever/postings-api)
- [Workable Job Widget API](https://help.workable.com/hc/en-us/articles/115012771647) e [Recruitee Careers Site API](https://docs.recruitee.com/reference/offers): adaptadores prontos, ainda sem empresa brasileira encontrada

O SmartRecruiters ficou de fora: o `robots.txt` da API dele proíbe robôs.

As requisições se identificam no `User-Agent` com o link deste repositório, e no máximo duas rodam em paralelo.

### Incluir uma empresa

A lista fica na tabela `boards` do D1, então não precisa de deploy. Confira antes que a API da plataforma responde com vagas no Brasil para aquele identificador (outra empresa pode ter o mesmo nome):

```sh
npx wrangler d1 execute radar-vagas --remote \
  --command "INSERT INTO boards (source, board, company) VALUES ('greenhouse', 'slug', 'Empresa')"
```

Para que a inclusão fique no histórico do projeto, abra um PR com uma migração nova em [`migrations/`](migrations/), como a [`0004_more_boards.sql`](migrations/0004_more_boards.sql). Para pausar uma empresa: `UPDATE boards SET enabled = 0 WHERE ...`.

## Por que 100% Cloudflare

Tudo roda no plano grátis do Workers, sem servidor. Os limites que moldaram o código:

- **10 ms de CPU por invocação.** Por isso a coleta é dividida em mensagens pequenas na fila, e o código é TypeScript (Python nos Workers carrega o interpretador inteiro).
- **10 mil operações de fila por dia (3 por mensagem) e 50 requisições externas por invocação.** Por isso cada mensagem leva até 4 vagas, e uma empresa nova entra com no máximo 200 vagas por coleta; o resto vem nas coletas seguintes.
- **100 mil escritas no D1 por dia.** Por isso só se grava o que mudou.

O roadmap ensina Postgres. Aqui o banco é D1 (SQLite) para caber no plano grátis.

## Favicon e imagem de compartilhamento

Gerados de [`design/`](design/) com `./design/render.sh` (Chrome headless). Edite o HTML de lá, não os PNGs.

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
