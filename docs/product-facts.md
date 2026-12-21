# Fatos verificados (2026-12-20)

- **Repositório base:** `https://github.com/ThiagoSales17/earthmc-economia` retornava 404; clone local usado em `/home/scx/earthmc-economia`, com scripts Python e snapshots. ZIPs em `~/Downloads` forneceram os snapshots de 01/11, 08/11 e 15/11/2026.
- **API oficial:** `https://api.earthmc.net/v4`; sem `Authorization: Bearer <key>` retorna `401` (verificado com curl em 20/12/2026).
- **API key:** criada no jogo com `/api key create`; exigida desde 19/11/2026.
- **Rate limit:** 180 requisições/minuto; 429 deve respeitar `Retry-After`.
- **`/shop`:** retorna apenas lojas do dono da chave; cooldown de 1 hora por chave.
- **SSE `/events`:** requer API key; eventos de loja (`ShopSoldItem`, `ShopBoughtItem`, `ShopOutOfStock`, `ShopOutOfSpace`, `ShopOutOfGold`) chegam apenas ao dono.
- **`balance`:** saldo virtual de `/res`, `/t`, `/n`; ouro físico em inventário/enderchest não entra.
- **Teleporte:** EarthMC não tem `/tp x y z` nem TP jogador→jogador. Comandos: `/t spawn <Town>`, `/n spawn <Nation>`, `/t warp`, `/home`. Acesso depende de spawn público/outsider, própria nação/aliada etc.; o TP leva ao spawn, não à loja.
- **ShopWatch (referência funcional):** login, config de API key/nick/UUID/skin, dashboard de receita/clientes/itens, lista de lojas, atividades com filtros e estados de estoque. “Most profitable” foi corrigido para “maior receita” (sem custo não há lucro).
- **Snapshot seed:** 25/10/2026, 01/11/2026, 08/11/2026, 15/11/2026; último tem 61.258 nomes consultados, 5.899 towns, 250 nações, Gini ~0,962.
