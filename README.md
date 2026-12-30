# Radar de vagas

Vagas de tecnologia coletadas das páginas de carreira de 43 empresas que contratam no Brasil, mostrando só as vagas de tecnologia no Brasil.

No ar: **https://radar-vagas.fbossolani.workers.dev**

É o projeto prático do [Roadmap de Engenharia de IA](https://felipebossolani.github.io/roadmap-engenharia-ia/). Cada etapa do roadmap vira uma versão deste código, marcada com uma tag (`etapa-00`, `etapa-01`…). Para ver o projeto como ele estava numa etapa, abra a tag.

> Projeto educacional. Não tem vínculo com as empresas listadas: as vagas são publicadas por elas, e a candidatura é feita no site de cada uma.

## Etapa 00: a base

Sem IA. Antes do modelo, a coleta, a fila, o banco e a API precisam aguentar.

| Tópico do roadmap | Onde está |
|---|---|
| [HTTP e APIs](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#http-e-apis) | API em Hono com validação de entrada: [`src/api.ts`](src/api.ts) |
| [Bancos de dados](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#bancos-de-dados) | D1 (SQLite) com migrations: [`migrations/`](migrations/) |
| [Filas e processamento assíncrono](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#filas-e-processamento-assíncrono) | Cron enfileira uma mensagem por empresa; a fila busca e grava: [`src/crawl.ts`](src/crawl.ts) |
| [Resiliência](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#resiliência) | Timeout, retry com backoff e jitter, fila de mensagens mortas, e lista vazia só fecha as vagas depois de um dia |
| [Cache](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#cache) | `Cache-Control` nas respostas da API |
| [Observabilidade](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/00-fundamentos-de-engenharia/#observabilidade) | Logs estruturados em JSON, lidos no Workers Logs |

## Etapas 01 e 02: extração com LLM

Um modelo lê cada vaga e devolve área, senioridade, tecnologias, salário e modelo de trabalho.

| Tópico do roadmap | Onde está |
|---|---|
| [Saída estruturada e schemas](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/02-prompt-e-contexto/#saída-estruturada-e-schemas) | JSON Schema enviado ao modelo e conferido de novo na volta: [`src/extract.ts`](src/extract.ts) |
| [Prompt e aprendizado em contexto](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/02-prompt-e-contexto/#prompt-e-aprendizado-em-contexto) | Regras por campo, com saída para "não sei" |
| [Tokenização](https://felipebossolani.github.io/roadmap-engenharia-ia/etapas/01-fundamentos-de-llm/#tokenização) | Tokens de entrada e saída de cada chamada vão para o log |

O schema garante o formato, não a verdade. Por isso o código confere a resposta com a vaga: tecnologia ou salário que não está no texto é descartado.

### Trocar de modelo

O código fala com três provedores ([`src/llm/`](src/llm/index.ts)), sem SDK. Escolha em `vars`, no `wrangler.jsonc`, e grave a chave como secret:

| `LLM_PROVIDER` | Exemplo de `LLM_MODEL` | Secret |
|---|---|---|
| `openrouter` (padrão) | `particle-ai/particle-1:free,openrouter/free` | `OPENROUTER_API_KEY` |
| `openai` | um modelo com saída estruturada | `OPENAI_API_KEY` |
| `anthropic` | `claude-opus-5-6` | `ANTHROPIC_API_KEY` |

```sh
npx wrangler secret put OPENROUTER_API_KEY
```

Sem chave, a extração fica desligada e o resto funciona. No OpenRouter, a lista separada por vírgula é a ordem de preferência: se um modelo sair do ar, atingir o limite ou deixar de ser grátis, o próximo responde. O próximo também é consultado quando a resposta vem inválida ou quando uma vaga técnica volta sem nenhuma tecnologia. O último, `openrouter/free`, sorteia entre os [modelos grátis](https://openrouter.ai/models?q=free) do momento. Como só há opções grátis na lista, nada é cobrado.

O OpenRouter libera [50 requisições grátis por dia](https://openrouter.ai/docs/api-reference/limits), ou 1.000 para quem já comprou 10 créditos. Cada chamada lê uma vaga, e cada coleta lê no máximo `LLM_CALLS_PER_RUN` vagas. Trocar de modelo no meio gasta uma requisição a mais. O valor do repositório, 100, supõe os créditos. Sem eles, use 10.

## Alertas

No começo de cada coleta, o Radar confere as anteriores. Se uma empresa está há mais de 13 horas sem coleta, ou a extração há mais de 24 horas parada com vagas na fila, manda um e-mail quando o problema começa e outro quando termina: [`src/alerts.ts`](src/alerts.ts).

O envio usa o [Resend](https://resend.com). Sem domínio próprio, ele só entrega para o e-mail dono da conta. Grave os dois secrets para ligar:

```sh
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put ALERT_EMAIL
```

Dois casos escapam: o próprio cron parar, e uma empresa que nunca foi coletada com sucesso.

## Como funciona

```
Cron (a cada 6 h)
  └─> fila: uma mensagem por empresa
        └─> lista as vagas da empresa e compara com o que está no banco
              ├─ Ashby e Lever: a lista já traz a descrição, grava direto
              └─ Demais fontes: enfileira só as vagas novas ou alteradas, 4 por mensagem
                    └─> busca o detalhe e grava
              └─ vaga que sumiu da lista é marcada como fechada
  └─> fila, 10 min depois: extração com LLM
        └─> lê uma vaga, grava e chama a próxima, até acabar a cota da coleta

D1 <── API (/api/jobs, /api/jobs/:id, /api/stats) <── página em public/
```

Ao gravar, cada vaga ganha duas marcas: se é no Brasil (pelo local) e se é de tecnologia (pelo cargo e departamento). São regras de palavra-chave em [`src/classify.ts`](src/classify.ts), simples de propósito: elas escolhem o que vai para o LLM, que depois pode dizer que a vaga não é de tecnologia.

Uma terceira regra lê o nível escrito no cargo, como "Pleno" ou "Sr.". Ela só vale quando o LLM não achou o nível ou não lê a vaga. Cargo com mais de um nível fica como não informado.

Só vaga nova ou alterada é gravada. Isso mantém a coleta dentro do plano grátis, e o LLM só lê o que mudou.

## Fontes

APIs públicas de vagas, feitas para outros sites lerem:

- [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html)
- [Ashby Job Posting API](https://developers.ashbyhq.com/docs/public-job-posting-api)
- [Lever Postings API](https://github.com/lever/postings-api)
- [Workable Job Widget API](https://help.workable.com/hc/en-us/articles/115012771647) e [Recruitee Careers Site API](https://docs.recruitee.com/reference/offers): adaptadores prontos, ainda sem empresa brasileira encontrada

Páginas de carreira sem API documentada, lidas quando o `robots.txt` permite:

- [InHire](src/sources/inhire.ts): o JSON que a própria página usa. O `robots.txt` permite busca com link para a origem e pede que o conteúdo não treine IA, então a descrição não é guardada e a vaga não vai para o LLM
- [Eightfold](src/sources/eightfold.ts): o JSON da página do Mercado Livre
- [SuccessFactors](src/sources/successfactors.ts) e [sitemap](src/sources/sitemap.ts): páginas HTML com a vaga marcada como [`JobPosting`](https://schema.org/JobPosting), o formato que os buscadores leem ([`src/sources/jobposting.ts`](src/sources/jobposting.ts))

Nelas cada vaga custa uma página, então só entram as de tecnologia no Brasil. Como não têm documentação, podem mudar sem aviso.

A Gupy ficou de fora: os [termos de uso](https://www.gupy.io/termos-de-uso-recrutamento-e-selecao-candidatos) proíbem agregar ou copiar partes da plataforma. O SmartRecruiters também: o `robots.txt` da API dele proíbe robôs.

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

- **10 ms de CPU por invocação.** Por isso a coleta é dividida em mensagens pequenas na fila, entregues de duas em duas, e o código é TypeScript (Python nos Workers carrega o interpretador inteiro).
- **10 mil operações de fila por dia (3 por mensagem) e 50 requisições externas por invocação.** Por isso cada mensagem leva até 4 vagas (1 quando a vaga é uma página HTML, que gasta CPU), e uma empresa nova entra com no máximo 200 vagas por coleta; o resto vem nas coletas seguintes.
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
