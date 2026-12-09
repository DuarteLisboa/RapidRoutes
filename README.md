# RapidRoutes 🚴🏃

**Descobre voltas circulares para os teus treinos de ciclismo e corrida.**
Escolhe o ponto de partida, a distância e o tipo de atividade: a app gera várias voltas que começam e acabam no mesmo sítio, com perfil de altimetria, tempo estimado e exportação em GPX para o teu GPS (Garmin, Wahoo, etc.).

## Funcionalidades

- Quatro atividades: **Estrada**, **Gravel**, **BTT** e **Corrida**, cada uma com um perfil de routing próprio
- Distância alvo e preferência de desnível (**indiferente / plano / com subidas**)
- Partida com um clique no mapa ou a partir da localização GPS
- Várias voltas alternativas, ordenadas por qualidade
- Perfil de elevação interativo: ao passar o rato, o ponto aparece no mapa
- Exportação em **GPX 1.1** e guias de importação para Strava, Garmin Connect e Komoot
- **Ligação ao Strava** (só leitura): as tuas atividades formam um mapa das estradas que já conheces, e a app pode **preferir voltas por estradas novas**, mostrando a percentagem nova de cada volta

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

## O algoritmo das voltas

Os motores de routing sabem ir de A para B, mas não sabem fazer "uma volta de 40 km a partir daqui". O ficheiro `server/src/loops/generateLoops.ts` resolve isso assim:

1. **Geometria.** Para uma direção θ, a partida fica sobre uma circunferência de raio *r* cujo centro está na direção θ. Distribuem-se *n* pontos intermédios igualmente espaçados nessa circunferência, formando um polígono regular de *n + 1* lados.
2. **Raio inicial.** O perímetro do polígono é `2·(n+1)·r·sin(π/(n+1))`. Como as estradas não são retas, divide-se ainda por um fator de tortuosidade (~1,3):
   `r = D / (2·(n+1)·sin(π/(n+1)) · 1,3)`
3. **Ajuste iterativo.** Pede-se a rota ao BRouter. Se a distância real se afastar mais de 8% da pedida, o raio é corrigido proporcionalmente (`r ← r · D / L`) e tenta-se de novo, no máximo 3 vezes.
4. **Várias direções.** O processo repete-se para 6 direções (com um desvio aleatório, para que "Gerar outras" dê resultados diferentes). Se uma direção falhar (por exemplo, um ponto no mar), tenta-se uma volta mais pequena.
5. **Pontuação** (quanto mais baixa, melhor):
   `4 × erro de distância + 2 × troços repetidos + penalização de desnível`
   - **Troços repetidos:** o percurso é projetado numa grelha de ~15 m e conta-se o comprimento das arestas percorridas mais do que uma vez. Um "vai e volta" dá ~50%.
   - **Desnível:** em m/km, penalizado no modo "plano" ou quando falta no modo "com subidas".
6. **Diversidade.** As voltas demasiado parecidas com uma já escolhida (mais de 60% de células partilhadas) são descartadas.

## Integração com o Strava

A API do Strava não permite **criar** rotas, só ler. Por isso a integração funciona ao contrário: em vez de enviar a volta para o Strava, a app lê as atividades do utilizador para saber por onde ele já passou.

1. **OAuth 2.0** (`server/src/strava/routes.ts`): `/api/strava/login` redireciona para o Strava com o scope `activity:read_all` e um `state` aleatório num cookie httpOnly, como proteção contra CSRF. O `/api/strava/callback` valida o `state`, troca o código por tokens e cria uma sessão (cookie `rr_sid`). Os tokens expiram ao fim de 6 h e são renovados automaticamente.
2. **Estradas conhecidas** (`server/src/strava/knownRoads.ts`): as últimas ~1000 atividades são lidas em segundo plano. A `summary_polyline` de cada uma é descodificada, densificada a cada 15 m e projetada numa grelha de ~30 m. Ao consultar, também se verificam as células vizinhas, para tolerar o erro do GPS e a simplificação da polyline.
3. **Pontuação:** com "Preferir estradas novas" ativo, a fração do percurso por estradas conhecidas entra na pontuação (`+1,5 × familiaridade`).

> As sessões ficam em memória (MVP). Antes de publicar, convém guardá-las numa base de dados, cifrar os tokens e usar os botões oficiais "Connect with Strava" das [brand guidelines](https://developers.strava.com/guidelines/).

## Termos e privacidade

A app inclui **Termos de Utilização** (`#/termos`) e **Política de Privacidade** (`#/privacidade`), em `web/src/legal/`, com links no rodapé. A política descreve os dados tratados, os serviços de terceiros (BRouter, OpenFreeMap, Strava), os cookies e os direitos previstos no RGPD. As sessões do Strava expiram ao fim de 7 dias, tal como a política diz.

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
| `APP_URL` | `http://localhost:5173/` | Endereço do frontend (regresso do login) |
| `STRAVA_CLIENT_ID` / `STRAVA_CLIENT_SECRET` | — | Ativam a integração com o Strava |
| `STRAVA_REDIRECT_URI` | `<APP_URL>api/strava/callback` | Callback OAuth |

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
- [ ] Sessões do Strava persistentes e com tokens cifrados
- [ ] Contas de utilizador e voltas favoritas (PostgreSQL + PostGIS)
- [ ] Pontos de interesse no percurso: fontes, cafés, oficinas (Overpass API)
- [ ] Filtro de tipo de piso (asfalto / terra)
- [ ] Partilhar uma volta por link
- [ ] PWA / app móvel

## Licença

Distribuído sob a licença [AGPL-3.0](LICENSE).

## Créditos

Dados de mapa © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors · Routing: [BRouter](https://brouter.de) · Mosaicos: [OpenFreeMap](https://openfreemap.org)
