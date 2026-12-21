# EconomyTracker — Plano de produto, dados, engenharia e design

**Status:** proposta para aprovação (modo plano)  
**Data:** 2026-12-20  
**Projeto:** `/home/scx/arquivosimportantes/projetos/web-sites/EconomyTracker`  
**Referência funcional:** [ShopWatch](https://shopwatcheremc.vercel.app/)  
**Base de dados/coleta:** [ThiagoSales17/earthmc-economia](https://github.com/ThiagoSales17/earthmc-economia) (link público retorna 404; clone local usado como fonte)

> Este plano foi salvo em `/home/scx/.opencode/plan/economytracker-plan.md` porque o modo plano só permite escrita nesse diretório. O caminho solicitado ainda não foi alterado.

---

## 1. Resumo executivo

Criar o **EconomyTracker**, um site de acompanhamento econômico do EarthMC com quatro camadas:

1. **Observatório público da economia** — riqueza virtual, desigualdade, distribuição, crescimento coorte a coorte, rankings e indicadores de mercado quando houver dados suficientes.
2. **Painel pessoal de lojas (paridade funcional com o ShopWatch)** — login, cadastro seguro da API key do EarthMC, validação do jogador, sincronização das próprias lojas, histórico de vendas/compras, estoque, filtros, gráficos e indicadores econômicos melhores que os do ShopWatch.
3. **Diretório público de lojas** — jogadores registram e divulgam suas lojas, exploram as lojas de outros jogadores, veem coordenadas, link do mapa e o comando de teleporte aplicável, e avaliam lojas com nota e comentário. Cada loja exibe **selo Verificada** (propriedade e dados confirmados via API oficial) ou **Não verificada** (cadastro manual da comunidade).
4. **Bolsa de índices (estilo bolsa de valores)** — uma página `Bolsa` com ativos/tickers para **Global**, **Nações**, **Towns** e **Lojas verificadas opt-in**, gráficos de candlestick (OHLC) com volume rastreado, variação, força do mercado (altas/baixas), watchlist e página de detalhe por ativo. Os índices são calculados com dados reais dos jogadores/lojas registrados no site + dados públicos do EarthMC, com metodologia transparente; não são ações reais nem ordens de compra/venda de gold.

O projeto `earthmc-economia` será reaproveitado como base da coleta e das métricas (scripts Python e snapshots reais), adaptado para a API v4 atual com API key, persistência em Postgres e um worker com **cadência lenta e explícita**, para não competir com o uso do jogo nem estourar limites.

A API oficial mudou em novembro de 2026 e isso altera o desenho do produto:

- A API v4 exige `Authorization: Bearer <api-key>` (teste em 2026-12-20 retornou `401` sem chave).
- Limite de **180 requisições/minuto**.
- `/shop` retorna apenas as lojas do dono da chave e tem cooldown de **1 hora por chave**.
- Eventos de venda/compra chegam por **SSE** (`/events`) e somente para o dono da loja.
- O `balance` público é o saldo virtual (`/res`, `/t`, `/n`); ouro em inventário/enderchest não entra. Jogadores com opt-out ficam fora da amostra.
- Não existe endpoint público global de vendas nem de todas as lojas. Portanto, um “mercado global” só é possível com **agregação opt-in** de chaves conectadas — nunca fingir que uma amostra é o mercado inteiro.

---

## 2. Descobertas e restrições verificadas

### 2.1 O que já existe na máquina

| Caminho | Conteúdo | Uso no projeto |
|---|---|---|
| `/home/scx/earthmc-economia` | Clone git do repositório pedido, com `coletar.py`, `snapshot.py`, `comparar.py`, `relatorio.py`, `executar.py`, `latest.json`, `anterior.json`, `historico.json` e relatórios | **Fonte oficial da lógica de coleta e métricas**; será adaptado/vendorizado no worker |
| `/home/scx/Downloads/earthmc-economia-master*.zip` | Backups com snapshots de 25/10, 01/11, 08/11 e 15/11/2026 | Carga inicial opcional do histórico real |
| `/home/scx/earthmc-economy` | Protótipo Node anterior, sem git, com coletor e dashboard SVG; roda a cada 30 min / 60 s | Referência para fórmulas e testes; **não** copiar a UI (tema escuro genérico) nem a cadência agressiva |
| `/home/scx/arquivosimportantes/projetos/web-sites/EconomyTracker` | Diretório vazio | Destino da implementação |

Dados reais de referência já disponíveis no snapshot local de 25/10/2026: ~45,9 mil jogadores existentes, 5,8 mil towns, 244 nações; ~74,5% dos jogadores com saldo zero; Gini ~0,958. Esses números servem para testes e para o seed inicial, sempre marcados com data e fonte.

### 2.2 Paridade funcional observada no ShopWatch

O ShopWatch oferece:

- Login com Google;
- Aba **Config**: API key do EarthMC, nome no jogo, validação do jogador, UUID e skin;
- Aba **Dashboard**: receita total, clientes únicos, “item mais lucrativo”, “item mais vendido” e vendas recentes;
- Aba **Shops**: lista das lojas do jogador com item, preço, quantidade, estoque, tipo (venda/compra), localização, busca, filtro de estoque baixo, ordenação e estado vazio;
- **Sales/atividades**: vendas e compras, status de evento (`ShopSoldItem`, `ShopBoughtItem`, `ShopOutOfStock`, `ShopOutOfSpace`, `ShopDeleted`, `ShopCreated` etc.), filtros por tipo de atividade, cidade e período, agrupamento e limite de 1000 resultados;
- Aviso de ferramenta de fã, sem vínculo com EarthMC, Mojang ou Microsoft.

**Correções econômicas que o EconomyTracker deve fazer em relação ao ShopWatch:**

- “Most profitable item” do ShopWatch é, na prática, **maior receita bruta**; sem custo de aquisição não existe lucro. Vamos chamar de **“maior receita”** e só mostrar margem quando o usuário informar custo.
- Separar **receita de vendas** de **compras/saídas** e de **fluxo líquido**.
- Normalizar preços por unidade (`gold/item`) e por quantidade da troca, pois `price` é por troca e `amount` é a quantidade por troca. O total recebido precisa usar a quantidade efetivamente recebida, como o ShopWatch já faz.
- Deixar explícito o que é observação, transação, estoque anunciado e dinheiro virtual.

### 2.3 Restrições da API que definem a arquitetura

- Requisições sem chave retornam 401; a coleta antiga era sem chave e precisa ser atualizada.
- Limite de 180 req/min por chave; usar no máximo ~75–90 req/min, com jitter e backoff em 429 respeitando `Retry-After`.
- `/shop`: cooldown de 1 h por chave; **não** fazer polling por clique do usuário.
- SSE `/events`: manter conexão persistente para vendas/compras; reconectar com backoff e deduplicar.
- `GET /players` é uma amostra: opt-out não aparece; o coletor deve manter a união com nomes de coletas anteriores, como o script Python já faz.
- Saldos de jogadores, towns e nações devem ser exibidos separadamente; somar tudo como “riqueza do servidor” sem rótulo é enganoso.

### 2.4 Teleporte no EarthMC (fato verificado para o diretório)

- O EarthMC **não tem** `/tp <x> <y> <z>` nem teleporte direto jogador→jogador. Não exibir esse comando.
- Os comandos reais são `/t spawn <Town>` (spawn de uma town), `/n spawn <Nation>` (capital de nação aliada/da própria nação), `/t spawn` (própria town), `/t warp ...` e `/home`.
- O acesso a `/t spawn <Town>` depende das regras/flags da town (spawn público / outsider spawn) e da relação do jogador com a nação; `/n spawn <Nation>` depende de ser a própria nação ou aliada. O comando leva ao **spawn**, não à loja exata: o jogador precisa seguir as coordenadas/mapa até o baú.
- O diretório deve resolver a town/nação a partir das coordenadas da loja (API `/location`, em lote e com cache), exibir o comando copiável **com a condição de acesso**, o link do mapa oficial e as coordenadas exatas. Nunca prometer que o TP está disponível sem verificar.

---

## 3. Visão de produto e escopo

### 3.1 Proposta de valor

**“Entenda o que está acontecendo na economia do EarthMC — e na sua loja — com números que significam alguma coisa.”**

- Público: jogadores, prefeitos, reis, comerciantes e curiosos que querem ver riqueza, desigualdade, atividade de mercado e rankings.
- Pessoal: dono de loja que quer ver vendas, compras, estoque, preços e oportunidades sem abrir o jogo.
- Tom: observatório econômico sério, mas acessível; ferramenta de fã, transparente sobre limitações.

### 3.2 MVP (primeira entrega utilizável)

**Público, sem login:**

- Dashboard macro com dados reais do snapshot mais recente: servidor, riqueza virtual observada, Gini, top 1%/10%, curva de Lorenz, distribuição em faixa log, rankings e explorador de players/towns/nações com busca, ordenação e paginação.
- Página **Lojas**: diretório pesquisável de lojas públicas, com filtros por item, tipo, nação/town, selo (Verificada/Não verificada), avaliação mínima e disponibilidade de TP; ordenação por avaliação (média bayesiana), atualização, preço e nome. Cada card mostra nome, owner/responsável, selo, nota + nº de avaliações, itens principais, preço unitário, coordenadas, comando de TP (com condição) e botão “Como chegar”.
- Página de detalhe da loja: descrição, status de verificação e data da última confirmação, town/nação, coordenadas, mapa oficial, painel “Como chegar” com comando copiável e pré-requisitos, tabela de itens/preços/estoque, avaliações e resposta do dono.
- Página de **Metodologia** com fórmulas, fontes, amostra, opt-out, última coleta, avisos e explicação dos selos/avaliações.
- Página **Mercado** com aba de cotações agregadas somente se houver dados opt-in suficientes; caso contrário, estado honesto “sem dados suficientes” (não preencher com números inventados).
- Página **Bolsa** com visão Global, Nações, Towns e Lojas: gráfico de candlestick por ativo, seletor de período, volume transacionado real, variação, altas/baixas/estáveis, ranking de ativos e watchlist para usuários logados. Página de detalhe por ticker com OHLC, volume, cobertura dos dados, fundamentos, componentes e eventos recentes. Sem dados suficientes = estado honesto, sem candles inventados.
- Estados de carregamento, erro, cache e “dados de <data>”.

**Autenticado:**

- Login (Google via Supabase Auth; fallback de magic link por e-mail).
- Onboarding em 3 passos: criar API key no jogo (`/api key create`), colar chave, validar nome no jogo/UUID e confirmar quais dados serão coletados.
- Aba **Minhas lojas**: listagem sincronizada via `/shop`, filtros, ordenação, estoque baixo, e botão **“Publicar no diretório”** por loja (opt-in explícito; padrão privado). Lojas publicadas por quem tem API key válida recebem o selo **Verificada** enquanto a sincronização estiver recente.
- **Cadastrar loja manualmente**: qualquer usuário logado pode registrar uma loja sem API key (nome, descrição, coordenadas ou town, itens aproximados, tipo, contato); ela entra como **Não verificada**, com aviso de dados fornecidos pela comunidade e sujeita a moderação/denúncia. O dono pode reivindicar a loja depois e enviar a API key para tentar promovê-la a Verificada.
- **Avaliar lojas**: usuário logado dá 1–5 estrelas, tags opcionais e comentário em uma loja; uma avaliação ativa por usuário/loja; pode editar ou apagar a própria avaliação; dono não avalia a própria loja; denúncia de abuso. Nota exibida com nº de avaliações e ranking usa média bayesiana.
- **Participar da Bolsa**: toggle separado e explícito por loja verificada (“Participar da Bolsa / publicar índices agregados”). Padrão desligado. Ao ativar, as vendas/compras agregadas e o estoque da loja alimentam os índices de Loja, Town, Nação e Global; nomes de compradores nunca entram. Usuário pode sair a qualquer momento.
- Aba **Atividade**: vendas e compras recebidas via SSE + sincronização periódica, com filtros por tipo, cidade, item, período; status de estoque; paginação/limite explícito.
- Aba **Visão geral**: receita bruta, compras/saídas, fluxo líquido, clientes únicos, itens mais vendidos, itens de maior receita, estoque, gráficos econômicos; card do índice da loja na Bolsa quando participante.
- Aba **Configurações**: status da conexão, última sincronização, próxima janela, lojas publicadas, avaliações recebidas, revogar/remover chave, excluir dados.
- Exclusão da chave e desconexão imediatas; a chave nunca volta ao navegador depois de salva.

### 3.3 Fora do MVP (fases seguintes)

- Agregação pública de mercado a partir de várias chaves conectadas (opt-in, com anonimato e amostra mínima) e índice de preços encadeado.
- Alertas (ex.: estoque baixo, item favorito abaixo do preço-alvo, loja sem vendas).
- Custo de aquisição informado pelo usuário para calcular margem real.
- Comparação de preços da sua loja contra mediana do mercado opt-in.
- Metas, projeções e relatórios exportáveis (CSV/PDF).
- Mapa interativo com pins de lojas e rota dentro do mapa (MVP mostra coordenadas + link do mapa oficial; mapa próprio fica para depois).
- Compra verificada, integração com pagamentos ou qualquer promessa de que a avaliação veio de uma transação real.
- Destaque pago/patrocinado de lojas ou ranking que possa ser comprado.
- “Selo de qualidade”: o selo Verificada atesta origem dos dados, não excelência, preço baixo ou idoneidade comercial.
- **Negociação real com gold** (comprar/vender cotas de nações/towns/lojas usando ouro do jogo): fora do MVP e inviável só com a API oficial; exigiria custódia/escrow in-game, liquidação e prevenção a fraude. A Bolsa do MVP é de índices e gráficos; carteira simulada (dinheiro fictício, sem valor real) pode ser adicionada opcionalmente depois.
- Book de ofertas ou “market maker” fictício para os índices: não há mercado real desses ativos; não inventar bid/ask nem volume. O book real só aparece no `Mercado` de itens, quando houver anúncios reais dos dois lados.
- Promessa de retorno, dica de investimento ou ranking que sugira “compre este ativo”: não fazer. É ferramenta de observação econômica, não consultoria.
- i18n completo (pt-BR primeiro; EN depois).
- Aplicativo mobile nativo.

**Decisão recomendada:** não prometer “inflação oficial do EarthMC” no MVP. Sem uma cesta de preços ampla e observada ao longo do tempo, inflação não é identificável. Mostrar crescimento de saldos como **crescimento nominal de saldos virtuais**, não como inflação. Índice de preços só entra quando houver cobertura e amostra mínima.

---

## 4. Arquitetura de informação e fluxos

### 4.1 Navegação principal

`Dashboard` · `Bolsa` · `Lojas` · `Mercado` · `Rankings` · `Explorador` · `Metodologia` · `Minha loja` (quando logado) · `Cadastrar loja` · avatar/menu

### 4.2 Telas

1. **Landing / Dashboard público**  
   Cabeçalho próprio do EconomyTracker + globo/mapa oficial do EarthMC como elemento informativo (não decorativo). Primeiro bloco: “O que está acontecendo na economia hoje” com 3–5 números-âncora e data da coleta. Depois: card da **Bolsa** com minigráfico do Índice Global + maiores altas/baixas do período, riqueza e desigualdade, distribuição, rankings resumidos. CTA discreto para **Lojas**, **Bolsa** e para publicar uma loja. Sem grades infinitas de cards decorativos.

2. **Lojas (diretório público)**  
   Busca por nome da loja, item, owner, town ou nação. Filtros: selo (`Verificada`, `Não verificada`, `Todas`), tipo (`vende`, `compra`), nação/town, avaliação mínima, com TP disponível, atualizadas recentemente. Ordenações: `Verificadas primeiro` (padrão), `Melhor avaliação (bayesiana)`, `Mais avaliadas`, `Atualizadas recentemente`, `Menor preço unitário` (quando filtrado por item). Cada card mostra: nome, selo com texto, owner, town/nação, nota + `n`, faixa de preço/itens principais, coordenadas, chip de TP (com condição) e botão “Ver loja / Como chegar”. Paginação server-side e estado vazio honesto. Nada de ranking pago.

3. **Detalhe da loja** (`/lojas/<slug>`)  
   Cabeçalho com nome, selo e explicação curta (“Verificada via API EarthMC em <data>” ou “Não verificada — dados enviados pela comunidade”). Descrição, owner/responsável, status (ativa, atualizada, verificação expirada), coordenadas `X/Y/Z`, link para o mapa oficial e painel **Como chegar** com comando de TP e pré-requisitos. Tabela de itens: item, tipo (venda/compra), preço da troca, quantidade, preço unitário, estoque, atualização. Se a loja participa da Bolsa, link para o ativo/ticker. Abaixo: avaliação geral, distribuição de estrelas, tags e lista de avaliações; resposta do dono; botão “Avaliar loja” e “Denunciar”. Dono vê também ações de edição/ocultar.

4. **Bolsa — visão geral** (`/bolsa`)  
   Cabeçalho “Bolsa Econômica” com abas `Global`, `Nações`, `Towns`, `Lojas`. No topo: cartão grande do **Índice Global (ETG)** com nível, variação no período, máxima/mínima, gráfico de candlestick + volume rastreado e seletor `24h / 7d / 30d / 90d / Máx.` (períodos sem dados mostram “histórico insuficiente”). Abaixo: força do mercado (altas/baixas/estáveis, cobertura), tabela/“board” de ativos com ticker, nome, tipo, nível, variação, minigráfico, volume rastreado, nº de componentes/lojas e selo de cobertura (`macro` ou `macro + lojas`). Filtros: busca, país/nação, town, tipo, período, `Só com atividade registrada`, ordenação por variação, tamanho observado, volume, nível ou nome. Watchlist (estrela) para usuário logado. Nota fixa: “Índices calculados a partir de dados observados do EarthMC. Não são ações nem recomendação de investimento.”

5. **Bolsa — detalhe do ativo** (`/bolsa/<ticker>`)  
   Cabeçalho com ticker, nome, tipo (`Global`, `Nação`, `Town`, `Loja`), nível atual, variação, estado de cobertura e botão watchlist. Gráfico principal de candlestick com volume, seleção de período, tooltip OHLC + variação + volume + `n` de componentes, e tabela alternativa acessível. Painel “Como este índice é formado”: dimensões usadas, pesos, data-base 100, cobertura e avisos de dados faltantes/atualização. Para Nações/Towns: fundamentos (capital observado, população, território, atividade registrada, lojas participantes) e tabela de componentes (lojas/towns com contribuição). Para Lojas: receita rastreada, unidades, clientes agregados, estoque, ruptura, preço médio e itens. Para Global: resumo dos maiores componentes e amplitude. Linha do tempo de eventos reais do ativo (novo snapshot, loja entrou/saiu, pico de vendas registradas) — nunca notícias inventadas.

6. **Mercado**  
   Lista de itens com preço unitário mediano, faixa p25–p75, melhor compra/venda quando houver ambos os lados, spread, profundidade de estoque, unidades transacionadas e nº de lojas observadas. Cada item abre detalhe com série temporal, distribuição de preços e observações. Se a base for pequena, mostrar “amostra insuficiente” em vez de gráfico enganoso. **Não** exibir book bid/ask para índices da Bolsa; book só existe aqui quando há anúncios reais dos dois lados.

7. **Rankings**  
   Abas/tabelas: jogadores, towns, nações; derivados (riqueza por habitante, por townblock, por town, população, território); indicador de concentração (HHI) para nações/towns quando fizer sentido.

8. **Explorador**  
   Tabela paginada com busca e ordenação para players/towns/nações, com colunas e estados vazios claros.

9. **Metodologia**  
   Fórmulas, definições de cada métrica, o que a API cobre e não cobre, opt-out, saldo virtual vs ouro físico, limites de amostra, o que cada selo significa (e não significa), como funcionam as avaliações e a média bayesiana, metodologia completa dos índices da Bolsa (dimensões, pesos, cobertura, OHLC, volume, limitações), política de privacidade das chaves, glossário e changelog de coleta.

10. **Onboarding e Configurações**  
   Explicação do comando `/api key create`, aviso de que a chave não permite mover dinheiro/itens, campo de colar chave (tipo senha), validação do nome, confirmação de UUID e skin, botão salvar; depois mostrar só os 4 últimos caracteres, data da última sincronização e status.

11. **Minha loja / Dashboard pessoal**  
   KPIs no topo: receita bruta, compras, fluxo líquido, clientes únicos, unidades vendidas, item de maior receita, item mais vendido, lojas ativas, itens sem estoque. Gráficos: fluxo de caixa no tempo, receita por item (ordenada), distribuição de vendas por cidade/horário, nível de estoque, taxa de ruptura.  
   Tabela de atividade recente com filtros e detalhes; botão “marcar como lido”; nenhum dado de cliente aparece em área pública. Por loja: toggle “Publicar no diretório”, toggle “Participar da Bolsa” (com explicação do que será agregado), status do selo, link do ativo na Bolsa e atalho para a página pública.

### 4.3 Onboarding (dono com API key)

1. Usuário entra com Google → aceita termos de ferramenta de fã e aviso de privacidade.
2. Vê instruções para gerar a chave no jogo.
3. Cola a chave e o nick; servidor valida o jogador e testa `/shop` uma vez.
4. Chave é criptografada e salva; UI mostra “conectado como <nick> · sincronizando”.
5. Worker faz a primeira sincronização (respeitando cooldown), abre SSE e marca a conexão como ativa.
6. No painel “Minhas lojas”, escolhe quais lojas quer **publicar** no diretório. Publicação é opt-in por loja e pode ser desfeita a qualquer momento.
7. Se a chave expirar/for revogada, aparece banner “reconecte sua chave”, as coletas param sem loop de erro e as lojas publicadas perdem o selo verde, voltando a **Não verificada** com aviso de verificação expirada.

### 4.4 Cadastro manual, verificação e reivindicação

**Caminho A — dono com API key (verificado):**

- A loja publicada é vinculada à conexão (`earthmc_connections`) e ao UUID do dono.
- O selo **Verificada** só aparece quando: chave válida + `/shop` recente contém a loja + correspondência de coordenadas/item/tipo + `last_verified_sync_at` dentro da janela (ex.: 48 h).
- A página mostra “Verificada via API EarthMC · sincronizada em <data>”. Qualquer erro/expiração tira o selo e mostra alerta.
- Verificação é de **propriedade e origem dos dados**, não de qualidade, idoneidade, estoque garantido ou preço justo.

**Caminho B — cadastro manual (não verificado):**

- Qualquer usuário logado pode cadastrar uma loja sem fornecer API key: nome, descrição, coordenadas (ou town + instruções), itens aproximados, tipo, contato opcional.
- Entra como **Não verificada** e exibe aviso: “Dados enviados pela comunidade; coordenadas, preços e estoque podem estar desatualizados. Confirme no jogo antes de negociar.”
- Pode ser editada pelo autor; moderadores podem ocultar/remover por denúncia, duplicidade ou coordenadas inválidas.
- O dono pode **reivindicar** a loja depois; ao conectar a API key e bater os dados, ela é promovida a Verificada. Disputas de propriedade vão para moderação.

**Regras de integridade do diretório:**

- Evitar duplicatas por coordenada arredondada + item + tipo; conflitos de duas contas na mesma coordenada geram alerta de “possível duplicidade” e revisão.
- Campos de texto sempre escapados; limite de tamanho; sem HTML; links externos com `rel="noopener noreferrer nofollow"` e moderação.
- Não permitir que uma conta altere o selo diretamente; selo é sempre derivado do estado da conexão/sincronização.
- Loja removida do `/shop` (ou `ShopDeleted`) deixa de ser exibida como ativa; pode virar histórico “encerrada”, não some silenciosamente do histórico do dono.

### 4.5 Como chegar: comando de TP, pré-requisitos e mapa

O painel “Como chegar” resolve a rota a partir das coordenadas da loja:

1. Worker consulta `/location` em lote para `[x,z]` e descobre town/nação; status público/outsider spawn vem do snapshot de towns. Tudo em cache — o browser não chama a API do EarthMC.
2. Exibe coordenadas exatas `X • Y • Z` e link `https://map.earthmc.net/` com a posição (validar o parâmetro `world` do mapa na implementação).
3. Mostra o comando de TP copiável conforme o caso, com a condição em texto:
   - **Spawn de town acessível/public/outsider:** `Copiar /t spawn <Town>` + “teleporta ao spawn da town; depois siga até X/Y/Z”.
   - **Capital de nação aliada/própria:** `/n spawn <Nation>` + “teleporta à capital; a loja fica em <Town>”.
   - **Própria town:** `/t spawn <Town>`.
   - **Sem acesso direto:** não exibir comando como se fosse garantido; mostrar “Sem TP direto identificado” e instruções (pedir convite/acesso, ir pelo mapa, verificar aliança) + link do mapa e coordenadas.
4. Para usuário logado com jogador vinculado, o resolvedor pode usar a nação/town do jogador para dizer “disponível para você” com base nas regras conhecidas. Para visitante anônimo, mostrar o comando candidato com a condição explícita.
5. Nunca mostrar `/tp <x> <y> <z>` ou prometer teleporte para jogador; a API não oferece isso. O status de acesso pode mudar no jogo — mostrar “verifique no jogo” e data do snapshot.

### 4.6 Avaliações de lojas

- **Quem pode:** qualquer usuário autenticado (login Google); opcionalmente, ao vincular a API key, a avaliação pode exibir o selo “conta EarthMC vinculada”. Sem vínculo, aparece como “conta do site”. Isso **não** é “compra verificada”.
- **Formato:** 1–5 estrelas obrigatórias; comentário curto opcional (ex.: até 500 caracteres); tags opcionais (ex.: “achei o que procurava”, “estoque em dia”, “preço justo”, “fácil de chegar”). Sem campos livres para links.
- **Regras:** uma avaliação ativa por usuário/loja; pode editar ou apagar; o dono não avalia a própria loja (bloqueio por user_id e, se houver vínculo, player_uuid); dono pode responder uma vez por avaliação; qualquer usuário pode denunciar (abuso, spam, ofensa, informação falsa); moderação remove/oculta com registro.
- **Exibição:** média bruta com `n` e distribuição de estrelas; sem nota quando `n = 0`; nunca preencher com 5,0 implícito. Ordenação de diretório usa média bayesiana, não a média bruta.
- **Separação de conceitos:** o selo Verificada fica no topo da loja e é sobre a origem dos dados; as estrelas ficam na área de “Avaliações da comunidade” e são subjetivas. Uma loja verificada pode ter nota baixa; uma não verificada pode ter boas avaliações — o usuário vê as duas coisas separadas.
- **Antifraude:** rate limit por conta/IP, detecção de várias contas, bloqueio de autoavaliação, registro de edições, denúncias e moderação. Não usar avaliação como prova de transação.

---

---

## 5. Camada econômica e catálogo de gráficos

### 5.1 Indicadores e definições

| Indicador | Cálculo | Onde aparece | Cuidados |
|---|---|---|---|
| Riqueza virtual observada | Σ `balance` dos jogadores retornados | KPI + série temporal | Não inclui opt-out nem ouro físico; separar de cofres de towns/nações |
| Riqueza institucional | Σ `balance` de towns e nações, separado | Bloco próprio | Não somar silenciosamente à riqueza dos jogadores |
| Média / mediana / p90 / p99 | Estatísticas da distribuição | Tabela e KPI | Com 74% de zeros, a mediana 0 é real; usar mediana e percentis junto da média |
| Gini | Fórmula discreta padrão sobre a distribuição observada | KPI + barra 0–1 | Explicar que é desigualdade da amostra, não do servidor inteiro |
| Top 1% / Top 10% | Fração da riqueza total nas maiores fatias | KPI + barra de concentração | Mostrar contagem de jogadores por fatia |
| Curva de Lorenz | Eixo x: população acumulada; y: riqueza acumulada | Gráfico principal de desigualdade | Anotar “os 50% mais pobres detêm X%”; linha de igualdade visível; eixos 0–100% |
| Distribuição de riqueza | Histograma em faixas e escala log | Gráfico secundário | Nunca usar pizza; eixo y logarítmico rotulado; contagem real em tooltip |
| Crescimento de coorte | Variação de saldo dos mesmos nomes entre snapshots | Série semanal | Nome pode ser renomeado; é crescimento de saldo, não renda nem lucro |
| Riqueza por habitante / por townblock / por town | `balance ÷ população`, `balance ÷ townBlocks`, `balance ÷ towns` | Rankings derivados | População ou território zero = “n/d”, não 0 enganoso |
| HHI de concentração | Σ (participação_i)² em receita ou estoque | Mercado / Minha loja | Só quando há nº mínimo de entidades; explicar que 0–1 é concentração |
| Preço unitário | `preço_da_troca ÷ quantidade_por_troca` | Mercado e Minha loja | Unidade `gold/item`; não confundir com preço da troca inteira |
| Total recebido | `preço × (quantidade_recebida ÷ quantidade_por_troca)` | Atividade e KPIs | Vendas de venda (`selling`) entram como receita; compras (`buying`) como saída |
| Faixa de preço | p25, mediana, p75 dos preços unitários | Mercado | Usar mediana e faixa; evitar média simples com outliers; mostrar `n` observações |
| Spread bid/ask | `melhor_ask - melhor_bid` normalizado (`bps` ou % do mid) | Mercado | Só mostrar quando existirem anúncios dos dois lados para o mesmo item; caso contrário “n/d” |
| Profundidade / liquidez | Unidades e nº de lojas no melhor preço; estoque total | Mercado | Ausência de anúncio não é preço zero |
| Volume e demanda | Unidades vendidas por dia, compradores únicos, nº de transações | Minha loja | Separar unidades de transações; agrupar por dia local (America/Sao_Paulo) |
| Taxa de ruptura | Eventos `ShopOutOfStock` ÷ lojas ativas no período | Minha loja | Também exibir tempo em ruptura, se houver snapshots suficientes |
| Sell-through / giro | Unidades vendidas ÷ (unidades vendidas + estoque final) | Minha loja | Definir janela; é indicador operacional, não margem |
| Receita bruta vs compras vs fluxo líquido | Receita de `ShopSoldItem`; saídas de `ShopBoughtItem`; resultado = receita − saídas | Dashboard pessoal | Nunca chamar de lucro; lucro exige custo |
| Índice de preços (fase 2) | Laspeyres/Fisher encadeado sobre cesta observada, com ponderação por quantidade e cobertura mínima | Mercado | Só publicar com amostra mínima, cobertura e aviso de “preços anunciados/transacionados”; não chamar de inflação oficial |
| Poder de compra (opcional, fase 2) | `1000 gold ÷ índice de preços` | Mercado | Só quando o índice existir; explicar cesta |
| Reputação da loja | Média bruta das estrelas (exibida com `n`); ranking usa média bayesiana `(n/(n+m))·R + (m/(n+m))·C` | Diretório / detalhe | É percepção subjetiva da comunidade; não é compra verificada; `m` e `C` fixos e documentados (ex.: `m=8`, `C`=média global); sem nota quando `n=0` |
| Selo de verificação | `Verificada` se API key válida + `/shop` recente + correspondência de coordenadas/item/tipo; senão `Não verificada` | Cards e detalhe da loja | Atesta propriedade/origem dos dados, não qualidade; se a sincronização expirar, o selo some |

### 5.2 Regras de visualização

- Um único acento visual por direção; cores semânticas separadas para positivo/negativo; nunca depender só de cor.
- Barras sempre com base zero; séries temporais com eixo y honesto e unidade explícita (`gold`, `gold/item`, `unidades`, `%`).
- Sem eixo duplo. Se duas grandezas precisam aparecer juntas, usar small multiples ou gráfico separado.
- Escala logarítmica só quando rotulada e necessária (riqueza); tooltip mostra valor absoluto.
- Toda série mostra **n**, período, última coleta e se está desatualizada. Dados ausentes = “sem dados”, não zero.
- Usar mediana/percentis para distribuições assimétricas; não esconder os zeros.
- Anotações curtas em pontos de virada (“semana com maior entrada de novos jogadores” etc.) desde que derivadas de dados reais.
- Acessibilidade: cada gráfico tem título, descrição textual e tabela alternativa acessível; navegação por teclado; contraste AA; respeitar `prefers-reduced-motion`.
- Números tabulares (`font-variant-numeric: tabular-nums`) e formatação pt-BR; não usar “M/k” sem tooltip com valor completo.

### 5.3 Regras de produto para o diretório, selos, TP e avaliações

**Verificação (dois selos, sem ambiguidade):**

- `Verificada` (verde + texto + ícone de escudo/check com descrição acessível): a loja foi importada de uma conexão com API key válida e a última sincronização recente confirma a loja no `/shop`. Tooltip/descrição: “Propriedade e dados confirmados pela API oficial do EarthMC; não é atestado de qualidade.”
- `Não verificada` (neutro + texto, sem parecer “suspeita”/vermelha): cadastro manual/da comunidade; exibir aviso de que coordenadas, preços e estoque podem estar desatualizados.
- Não existe selo comprável, “verificada por pagamento” ou “loja oficial”. Uma verificação expirada remove o selo verde e exibe aviso próprio (“sincronização vencida”), sem manter um selo enganoso.
- O detalhe mostra a evidência: método, data/hora da última confirmação, UUID do dono (quando público) e nº de lojas/itens sincronizados.

**Avaliações e reputação:**

- Nota de 1–5 estrelas com distribuição visível; mostrar média bruta + `n` e, para ordenação, média bayesiana que evita “5,0 com 1 avaliação” no topo.
- Tags e comentários são opinião da comunidade; não alteram o selo de verificação. O dono pode responder uma vez, mas não editar nem apagar avaliação alheia.
- Nenhum texto de “compra confirmada” ou “cliente verificado” sem mecanismo real; opcionalmente, o avaliador pode ter “conta EarthMC vinculada”, exibido como identidade, não como compra.
- Toda lista deve mostrar `n` e permitir ordenar por “Mais avaliadas” além de “Melhor avaliação”; amostras pequenas não devem dominar o ranking.

**Teleporte (o que será exibido):**

- Card: chip de rota (`/t spawn <Town>` ou `/n spawn <Nation>`) com condição curta; detalhe: comando copiável, pré-requisitos, coordenadas e link do mapa.
- Nunca exibir `/tp X Y Z`; o comando leva ao spawn da town/capital, não à porta da loja. O texto deve dizer “teleporta ao spawn; depois siga até X/Y/Z”.
- A disponibilidade é derivada de dados reais (town/nação, flags públicas/outsider, vínculo do jogador) e marcada com data; se não for possível determinar, mostrar condição em vez de prometer.
- Se a loja estiver em wilderness ou sem town resolvida, mostrar coordenadas + mapa e “sem TP por spawn identificado”.

**Moderação e confiança:**

- Denunciar loja/avaliação com motivos (coordenada errada, loja inexistente, spam, ofensa, golpe, duplicidade). Fila de moderação no admin; ocultar imediatamente conteúdo denunciado grave (ex.: golpe) até revisão.
- Publicação de loja manual e avaliações exigem conta autenticada; rate limit por conta/IP, honeypot/captcha em cadastros e limite de avaliações por dia.
- Nunca exibir nomes de compradores/vendedores de transações no diretório público; o diretório mostra dados da loja e do dono, não a atividade privada de clientes.

### 5.4 Bolsa de índices: economia, fórmulas e regras dos gráficos

**O que é (e o que não é):**

- A Bolsa do EconomyTracker é uma **bolsa de índices sintéticos** com aparência e leitura de mercado: tickers, candles OHLC, volume, variação, força de mercado, watchlist e detalhe do ativo. O nível é medido em **pontos** (base 100), não em gold.
- Não é um mercado de ações nem de cotas: não há emissão de valores mobiliários, compra/venda com gold real, custódia, book fictício ou promessa de retorno. Uma carteira com dinheiro fictício pode ser estudada depois, em módulo separado e claramente rotulado como simulação.
- Os índices são calculados com dados reais já coletados: snapshots públicos do EarthMC (saldos virtuais observados, população, território, cofres de towns/nações) + atividade e estoque de lojas **verificadas que ativaram opt-in específico para a Bolsa**. Lojas não verificadas, não opt-in, compras de itens sem preço válido e avaliações **não** entram no índice. Avaliações ficam só na reputação, para evitar manipulação.

**Ativos e regras de listagem:**

| Tipo | Ticker (exemplo) | Universo | Condição mínima para listar |
|---|---|---|---|
| Global | `ETG` | Toda a economia observada no EarthMC + lojas opt-in | Sempre listado; índice macro desde a primeira coleta, atividade entra quando houver cobertura |
| Nação | `N-<código>` (ex.: `N-FRA`) | Nações do snapshot | ≥ 5 residentes e ao menos 1 snapshot válido (limiares configuráveis); deduplicar tickers com sufixo se colidir |
| Town | `T-<código>` | Towns do snapshot | ≥ 5 residentes **ou** possuir loja verificada opt-in na Bolsa |
| Loja | `S-<código>` | Lojas `Verificada` com `index_opt_in=true` | Verificada e opt-in na Bolsa; o ativo nasce na data do opt-in |

Códigos de ticker são estáveis por UUID (mudança de nome não muda o ticker; nome de exibição atualiza). A data-base de cada ativo é a primeira observação válida (ou data comum do seed, quando houver série real importada) e todos começam em 100. Comparações entre ativos mostram sempre a data-base e a cobertura. Ativos sem dados suficientes ficam “não listados” ou em estado “cobertura insuficiente”, não com série inventada.

**Fórmula do índice (v1 — pesos iguais entre dimensões disponíveis):**

Para o ativo `a` no instante `t`, cada dimensão `j` disponível tem valor agregado `x_j(t)`. Calcula-se o crescimento relativo à data-base `t0`:

`r_j(t) = x_j(t) / x_j(t0)`

O nível é a média geométrica ponderada das dimensões disponíveis, com pesos renormalizados quando falta uma dimensão:

`L_a(t) = 100 × ∏_j r_j(t)^{w_j(t)}` — com `w_j(t)` normalizado para somar 1; `Σ w_j(t) = 1`.

Dimensões para **Global, Nação e Town**:

| Dimensão | `x_j(t)` | Observação |
|---|---|---|
| Capital observado | Σ saldos virtuais dos jogadores da entidade + cofres institucionais da town/nação (sem duplicar a mesma entidade) | Pode ser volátil por entradas/saídas de ouro; é saldo observado, não PIB |
| População | residentes na entidade | Vem do snapshot oficial |
| Território | townBlocks | Vem do snapshot oficial |
| Atividade registrada | receita bruta de vendas das lojas opt-in da entidade nos últimos 30 dias | Só entra com cobertura mínima (ex.: ≥ 2 lojas ativas e ≥ 5 transações no período); caso contrário fica fora e o índice é rotulado `cobertura: macro` |
| Oferta em estoque | valor do estoque disponível das lojas opt-in a preço unitário observado (itens sem preço válido ficam fora) | Só entra junto com a dimensão de atividade e se houver preço observado |

Dimensões para **Loja** (índice de saúde operacional da loja, não valuation):

| Dimensão | `x_j(t)` | Observação |
|---|---|---|
| Receita bruta 30d | Σ total recebido em `ShopSoldItem` nos últimos 30 dias | Nunca chamar de lucro |
| Unidades vendidas 30d | Σ quantidades vendidas no período | Separar de nº de transações |
| Clientes únicos 30d | contagem agregada de compradores distintos | Sem nomes; exibido como contagem |
| Estoque ofertado | valor do estoque ativo a preço unitário observado | Sem preço válido, dimension unavailable |
| Disponibilidade | `1 − horas_em_ruptura / horas_observadas` no período | Requer snapshots suficientes; se não houver, fica fora |

Regras de ausência de dados: dimensão sem base > 0 ou sem cobertura é **excluída** e os pesos das restantes são renormalizados; nunca preencher com zero ou valor sintético. O índice guarda a versão da metodologia (`methodology_version`) e o mapa de dimensões usadas, para que uma mudança de pesos não reescreva o passado sem registro (retrocompatibilidade ou recálculo versionado).

**Candles OHLC, volume e “pregão”:**

- Barra padrão de **1 h** no fuso `America/Sao_Paulo` para ativos com atividade; ativos macro-only refletem a última coleta (6 h) e podem aparecer planos entre snapshots — mostrar “sem nova coleta neste intervalo”, não fabricar oscilação.
- Para cada barra: `open` = primeiro nível observado no bucket; `close` = último; `high/low` = máximo/mínimo dos níveis realmente observados; se só houve uma observação, `O=H=L=C` (barra sem oscilação). Nível corrente é provisório até o fechamento da barra; barra finalizada após 5 min de carência; eventos atrasados dentro da carência recalculam a barra; depois disso, correções geram uma nova versão/nota, não reescrevem silenciosamente.
- `volume_gold` = soma real de vendas registradas das lojas opt-in no bucket; `volume_units` e `trades` = unidades e transações reais. Para ativo sem lojas opt-in, volume é `—`/zero “sem volume rastreado”, nunca estimado. Volume de índice não é turnover de ações.
- `força do mercado` = proporção de componentes com variação positiva, negativa e estável no período, com `n` de componentes; “altas/baixas” só entre ativos com variação válida. Para ativos macro-only, mostrar cobertura e não chamar de “negociação”.
- Fechamento diário às 00:00 `America/Sao_Paulo`; sessão contínua 24/7, mas os dados mudam somente quando chegam snapshot/SSE. Finais de semana e feriados não são inventados.
- Indicadores auxiliares opcionais: média móvel (ex.: 7 barras e 30 barras) só depois de haver barras suficientes; drawdown a partir do topo; faixa de 52 semanas quando houver histórico. Sem RSI/MACD ou sinais de compra/venda que aparentem recomendação.

**Anti-manipulação e qualidade estatística:**

- Lojas manuais e lojas sem opt-in na Bolsa ficam fora. Um usuário pode inflar volume com vendas artificiais? O motor deve sinalizar anomalias (mesmo comprador/vendedor recorrente, picos muito acima do padrão da loja) e permitir excluir/marcar eventos suspeitos sem apagar o histórico auditável; nunca usar avaliações para compensar.
- Vendas de itens sem preço unitário válido, quantidade zero/negativa ou evento duplicado são descartadas. Outliers de preço/volume são winsorizados nos agregados de mercado (não nos saldos macro) e documentados; sempre mostrar `n` e cobertura.
- Para Agregados de nações/towns, capital e população são somas reais; para Atividade, usar apenas lojas opt-in elegíveis. Exibir a cobertura em todo card e detalhe: “macro” / “macro + X lojas” / “amostra insuficiente”.
- Piso de privacidade: não publicar métricas de atividade de região que identifiquem transações de uma única pessoa; exigir o limiar de lojas/eventos e nunca expor nomes de compradores. O opt-in da loja é explícito e revogável; ao sair, o ativo da loja é arquivado (histórico permanece agregado/auditável conforme política).
- **Sem manipulação por seed:** o seed histórico real (25/10–15/11 etc.) só popula barras nas datas reais de coleta; não interpolar barras diárias entre snapshots. O histórico de cada ativo começa na primeira observação real (ou na data do opt-in).

**Limitações a exibir na Metodologia e no detalhe:**

- É uma amostra do EarthMC: opt-out, ouro físico fora dos saldos e lojas não conectadas não aparecem; portanto o índice não representa toda a economia.
- Índice sintético não é preço de mercado, não é ação, não é cotação em gold e não garante liquidez ou resgate. Nível/variação não são recomendação de investimento.

---

---

## 6. Arquitetura técnica recomendada

### 6.1 Visão geral

```
EarthMC API v4
   │  Bearer key, rate governor, Retry-After, backoff
   ▼
Worker Python (adaptado de earthmc-economia)
   ├─ coletor macro (server/players/towns/nations) ──► snapshots + status de towns
   ├─ coletor por usuário (/shop) + SSE (/events)  ──► shops + activity_events privados
   ├─ diretório: /location em lote + status de town ──► town/nação, rota de TP e selo
   ├─ verificador: conexão + /shop recente + correspondência ──► verified/unverified
   ├─ agregador: avaliações (bayesiana), mercado/índice de preços, expiração/retenção
   └─ motor da Bolsa: observações → OHLC + volume + cobertura → market_bars (100% local)
   ▼
PostgreSQL (Supabase) + Auth (Google) + RLS + Storage opcional
   ▼
Next.js (App Router, TypeScript) — Dashboard, Bolsa, Lojas, detalhe, avaliações, tabelas, gráficos
```

**Por que separar o worker:** SSE é conexão longa, o rate limit é global por chave e o site não pode depender de clique para coletar. O worker mantém fila, governa requisições e grava no banco; o Next.js só lê cache/agregados. O diretório público usa o cache de towns/`/location`; abrir uma página de loja, copiar o comando de TP ou carregar avaliações **não** gera requisição à API do EarthMC. O motor da Bolsa lê apenas snapshots/eventos já persistidos: calcular índices ou abrir a página `Bolsa` **também não** gera request novo à API oficial.

**Por que manter Python no worker:** reaproveita diretamente `coletar.py`, `snapshot.py`, `comparar.py`, `economy` (Gini, Lorenz, distribuição, variação), os testes de fórmulas e os snapshots locais. O Next.js cuida da experiência web. Se no futuro quisermos um único runtime, a lógica pura pode ser portada para TypeScript sem mudar o contrato de dados.

### 6.2 Stack

- **Web:** Next.js (App Router) + TypeScript + Bun; CSS Modules/Tailwind v4 com tokens próprios (sem tema shadcn padrão); gráficos em Visx/D3 scales ou SVG próprio para controle total; tabelas com paginação server-side.
- **Banco/Auth:** Supabase Postgres + Google OAuth (magic link como fallback) + RLS; service role apenas no servidor/worker.
- **Worker:** Python 3.12+, `httpx`, `httpx-sse`, `psycopg`, scheduler (APScheduler ou loop próprio), logs estruturados.
- **Hospedagem sugerida:** Vercel para o Next.js + Railway/Fly/VPS para o worker + Supabase. Alternativa auto-hospedada: Docker Compose (web + worker + Postgres) para quem não quiser dependências externas.
- **Sem npm global:** usar `bun` (já instalado) no fluxo de desenvolvimento.

### 6.3 Integração com o projeto base `earthmc-economia`

- Copiar/adaptar os scripts para `worker/earthmc/` mantendo nomes e testes; não reescrever as fórmulas sem teste de paridade.
- Atualizar `HEADERS` para incluir `Authorization: Bearer <EARTHMC_API_KEY>` e tratar 401/403/429.
- Trocar `PAUSA` de 0,45 s por ritmo configurável (ex.: 0,8–1,0 s, ≈60–75 req/min), mantendo lotes de 100.
- Manter a união de nomes antigos para lidar com opt-out e a distinção `listado`/`não listado`.
- Salvar snapshots no Postgres (além de export JSON opcional) e calcular agregações no worker; o site não recalcula 45 mil linhas no browser.
- Importar como seed os snapshots reais existentes (`/home/scx/earthmc-economia/data` e backups), marcando a data e a origem. Não gerar dados sintéticos como se fossem reais.
- No coletor de towns, incluir `status` no template para guardar `isPublic` e `canOutsidersSpawn` (insumos do resolvedor de TP).
- Resolver coordenadas de lojas em lote com `/location` (uma chamada com várias coordenadas; confirmar limite do lote na OpenAPI), cachear por coordenada arredondada e enriquecer com town/nação do snapshot. Não consultar por page view.
- A verificação de selo é uma reconciliação periódica: conexão `active` + última sincronização dentro da janela + loja presente no `/shop` + correspondência de `location`/item/tipo. Guardar transições em `verification_events`.
- O motor da Bolsa (`worker/index_engine.py`) consome `server_snapshots`, `entity_snapshots`, `shop_listing_items` e `activity_events` já gravados; nunca chama a API do EarthMC e não depende de page view. O seed histórico real vira apenas observações nas datas reais de coleta (sem interpolar barras).

### 6.4 Modelo de dados inicial (Postgres)

- `profiles` — id do usuário, nome, avatar, preferências, criado em.
- `earthmc_connections` — user_id, player_uuid, player_name, `key_ciphertext`, `key_iv`, `key_tag`, `key_last4`, status (`active`, `needs_rekey`, `revoked`), `last_shop_sync_at`, `next_shop_sync_at`, `sse_status`, `last_error_code`.
- `server_snapshots` — timestamp, versão, online, residents, towns, nations, townblocks, payload resumido.
- `entity_snapshots` — tipo (player/town/nation), snapshot_id, nome, uuid, balance, população, blocos, atributos relevantes; índices por snapshot e nome.
- `snapshots` / `macro_history` — data, agregados (total, média, mediana, Gini, top1, top10, totais por classe) para séries.
- `shops` — **dados privados sincronizados**: connection_id, chave lógica (dimensão + coordenadas + item + tipo), item, item_name, preço, amount, stock, type, localização, atualizado em.
- `activity_events` — connection_id, event_type, item, preço, amount, quantidade recebida, total calculado, buyer/seller, localização, timestamp do evento, `dedupe_key`, `read_at`.
- `shop_directory_entries` — **diretório público**: id, slug, owner_user_id (nullable), connection_id (nullable), `source` (`earthmc_api` | `manual`), `display_name`, `description`, `status` (`published` | `hidden` | `removed` | `closed`), `verification_status` (`verified` | `unverified`), `verified_at`, `last_verified_sync_at`, `verification_method`, `town_uuid/name`, `nation_uuid/name`, `x/y/z`, `world`, `can_outsiders_spawn`/`is_public` (com data), `access_resolved_at`, contato opcional, `created_at`, `updated_at`. Para `earthmc_api`: unique por `(connection_id, shop_key)`; para `manual`: unique lógico por coordenada arredondada + item principal + tipo (conflito vira alerta de duplicidade). **Opt-ins separados:** `directory_published` (aparecer no diretório público) e `index_opt_in`/`index_opt_in_at` (participar da Bolsa); ambos começam `false` e são revogáveis independentemente. Somente lojas `verified` com `index_opt_in=true` alimentam índices e viram ativo `S-*`.
- `shop_listing_items` — entrada do diretório, item, item_name, type (`selling`/`buying`), price, amount, `unit_price`, stock, `is_approximate` (manual), updated_at. Para lojas verificadas é derivado do `/shop`; para manuais é preenchido pelo autor e marcado como aproximado.
- `shop_verification_events` — entry_id, from_status, to_status, reason, connection_id, created_at; trilha de auditoria do selo.
- `shop_reviews` — id, entry_id, reviewer_user_id, reviewer_player_uuid (nullable), rating 1–5, body (<=500), tags[], `status` (`published` | `hidden` | `removed`), created_at, updated_at; unique parcial `(entry_id, reviewer_user_id)` para avaliação ativa; constraint/aplicação impede owner avaliar a própria loja.
- `shop_review_responses` — review_id, owner_user_id, body, created_at; uma resposta por avaliação.
- `shop_review_reports` / `shop_reports` — denunciante, alvo, motivo, detalhe, status de moderação.
- `shop_rating_aggregates` — entry_id, n, raw_avg, bayes_avg, distribuição por estrela, updated_at; mantido por trigger/job (não recalcular todo o diretório no request).
- `price_observations` — item, preço unitário, tipo, quantidade, snapshot/coleta, connection_id (para agregados opt-in), timestamp.
- `market_aggregates_daily` — item, dia, mediana, p25, p75, melhor bid/ask, spread, volume, nº de lojas/observações.
- `index_methodologies` — versão, pesos por dimensão/tipo de ativo, limiares de cobertura e lista de dimensões; changelog e vigência (`effective_from`). Nenhum recálculo muda barras antigas sem versionar.
- `market_assets` — id, `kind` (`global` | `nation` | `town` | `shop`), `ref_uuid` (nullable para global), `ticker` único, `slug`, `display_name`, `status` (`active` | `insufficient_coverage` | `delisted` | `archived`), `base_at`, `base_level=100`, `methodology_version`, `shop_entry_id`/`connection_id` quando loja, `listed_at`, `delisted_at`.
- `market_asset_components` — asset_id, componente (loja/town/nação), peso ou métrica, `as_of`, usado para explicar “de onde veio” o índice; nunca expõe compradores.
- `index_observations` — asset_id, ts, level NUMERIC, dimensões usadas (`jsonb`), valores por dimensão, cobertura (`jsonb`: nº lojas, jogadores, eventos, fontes), `n_components`, `is_provisional`, `computed_at`. Base para auditoria e recálculo.
- `market_bars` — asset_id, `interval` (`1h`/`1d`), `bucket_start`, open/high/low/close NUMERIC, `volume_gold`, `volume_units`, `trade_count`, `no_new_data` (barra plana por ausência de atualização), `n_components`, cobertura resumida, `methodology_version`, `finalized_at`; unique `(asset_id, interval, bucket_start)`.
- `market_sync_state` — asset_id, última observação, última barra finalizada, erro, status; controle de idempotência do motor.
- `market_watchlist` — user_id, asset_id, created_at; unique `(user_id, asset_id)`. Privada.
- `market_anomaly_flags` — evento/loja, tipo (wash trade suspeito, pico, quantidade inválida), status, revisão; permite tratar manipulação sem reescrever silenciosamente.
- (Fase futura, fora do MVP) `paper_accounts`, `paper_orders`, `paper_trades` — somente se carteira simulada for aprovada; dinheiro fictício e nenhuma relação com gold real.
- `sync_jobs` / `request_log` — fila, tentativas, próxima execução, custo de requisições, erros; permite provar o rate limit.
- `moderation_actions` — moderador, alvo, ação, motivo, timestamps.

Índices mínimos: `(connection_id, timestamp desc)` em eventos; `(item, timestamp)` em preços; `(snapshot_id, tipo)` e `(tipo, nome)` em snapshots; unique em `dedupe_key`; em diretório `(status, verification_status)`, `(town_uuid)`, `(nation_uuid)`, slug único; busca trigram/FTS em nome/descrição; em avaliações `(entry_id, created_at desc)` e `(entry_id, rating)`; na Bolsa `market_assets(ticker)` único, `(kind, status)`, `market_bars(asset_id, interval, bucket_start desc)`, `index_observations(asset_id, ts desc)` e `market_watchlist(user_id)`. Retenção inicial: snapshots macro semanais/históricos leves; eventos detalhados do usuário conforme política (ex.: 12 meses), com opção de exclusão; observações/barras da Bolsa são agregados e permanecem enquanto o ativo existir; eventos brutos ligados a lojas seguem a política de 12 meses (barras históricas continuam após a expiração do dado bruto). Avaliações e diretório mantidos enquanto publicados, com exclusão/anonimização sob solicitação.

### 6.5 Cadência de requisições (“aumentar o tempo”)

Interpretação recomendada: **o site deve consultar a API oficial com menos frequência, com cache e agendamento**, para não competir com o jogo nem estourar o limite. O browser nunca chama a API do EarthMC; só lê o banco/cache.

| Job | Frequência padrão | Requisições | Observação |
|---|---|---|---|
| Pulso do servidor | a cada 10 min | 2 (`/`, `/online`) | Só contadores; jitter de ±60 s; se falhar, mantém último valor e marca “desatualizado” |
| Snapshot macro completo | a cada **6 h** (configurável até 12 h) | ~560 em lotes de 100 | ~6–9 min a ~70 req/min; 4×/dia; substitui o refresh de 30 min do protótipo antigo |
| Sincronização de lojas por usuário | a cada **75 min** por chave (cooldown de 60 min + jitter) | 1 POST `/shop` | Sem polling por page view; botão manual só libera quando a janela permitir |
| SSE de eventos por usuário | contínuo | 1 conexão longa | Vendas/compras em tempo quase real; reconectar com backoff; fallback para sync se cair |
| Resolução de localização das lojas | junto ao sync `/shop` e ao snapshot macro | `/location` em lote | Cacheia town/nação/coordenada e flags de spawn; nunca por page view do diretório |
| Verificação, expiração e médias | jobs locais (ex.: a cada 15 min / por transição) | 0 | Reavalia selo com dados já sincronizados; sem request extra |
| Agregação de mercado/índice de preços/avaliações | 1×/dia após snapshots + incremental em avaliações | 0 (cálculo local) | Só publica com amostra mínima; não faz request extra |
| Motor da Bolsa: observações e barras | após cada snapshot/SSE (debounce curto) + consolidação a cada 5 min | 0 | Lê somente banco local; barra 1h provisória → finalizada após 5 min; fechamento diário 00:00 BRT |

Governança:

- Token bucket global com orçamento < 180/min (padrão 75–90/min) e margem de segurança; prioridade para SSE/conexões de usuário, sem deixar macro starvation.
- Backoff exponencial + `Retry-After` em 429/5xx; 401/403 não entram em retry infinito: marcam `needs_rekey` e pausam a chave.
- Agendador com jitter, idempotência e lock (`FOR UPDATE SKIP LOCKED` ou lock de job); um restart não dispara rajada.
- Toda chamada manual do usuário é desabilitada quando `now < next_shop_sync_at`; a UI mostra “próxima sincronização em X min”.
- Variáveis de ambiente: `EARTHMC_API_KEY` (worker), `MACRO_REFRESH_HOURS=6`, `SERVER_PULSE_MINUTES=10`, `SHOP_SYNC_MINUTES=75`, `REQUEST_BUDGET_PER_MIN=80`, `SSE_ENABLED=true`, `INDEX_BAR_MINUTES=60`, `INDEX_FINALIZE_GRACE_MINUTES=5`, `INDEX_MIN_TOWN_RESIDENTS=5`, `INDEX_MIN_ACTIVITY_SHOPS=2`, `INDEX_MIN_ACTIVITY_TRADES=5`.

### 6.6 Segurança e privacidade

- **Nunca** mandar a API key de volta ao navegador depois de salva; não colocar em query string, localStorage, logs ou mensagens de erro.
- Criptografia em repouso AES-256-GCM com chave-mestra em variável de ambiente (`KEY_ENCRYPTION_SECRET`); guardar IV/tag; rotação de chave documentada.
- Acesso direto do cliente ao banco bloqueado por RLS; `service_role` só no servidor. A chave só é decriptada no worker no momento do request.
- Aviso claro no onboarding: a chave permite consultar dados do próprio jogador, lojas e SSE; não move dinheiro/itens, mas quem a possui pode ler dados permitidos. Explicar como revogar no jogo (`/api key remove` ou equivalente) e oferecer “desconectar” no site.
- Dados pessoais sensíveis: nomes de compradores são visíveis apenas para o dono da loja; agregação pública só com opt-in explícito, sem nomes, com amostra mínima (ex.: `n ≥ 5` lojas/itens) e possibilidade de sair.
- Diretório público: publicação só por opt-in do dono para lojas `earthmc_api`; lojas manuais são públicas por natureza e devem deixar claro que são enviadas pela comunidade. Não expor e-mail/contato privado sem consentimento; contato é opcional e pode ser um campo público separado.
- Avaliações: autorização no servidor (não só esconder botão), bloquear autoavaliação por user_id e player_uuid vinculado, sanitizar texto, limitar tamanho, permitir edição/exclusão apenas do autor, registrar moderação, aplicar rate limit e detecção de abuso. Nunca confiar em HTML vindo do cliente.
- Verificação: somente o worker/servidor altera `verification_status`; RLS impede o usuário de fazer `UPDATE` direto no selo. O selo não pode ser comprado, votado ou influenciado por avaliações.
- Rotas de TP são texto derivado de dados validados (nome de town/nação escapado antes de renderizar/copiar); não aceitar comando livre do usuário como se fosse oficial.
- Bolsa: `index_opt_in` é consentimento separado do diretório e do uso privado; somente o worker calcula `market_*` (RLS de escrita bloqueada para cliente). Público vê apenas níveis, barras, cobertura e agregados; watchlist é privada. Nunca expor identidade de compradores, listas de clientes ou eventos brutos de outra loja. Nenhum endpoint permite ao cliente definir preço/volume de índice. Avisos de “índice sintético, não é ação nem recomendação” no detalhe e na Metodologia.
- Anomalias de Bolsa (wash trading, picos, eventos inválidos) são marcadas para revisão e podem ser excluídas do cálculo com trilha de auditoria; não há correção silenciosa de barras já finalizadas (correção gera versão/nota).
- Headers de segurança (CSP, HSTS, X-Content-Type-Options), CSRF nas ações, rate limit nas rotas do próprio site, validação de entrada com Zod/Pydantic.
- Aviso legal visível: projeto de fã, não afiliado à EarthMC, Mojang ou Microsoft; não copiar marca, código ou identidade visual do ShopWatch.

### 6.7 Motor da Bolsa: pipeline, cálculo e API

**Pipeline (tudo local, sem request à EarthMC):**

1. **Entrada:** após cada snapshot macro, cada lote de evento SSE (debounce de ~2 min) e após mudança de opt-in/verificação, o motor seleciona os ativos afetados.
2. **Observação:** recalcula `L_a(t)` pela fórmula da seção 5.4 usando somente fontes elegíveis; grava `index_observations` com dimensões usadas, cobertura, `n_components`, versão da metodologia e flag de provisório.
3. **Barra:** agrega observações no bucket de 1h (`open`, `high`, `low`, `close`), calcula volume real a partir de `activity_events` elegíveis (`selling`; compras não entram como receita/volume de venda, mas podem ser exibidas separadas), marca `no_new_data` quando não houve nova observação; mantém barra corrente provisória e finaliza após 5 minutos de carência. Consolida `1d` com fechamento às 00:00 `America/Sao_Paulo`.
4. **Explicabilidade:** atualiza `market_asset_components` com os componentes que mais contribuíram (lojas/towns); para loja, itens e fundamentos. Nada de dados de compradores.
5. **Qualidade:** valida invariantes (`low ≤ open,close ≤ high`; volume ≥ 0; nível finito; sem barra antes da data-base); flags de anomalia e logs estruturados. Falha em um ativo não bloqueia os demais.
6. **Leitura:** o Next.js consulta views materializadas/SQL paginado; gráficos recebem séries já agregadas, nunca 45 mil linhas. Cache HTTP curto para barras finalizadas e `no-store` para a barra corrente.

**APIs internas sugeridas (server-side):**

- `GET /api/bolsa/overview?scope=global|nation|town|shop&period=24h|7d|30d|90d|all&sort=...` → cartão do índice, breadths, lista paginada de ativos, cobertura.
- `GET /api/bolsa/assets/[ticker]?period=...` → nível, variação, barras OHLC + volume, fundamentos, cobertura, componentes, eventos.
- `GET /api/bolsa/assets/[ticker]/bars?interval=1h|1d&from=&to=` → barras para o gráfico (limite máximo defensivo).
- `GET/POST/DELETE /api/bolsa/watchlist` → exige sessão; só o próprio usuário lê/escreve.
- `POST /api/lojas/[id]/index-opt-in` → exige owner verificado; altera apenas o opt-in; o worker cria/arquiva o ativo e reavalia cobertura.
- Admin/moderação: ver anomalias, reprocessar ativo, arquivar/delisar loja; toda ação auditada.

**Motor de candles e render:**

- `index_engine.py` em Python puro (sem dependências pesadas): funções puras para dimensões, médias geométricas, agregação OHLC e cobertura — testáveis com fixtures.
- Frontend: componente de candlestick em SVG/D3 scales (ou Visx) com eixo de tempo, tooltip OHLC/volume/cobertura, volume em painel separado alinhado ao tempo, brush/período, zoom por teclado e tabela alternativa. Sparklines nos cards usam apenas barras reais; sem animação de “ticker tape” piscando.
- “Sem atividade” / “cobertura macro” / “histórico insuficiente” são estados de primeira classe; não esconder ausência de dados atrás de candles gerados aleatoriamente.

**Seed e migração:**

- Popular observações/barras iniciais apenas com snapshots reais existentes (datas reais, sem interpolação). Ativos de loja só existem após opt-in real; não criar lojas fake para demonstrar o gráfico. Para o modo demo local, usar dataset marcado como “demo” separado e nunca publicado em produção.
- Recalcular tudo com `methodology_version` nova é possível via job; barras antigas permanecem ligadas à versão anterior até migração explícita.

---

---

## 7. Processo de design com a skill huashu-design

### 7.1 Princípios que o design deve seguir (anti-AI-slop)

- Nada de roxo/azul neon genérico, gradientes decorativos, emojis como ícones, cards arredondados com borda colorida à esquerda, ilustrações SVG desenhadas para “representar” cenas ou personagens, estatísticas decorativas ou quotes inventados.
- Tipografia com caráter: display próprio + corpo legível + monoespaçada para números; **não** usar Inter/Roboto/Arial como display.
- Fonte da verdade visual: dados reais e ativos oficiais do EarthMC; não inventar texturas nem imagens de banco de imagens sem relação com o conteúdo.
- Densidade calibrada: é um produto de dados; cada gráfico deve carregar informação real. Nada de ícones decorando cada título.
- Um detalhe assinatura levado a 120% (ex.: anotação editorial no gráfico de Lorenz, ou mapa/globo com leitura econômica), restante em 80%.
- Identidade própria “EconomyTracker”; o logo/globo oficial do EarthMC pode ser usado como ativo de referência com atribuição e disclaimer de fã, nunca para sugerir endosso oficial.
- **Confiança sem gamificação barata:** selos “Verificada” e “Não verificada” com texto/ícone/descrição (não só cor), avaliações com estrelas legíveis e foco por teclado, aviso claro da diferença entre selo (origem dos dados) e nota (opinião). Sem “troféus”, “premium”, contadores fake ou pressão visual para avaliar.
- **Rota honesta:** o painel “Como chegar” mostra comando, condição e coordenadas de forma escaneável; deixa evidente que o TP leva ao spawn e que o trajeto até a loja é no mapa. Sem prometer `/tp` para coordenada.
- **Bolsa sem fantasia de Wall Street:** nada de verde/vermelho neon sobre preto genérico, terminal clone de TradingView/Bloomberg, fita de cotações piscando, números aleatórios, “lucro garantido”, toasts de negociação ou botões de compra/venda fictícios. Candlestick é um gráfico de dados reais; usar a linguagem visual das direções (papel/tinta, board público ou instrumento de precisão), com cor + forma/sinal para alta/baixa e estados honestos de “sem atualização”/“cobertura macro”.

### 7.2 Assets e referências

- Baixar e registrar em `docs/brand-spec.md`: logo oficial (`https://earthmc.net/img/logo.avif`), imagens oficiais úteis do site (`dynglobe.webp` para o contexto de mapa; `minecraftmarketwithplayers.avif` para a área de mercado), paleta extraída do CSS oficial, tipografia do site oficial. Não usar as imagens como simples decoração: mapa/globo entra onde ajuda a localizar a economia; imagem de mercado na entrada da seção de lojas.
- Itens do Minecraft: começar com nomes tipográficos e, se usarmos sprites, usar pacote/atribuição adequados — nunca desenhar “item” em SVG tosco. Sem licença clara, manter apenas texto.
- O ShopWatch serve como **referência de funcionalidades**, não de identidade visual. Não copiar logo, textos ou CSS.

### 7.3 Três direções visuais reais (entregáveis antes do frontend final)

Conforme a skill, fazer uma rodada de exploração com o mesmo conteúdo real (dados do snapshot local e dados de exemplo claramente marcados quando necessários) e três lógicas distintas. Cada direção vira um HTML/CSS navegável em `design-demos/`, com screenshot desktop (1440×900) e mobile (390×844):

1. **Atlas Econômico** — editorial-cartográfico. Papel quente, tinta escura, verde-floresta + ferrugem; serifada de display com sans de leitura e mono para números; mapas/globo oficiais como ponto de partida; anotações como margens de um relatório econômico.
2. **Mercado Aberto** — praça pública/recibos. Fundo claro arenoso, verde profundo e terracota; display sans robusta, blocos de tabela densos, “board” de cotações e detalhes de loja; sensação de mercado vivo sem parecer dashboard SaaS.
3. **Instrumento de Precisão** — observatório técnico. Osso/branco, tinta quase preta, um acento sinal (âmbar ou laranja queimado), réguas finas, tipografia condensada/mono, alta densidade com muito ritmo; zero neon e zero estética GitHub-dark.

Cada direção deve demonstrar também os novos componentes (mesmo usando dados de exemplo claramente marcados quando não houver série real): card de loja com selo, página de detalhe com “Como chegar” + comando de TP, bloco de avaliações com distribuição de estrelas e formulário de avaliação, e a **Bolsa** — visão geral com candlestick do Índice Global + board de ativos e detalhe de um ativo com OHLC/volume/cobertura. O usuário escolhe uma direção ou mistura (ex.: dados do Atlas + componentes do Mercado Aberto). Só então vem o polimento final. Critérios de avaliação: clareza dos gráficos, leitura mobile, personalidade, acessibilidade e fidelidade econômica.

### 7.4 Checklist de design/UX

- Login não bloqueia o dashboard público.
- Onboarding explica o que é a chave e o que ela pode/não pode fazer antes de pedir.
- Toda tela de dados tem estado vazio, carregando, erro e desatualizado.
- Gráficos possuem legenda, unidade, fonte, período e tabela/descrição alternativa.
- Mobile: alvos ≥ 44 px, corpo ≥ 16 px, tabelas com scroll horizontal controlado, navegação por abas.
- Foco visível, contraste AA, `prefers-reduced-motion` respeitado.
- Playwright: screenshots, teste de clique nas abas, filtros, onboarding fake e checagem de `pageerror = 0`.
- Diretório: badges com texto e contraste; filtros e busca funcionando; página de loja com coordenadas, mapa e comando de TP copiável; estado sem lojas e estado de verificação expirada.
- Avaliações: estrelas acessíveis (radio group/teclado), resumo com `n`, formulário com erro/limite e lista de comentários; sem nota quando vazia; sem self-review visível ou aceito no servidor.
- Mobile: painel “Como chegar” não esconde o comando nem o torna alvo < 44 px; tabela de itens vira lista/cartões legíveis.
- Bolsa: candlestick com tooltip OHLC + volume + cobertura, períodos funcionando (incluindo “histórico insuficiente”), tabela alternativa acessível, legenda de cores/sinais, destaque de barras sem atualização, board de ativos legível no mobile (tabela vira cartões/listas) e disclaimer visível. Sem fita piscando e sem botão de compra/venda no MVP.

---

## 8. Fases de implementação e entregáveis

| Fase | Trabalho | Entregáveis | Estimativa (1 dev + agente) |
|---|---|---|---|
| 0. Alinhamento | Confirmar perguntas abertas; recolher assets oficiais e `product-facts.md`/`brand-spec.md` | Decisões registradas, assets locais, escopo fechado | 0,5 dia |
| 1. Fundação de dados | Scaffold do projeto, Postgres/migrações, auth, cofre de chaves, worker adaptado de `earthmc-economia`, rate governor, seed dos snapshots reais | Worker coletando em cadência lenta, testes unitários de API/fórmulas, schema aplicado | 2–3 dias |
| 2. Exploração visual | Três direções HTML/CSS em `design-demos/`, incluindo diretório, selo, avaliações e “Como chegar”; screenshots; rodada de escolha | 3 links + screenshots; direção escolhida | 1–2 dias |
| 3. Portal público | Overview, desigualdade/Lorenz, rankings, explorador, metodologia, responsividade | Site público navegável com dados reais em cache | 2–3 dias |
| 4. Área do jogador | Onboarding, validação de jogador, Minhas lojas, Atividade via SSE + sync, configurações, revogação, toggle de publicação no diretório | Paridade com ShopWatch + estados de erro/cooldown | 3–4 dias |
| 5. Diretório, selos, TP e avaliações | Página Lojas + detalhe; `/location` em lote e cache de town/nação; resolvedor `/t spawn`/`/n spawn` com pré-requisitos + mapa; verificação via API e expiração; cadastro manual não verificado + reivindicação; avaliações, média bayesiana, respostas, denúncias e moderação mínima | Diretório público funcional com selos, comando de TP copiável, mapa e avaliações com `n` | 4–5 dias |
| 6. Bolsa de índices | Ativos globais/nação/town/loja; opt-in de índice; motor de observações + fórmula versionada + cobertura; barras OHLC/volume; fechamento diário; seed real sem interpolar; API de overview/detalhe/barras/watchlist; telas `/bolsa` e `/bolsa/<ticker>` com candlestick, board, fundamentos, componentes e estados vazios | Bolsa navegável com gráficos de candles, volume real, board por escopo, watchlist e metodologia explicada | 4–5 dias |
| 7. Camada econômica avançada | Normalização por unidade, spread, liquidez, fluxo líquido, taxa de ruptura, HHI, eventuais cotações opt-in e índice de preços com cobertura mínima | Gráficos e tabelas adicionais explicados na Metodologia | 2–3 dias |
| 8. QA, segurança e deploy | Testes E2E, RLS, vazamento de chave, moderação/abuso, integridade/manipulação da Bolsa, acessibilidade, performance, deploy, README e runbook | Build de produção, checklist assinado, documentação | 2 dias |

**Marco de valor antecipado:** ao final da Fase 5 há paridade funcional com o ShopWatch, diretório público com selos, TP e avaliações; ao final da Fase 6 a Bolsa de índices está navegável com dados reais e metodologia transparente; Fase 7 aprofunda a análise econômica.

---

## 9. Critérios de aceitação e testes

### 9.1 Dados e economia

- Testes unitários comparam Gini, Lorenz, top 1%/10%, distribuição e variação com os valores dos relatórios Python existentes (ex.: snapshot 25/10/2026: ~45.972 jogadores, Gini ~0,9580, top 10% ~96,15%).
- Preço unitário e total de uma venda em lote são calculados pela mesma regra do evento real; teste com `amount` fracionário de quantidade recebida.
- `429` respeita `Retry-After` e não gera rajada; `401/403` param a chave e mudam o status; opt-out não infla saída de jogadores.
- Nenhuma série é exibida sem `n` e período; índice de preços não aparece abaixo do limiar de cobertura.

### 9.2 Segurança

- Após salvar a chave, ela não aparece em resposta HTTP, DOM, localStorage, logs ou URL.
- RLS impede usuário A de ler conexões/eventos de B; teste automatizado com dois usuários.
- Exclusão de chave remove/anonimiza dados conforme política e interrompe jobs/SSE.
- Cabeçalhos de segurança e rate limit das rotas do site ativos.

### 9.3 UX e qualidade

- Playwright: dashboard público sem login; login; onboarding; abas Minhas lojas/Atividade; filtro de data e tipo; ordenação; estado vazio; revogar chave; mobile; `pageerror = 0`.
- Lighthouse/axe sem erros críticos de acessibilidade; contraste AA; teclado cobre navegação, filtros e abertura de detalhes.
- Gráficos renderizam com 45k+ entidades sem travar o browser (agregação no servidor; paginação no explorador).
- Página de Metodologia explica todas as métricas e limitações em linguagem simples.

### 9.4 Diretório, selos, TP e avaliações

- **Selo:** loja publicada por conexão válida + `/shop` recente + correspondência de coordenada/item/tipo aparece `Verificada`; loja manual aparece `Não verificada`; ao revogar a chave, remover a loja no `/shop` ou expirar a janela de sincronização, o selo verde some e o estado avisa “verificação expirada”. Cliente autenticado não consegue alterar `verification_status` diretamente (teste de RLS/rota).
- **Publicação:** lojas sincronizadas são privadas por padrão; só aparecem no diretório após toggle explícito do dono; despublicar remove da listagem pública e das buscas. Lojas manuais não permitem publicar como verificadas.
- **Duplicidade/reivindicação:** duas contas tentando a mesma coordenada geram alerta de duplicidade; reivindicar loja manual só promove a verificada após validação da API key e correspondência de dados.
- **TP:** teste unitário do resolvedor para town pública/outsider spawn, própria town, nação própria/aliada, sem acesso e wilderness; comandos gerados são apenas `/t spawn <Town>` e/ou `/n spawn <Nation>` conforme o caso. Nenhuma tela contém `/tp <x> <y> <z>`; quando não há acesso, mostra “sem TP direto” com coordenadas + mapa. Comando e mensagem explicam que o TP leva ao spawn, não à loja.
- **Localização:** `/location` é chamado em lote e cacheado; abrir/copiar página de loja não gera chamada à API EarthMC (verificado por log de rede/teste). Coordenadas e link do mapa aparecem no detalhe e no “Como chegar”.
- **Avaliações:** uma avaliação ativa por usuário/loja; editar/atualizar mantém uma; apagar remove do agregado; dono bloqueado de avaliar a própria loja (por user_id e player_uuid vinculado); dono só responde; denúncia registra e moderação oculta; textos com `<script>`/HTML são escapados; limite de caracteres e rate limit testados.
- **Agregado:** com 0 avaliações não mostra nota; com 1 mostra “5,0 · 1 avaliação” (e ranking bayesiano não necessariamente primeiro); teste numérico da fórmula bayesiana; distribuição de estrelas confere com as avaliações publicadas; nenhum texto diz “compra verificada”.
- **Privacidade:** página pública não vaza nomes de compradores de `activity_events` nem e-mails/contatos privados; APIs públicas retornam somente campos do diretório e agregados.

### 9.5 Bolsa de índices, candles e integridade

- **Fórmula:** teste unitário com fixture determinística verifica base 100 na data-base, média geométrica ponderada, normalização dos pesos com dimensão ausente, crescimento correto em cenário de capital/população/atividade conhecidos, rejeição de base zero/valores não finitos e gate de cobertura (`macro` vs `macro + lojas`). Mudança de pesos gera nova `methodology_version` sem reescrever barras antigas.
- **Elegibilidade:** loja manual/não verificada/sem `index_opt_in` não entra no índice nem vira ativo; ao desligar opt-in, o ativo é arquivado e sai do board; lojas verificadas opt-in aparecem como `S-*`; nação/town só listam acima dos limiares; ticker permanece estável após rename.
- **Volume real:** `volume_gold`/unidades/transações vêm somente de `ShopSoldItem` de lojas elegíveis no bucket; compras não entram como volume de venda; evento duplicado/inválido/suspeito não infla; ativo sem lojas opt-in mostra “sem volume rastreado” e não ganha volume sintético.
- **OHLC:** propriedades `low ≤ open,close ≤ high`, `high ≥ low`; barra com uma observação é plana (`O=H=L=C`); barra de 1h/1d respeita `America/Sao_Paulo`; barra provisória vira finalizada após a carência; evento atrasado dentro da carência recalcula; depois disso, correção é registrada, não silenciosa. Seed histórico não cria barras em datas sem coleta.
- **Privacidade:** opt-in da Bolsa é separado do diretório e default `false`; nenhuma API pública retorna nomes de compradores/clientes, eventos brutos de loja nem séries de lojas não opt-in; watchlist só é visível para o dono (RLS testada). Reviews não alteram índice.
- **Rede:** testes do motor da Bolsa e das rotas `/api/bolsa/*` não fazem chamadas à API EarthMC (mock/log de rede); toda a série sai do Postgres local. Página com 45k entidades não carrega linhas brutas no browser.
- **UI/E2E:** Playwright abre `/bolsa`, alterna abas Global/Nações/Towns/Lojas, seleciona períodos, hover/teclado no candle mostra OHLC/volume/cobertura, board filtra/ordena e detalhe exibe fundamentos/componentes/cobertura. Estados “sem dados”, “cobertura macro”, “sem atividade” e “histórico insuficiente” aparecem sem erro; `pageerror = 0`; alta/baixa não dependem só de cor (check de forma/rótulo); mobile e tabela alternativa acessíveis.
- **Anti-manipulação:** teste com vendas repetidas/valor anômalo gera `market_anomaly_flags` e permite excluir do cálculo com auditoria; nenhum endpoint de cliente escreve direto em `market_bars`; não existe trade real nem saldo fictício no MVP.

### 9.6 Operação

- Monitor simples: última coleta, falhas por status, orçamento de requisições/min, conexões SSE ativas, jobs atrasados, fila de denúncias, atraso do motor da Bolsa e barras provisórias presas.
- Runbook no README para: rodar localmente, configurar chave/token, migrar banco, rodar worker, rotacionar segredo, diagnosticar `needs_rekey`.
- Deploy de produção documentado com variáveis de ambiente e backup do Postgres.

---

## 10. Perguntas abertas (confirmar antes de codar)

1. **Chave do EarthMC:** você já tem uma API key para o servidor/coleta? Ela será necessária para testar coleta real e SSE; configurar em `.env` local, não colar no chat.
2. **Cadência:** o padrão sugerido (macro a cada 6 h, pulso a cada 10 min, lojas a cada 75 min, SSE em tempo real) está alinhado com “aumentar o tempo”, ou quer algo ainda mais lento (ex.: macro 12 h)?
3. **Mercado global:** no MVP, manter o mercado público limitado a dados opt-in (podendo ficar vazio no começo) ou adiar essa parte e focar em macro + Minhas lojas? Recomendação: adiar o mercado global de itens para a Fase 7 (Camada econômica avançada); a Bolsa de índices tem fase própria (Fase 6).
4. **Hospedagem:** Vercel + Supabase + worker em Railway/Fly, ou preferência por Docker Compose/VPS próprio? Isso muda o worker de SSE e os custos.
5. **Login:** Google via Supabase é o padrão do ShopWatch; aceita, ou prefere magic link/e-mail ou outro provedor?
6. **Idioma:** pt-BR primeiro (com estrutura para EN depois) ou bilíngue desde o início?
7. **Nome/identidade:** “EconomyTracker” está bom como nome público, ou prefere outro nome/identidade própria?
8. **Conteúdo de marca:** pode usar o logo e imagens oficiais do EarthMC no site de fã com atribuição e disclaimer? Se não, usamos apenas tipografia e dados, sem ativos oficiais.
9. **Cadastro manual de loja:** confirmar que qualquer usuário logado pode cadastrar uma loja como **Não verificada** (com moderação), enquanto o selo **Verificada** exige API key + `/shop` recente? Se preferir, restringimos o cadastro manual a lojas sem API key apenas com aprovação prévia de moderador.
10. **Avaliações:** confirmar o modelo 1–5 estrelas + comentário + tags, uma por usuário/loja, exigindo login e sem prometer “compra verificada”. Quer permitir que o dono responda? (Recomendado: sim, uma resposta.)
11. **Prioridade do diretório:** o diretório público com selos/TP/avaliações entra no MVP logo após a área do jogador (Fase 5), como recomendado, ou você quer que ele venha antes do dashboard macro completo?
12. **Bolsa: só acompanhar ou também “negociar”?** O plano entrega índices, candles, volume, board e watchlist (dados reais, sem dinheiro). Você quer também uma **carteira simulada** com dinheiro fictício para “comprar/vender” cotas dos índices (sem gold real), ou prefere só os gráficos por enquanto? Negociação com gold real fica fora do MVP.
13. **Ativos da Bolsa:** confirmar Global + Nações + Towns + Lojas verificadas opt-in (recomendado)? Ou prefere começar apenas com Global/Nações/Towns e deixar lojas como ativos para depois?
14. **Periodicidade dos candles:** o padrão sugerido é barra de 1h + fechamento diário 00:00 (America/Sao_Paulo), com dados macro atualizando a cada 6h (barras planas entre snapshots) e atividade via SSE. Está bom, ou quer candles diários/semanais para ficar mais “limpo”?
15. **Pesos do índice:** começar com pesos iguais entre as dimensões disponíveis (capital observado, população, território, atividade registrada, estoque) e atividade só entrando com cobertura mínima? É transparente e fácil de explicar; quer outra prioridade (ex.: dar mais peso à atividade das lojas)?
16. **Universo dos dados da Bolsa:** o plano usa os dados públicos do EarthMC como base macro (saldos observados, população, território) e soma a atividade das lojas registradas com opt-in. Prefere assim (recomendado, mais cobertura) ou quer que os índices usem **somente** jogadores/lojas cadastrados no site (amostra menor e mais sensível a poucos participantes)?

---

## 11. Decisões assumidas neste plano

- O repositório remoto não está acessível, mas o clone local `/home/scx/earthmc-economia` é a base válida; os ZIPs em Downloads entram apenas como seed histórico opcional.
- O site precisa de um backend/worker próprio; o coletor existente será adaptado, não descartado.
- A API key é segredo de servidor; nunca será armazenada em localStorage.
- O produto terá identidade visual própria, com o ShopWatch servindo apenas de referência funcional.
- Nenhum dado fictício será exibido como real; amostras pequenas serão rotuladas ou ocultadas.
- O diretório público só lista lojas com opt-in do dono (para lojas sincronizadas) ou cadastro manual identificado; o selo Verificada é derivado apenas de API key válida + sincronização recente e não é um atestado de qualidade.
- Avaliações são opinião da comunidade, exigem login, não equivalem a compra verificada e usam média bayesiana para ordenação; o dono não avalia a própria loja.
- Os comandos de TP exibidos são apenas os suportados pelo EarthMC (`/t spawn`, `/n spawn`), com pré-requisitos e coordenadas; nunca `/tp x y z`.
- A Bolsa do MVP é uma bolsa de **índices sintéticos** (Global, Nações, Towns e Lojas verificadas opt-in) com candles OHLC em pontos, volume real das vendas rastreadas, cobertura explícita e watchlist; não é mercado de ações, não tem book fictício e não movimenta gold real. Carteira simulada fica condicionada à resposta da pergunta 12.
- Somente lojas verificadas com opt-in específico `index_opt_in` alimentam índices; dados macro vêm do snapshot público observado. Nenhuma série é inventada e o seed histórico só ocupa datas reais coletadas.
- A primeira implementação só começa depois de virar o modo de agente (Build) e da confirmação das perguntas abertas.
