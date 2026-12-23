-- Saldo em ouro observado junto de cada observação/barra macro para calcular "ouro bruto" sem depender da tabela towns (que mantém só 2 snapshots).
alter table public.market_observations add column if not exists gold_balance double precision;
alter table public.market_bars add column if not exists gold_open double precision;
alter table public.market_bars add column if not exists gold_close double precision;
