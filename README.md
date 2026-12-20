# RapidRoutes 🚴🏃

**Descobre voltas circulares para os teus treinos de ciclismo e corrida.**
Escolhe o ponto de partida, a distância e o tipo de atividade: a app gera várias voltas que começam e acabam no mesmo sítio, com perfil de altimetria, tempo estimado e exportação em GPX para o teu GPS (Garmin, Wahoo, etc.).

**🌐 Experimenta em [www.rapidroutes.pt](https://www.rapidroutes.pt)**

![Três voltas de estrada de ~40 km com partida em Sintra, com a volta selecionada desenhada no mapa](docs/screenshots/app.png)

## Funcionalidades

- Quatro atividades: **Estrada**, **Gravel**, **BTT** e **Corrida**, cada uma com um perfil de routing próprio
- Distância alvo e preferência de desnível (**indiferente / plano / com subidas**)
- Partida com um clique no mapa ou a partir da localização GPS
- Várias voltas alternativas, ordenadas por qualidade
- Perfil de elevação interativo: ao percorrê-lo com o rato ou o dedo, o ponto aparece no mapa
- Exportação em **GPX 1.1** e guias de importação para Strava, Garmin Connect e Komoot

![Perfil de elevação: ao passar o rato no km 13, o ponto correspondente aparece no mapa](docs/screenshots/elevation.png)

## Arquitetura

```
┌────────────────────────┐   POST /api/loops   ┌──────────────────────────┐   HTTP   ┌──────────┐
│  web (React + Vite)    │ ──────────────────▶ │  server (Node + Express) │ ───────▶ │ BRouter  │
│  MapLibre GL, SVG      │ ◀────────────────── │  algoritmo de voltas     │ ◀─────── │ (OSM)    │
└────────────────────────┘     voltas (JSON)   └──────────────────────────┘          └──────────┘
```

| Pasta | Stack |
|---|---|
| `web/` | React 19, TypeScript, Vite, MapLibre GL (mapa vetorial OpenFreeMap) |
| `server/` | Node, Express 5, Zod (validação), Vitest |
| Routing | [BRouter](https://brouter.de) sobre dados OpenStreetMap, com elevação SRTM incluída |

O motor de routing fica atrás de uma interface `Router` (`server/src/routing/types.ts`), por isso trocar o BRouter por GraphHopper, OSRM ou Valhalla implica escrever só um novo cliente.

## Decisões técnicas

**Porquê o BRouter?** Precisava de um motor de routing que soubesse a diferença entre uma estrada boa para bicicleta de estrada, um caminho de gravel e um trilho de BTT, e que devolvesse a altimetria. O BRouter cumpre as duas coisas:
- tem perfis feitos para ciclismo (`fastbike-lowtraffic`, `gravel`, `mtb`) e para caminhada/corrida (`hiking-beta`), que evitam vias rápidas e estradas com muito trânsito;
- devolve a elevação de cada ponto (dados SRTM), por isso o perfil e o desnível não precisam de outro serviço;
- é open source, tem um servidor público sem chave de API e pode ser alojado em Docker com os dados de Portugal.

As alternativas tinham custos: o OSRM é muito rápido, mas não devolve elevação e os perfis ficam fixos no pré-processamento dos dados; as APIs alojadas do GraphHopper e do OpenRouteService pedem chave e têm quotas; a Google não tem perfis de bicicleta de estrada ou gravel, nem dados de elevação no mesmo pedido.

**O preço de usar o servidor público.** O brouter.de é gratuito, mas partilhado: por vezes demora ou corta pedidos longos. Por isso o cliente (`server/src/routing/brouter.ts`) repete os pedidos que falham por erros temporários (timeout, watchdog, HTTP 5xx), o gerador faz no máximo 2 pedidos em paralelo (4 no total, somando todos os utilizadores), a geração para se o utilizador fechar a página, e a API limita cada IP a 6 gerações por minuto. Se uma direção falha, guarda-se a melhor tentativa em vez de desistir de tudo.

**Gerar voltas no servidor, não no browser.** Cada geração faz até ~18 pedidos ao BRouter. No servidor, o frontend faz um único pedido, as repetições e o paralelismo ficam escondidos, o limite de pedidos protege o BRouter, e trocar de motor de routing não mexe no frontend.

**Progresso real, por streaming.** Gerar voltas pode demorar 10–20 segundos. Em vez de um "a carregar" genérico, o `POST /api/loops` responde em [NDJSON](https://github.com/ndjson/ndjson-spec) quando o browser o pede (`Accept: application/x-ndjson`): uma linha por direção calculada e, no fim, as voltas. O botão enche-se com esse progresso e, entre eventos, avança devagar dentro da fase atual, para nunca parecer parado (`web/src/lib/progress.ts`). Escolhi NDJSON em vez de WebSockets ou Server-Sent Events porque é um pedido POST normal: o `fetch` lê o corpo aos poucos, sem ligações extra nem bibliotecas. Clientes sem esse cabeçalho continuam a receber JSON normal.

**Uma heurística geométrica em vez de procurar a "volta ótima".** Encontrar o melhor ciclo com uma dada distância num grafo de estradas é um problema difícil e exigiria ter o grafo todo em memória. Pôr pontos num polígono, pedir ao motor de routing para os ligar e corrigir o raio converge em 1 a 3 iterações, funciona com qualquer motor A→B e dá variedade de graça (cada direção dá uma volta diferente).

**Grelhas em vez de geometria exata.** Para medir troços repetidos e a semelhança entre voltas, o percurso é projetado numa grelha de ~15 m. Comparar células é O(n), tolera pequenas diferenças de traçado e evita a comparação de segmentos de linha uns com os outros.

**Mapa vetorial sem chave.** MapLibre GL com mosaicos da OpenFreeMap: sem conta, sem chave nem limites de utilização, e o estilo do mapa é definido no cliente.

**Um único serviço em produção.** A API Express serve também o frontend compilado: um só deploy, sem CORS em produção, e cabe no plano gratuito da Render.

**Compromissos conscientes (MVP).**
- O servidor público do BRouter limita a velocidade e a fiabilidade. O passo seguinte é alojar o próprio BRouter com os segmentos de Portugal.
- O limite de pedidos fica em memória e é contado por instância. Com várias instâncias, passaria para o Redis.

## O algoritmo das voltas

Os motores de routing sabem ir de A para B, mas não sabem fazer "uma volta de 40 km a partir daqui". O ficheiro `server/src/loops/generateLoops.ts` resolve isso assim:

1. **Geometria.** Para uma direção θ, a partida fica sobre uma circunferência de raio *r* cujo centro está na direção θ. Distribuem-se *n* pontos intermédios igualmente espaçados nessa circunferência, formando um polígono regular de *n + 1* lados.
2. **Raio inicial.** O perímetro do polígono é `2·(n+1)·r·sin(π/(n+1))`. Como as estradas não são retas, divide-se ainda por um fator de tortuosidade (~1,3):
   `r = D / (2·(n+1)·sin(π/(n+1)) · 1,3)`
3. **Ajuste iterativo.** Pede-se a rota ao BRouter. Se a distância real se afastar mais de 8% da pedida, o raio é corrigido proporcionalmente (`r ← r · D / L`) e tenta-se de novo, no máximo 3 vezes.
   - **Sem ferries:** o pedido desliga-os (`profile:allow_ferries=0`) e, nos perfis que ignoram essa opção, uma rota com `route=ferry` é rejeitada.
   - **Sem becos:** quando um ponto intermédio cai no mar ou num beco, o BRouter vai até à estrada mais próxima e volta pelo mesmo caminho. Esses troços são cortados (`server/src/loops/cleanRoute.ts`) e a distância e o desnível são ajustados.
   - **Sem passagens repetidas:** quando o percurso volta ao mesmo cruzamento pouco depois (dar a volta a uma rotunda, inverter a marcha), o desvio é cortado. Só conta passar exatamente no mesmo nó do OpenStreetMap, por isso viadutos não são afetados.
   - **Partida em terra:** o BRouter liga a partida à estrada mais próxima, mesmo a quilómetros. Se essa estrada ficar a mais de 500 m, o pedido é recusado com uma explicação. O mapa já recusa cliques na água (exceto pontes).
4. **Várias direções.** O processo repete-se para 6 direções (com um desvio aleatório, para que "Gerar outras" dê resultados diferentes). Se uma direção falhar (por exemplo, um ponto no mar), tenta-se uma volta mais pequena.
5. **Pontuação** (quanto mais baixa, melhor):
   `4 × erro de distância + 2 × troços repetidos + penalização de desnível + peso × fração em terra`
   - **Troços repetidos:** o percurso é projetado numa grelha de ~15 m e conta-se o comprimento das arestas percorridas mais do que uma vez. Um "vai e volta" dá ~50%.
   - **Desnível:** em m/km, penalizado no modo "plano" ou quando falta no modo "com subidas".
   - **Piso:** o BRouter devolve as etiquetas OSM de cada troço; `surface` e o tipo de caminho (`track`, `path`) dizem se é de terra (`server/src/routing/surface.ts`). O peso depende da atividade: 6 em Estrada, 1,5 em Corrida e 0 em Gravel e BTT, onde a terra é o objetivo. Cada volta mostra a percentagem em terra.
6. **Diversidade e qualidade.** As voltas demasiado parecidas com uma já escolhida (mais de 60% de células partilhadas) são descartadas, tal como as que se afastam mais de 25% da distância pedida, desde que haja outras melhores. O mesmo acontece às que repetem mais de 15% do percurso.

## Termos e privacidade

A app inclui **Termos de Utilização** (`#/termos`) e **Política de Privacidade** (`#/privacidade`), em `web/src/legal/`, com links no rodapé. A política descreve os dados tratados, os serviços de terceiros (BRouter, OpenFreeMap) e os direitos previstos no RGPD. A app não usa cookies nem guarda dados no servidor.

> O email de contacto e a data de atualização estão em `web/src/legal/config.ts`. Estes textos são um ponto de partida e não substituem aconselhamento jurídico.

## Como correr

Requisitos: Node 22 ou superior.

```bash
npm install
npm run dev        # API em :3001 e web em http://localhost:5173
```

Outros comandos:

```bash
npm test           # testes unitários (server + web)
npm run typecheck
npm run build
```

Configuração (opcional), em `server/.env`, a partir de `server/.env.example`:

| Variável | Por omissão | Descrição |
|---|---|---|
| `API_PORT` | `3001` | Porta da API em desenvolvimento |
| `PORT` | — | Porta em produção (definida pela plataforma) |
| `NODE_ENV` | — | `production` faz a API servir também o frontend compilado |
| `STATIC_DIR` | `web/dist` | Pasta do frontend compilado (produção) |
| `BROUTER_URL` | `https://brouter.de/brouter` | Servidor BRouter |

> O servidor público do BRouter serve para desenvolvimento e demonstrações. Para produção, aloja o teu próprio BRouter (há imagens Docker) com os segmentos de dados da tua região.

## Deploy

Em produção, a app é **um único serviço Node**: a API serve também o frontend compilado. Para correr a versão de produção localmente:

```bash
npm run build
NODE_ENV=production PORT=8080 npm start   # http://localhost:8080
```

### Render

O ficheiro [`render.yaml`](render.yaml) descreve o serviço (*Blueprint* da Render):

1. Em [render.com](https://render.com), **New → Blueprint** e escolhe este repositório.
2. Cada push para `main` volta a fazer o deploy automaticamente.
3. Para usar um domínio próprio, em **Settings → Custom Domains** adiciona `www.rapidroutes.pt` e `rapidroutes.pt` e cria no registrar os registos DNS que a Render indicar. O certificado HTTPS é emitido automaticamente.

Notas:
- No plano gratuito, o serviço adormece após uns minutos sem visitas e o primeiro pedido seguinte demora a responder.
- Cada IP pode pedir até **6 gerações de voltas por minuto**, para não sobrecarregar o servidor público do BRouter.

## Roadmap

- [ ] Alojar o próprio BRouter em Docker (dados de Portugal)
- [ ] Enviar cursos para o relógio através da Garmin Courses API (requer aprovação no Garmin Connect Developer Program)
- [ ] Contas de utilizador e voltas favoritas (PostgreSQL + PostGIS)
- [ ] Pontos de interesse no percurso: fontes, cafés, oficinas (Overpass API)
- [ ] Filtro de tipo de piso (asfalto / terra)
- [ ] Partilhar uma volta por link
- [ ] PWA / app móvel

## Licença

Distribuído sob a licença [AGPL-3.0](LICENSE).

## Créditos

Dados de mapa © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors · Routing: [BRouter](https://brouter.de) · Mosaicos: [OpenFreeMap](https://openfreemap.org)
