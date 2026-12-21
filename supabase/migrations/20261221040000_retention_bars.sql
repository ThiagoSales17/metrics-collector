-- Base dimensional preservada mesmo após retenção das observações cruas
alter table public.market_assets add column if not exists base_dimensions_json text;

update public.market_assets a
set base_dimensions_json = o.dimensions_json
from (
  select distinct on (asset_id) asset_id, dimensions_json
  from public.market_observations
  order by asset_id asc, ts asc
) o
where a.id = o.asset_id and a.base_dimensions_json is null;

-- Índices para limpeza por tempo
create index if not exists idx_obs_ts on public.market_observations(ts);
create index if not exists idx_bars_interval_bucket on public.market_bars(interval, bucket_start);
