-- Remove dados duplicados/repetidos: dimensões e cobertura passam a ficar apenas no último estado do ativo.
alter table public.market_assets add column if not exists latest_level double precision;
alter table public.market_assets add column if not exists latest_ts text;
alter table public.market_assets add column if not exists latest_dimensions_json text;
alter table public.market_assets add column if not exists latest_coverage_json text;

update public.market_assets a
set latest_level = o.level,
    latest_ts = o.ts,
    latest_dimensions_json = o.dimensions_json,
    latest_coverage_json = o.coverage_json
from (
  select distinct on (asset_id) asset_id, ts, level, dimensions_json, coverage_json
  from public.market_observations
  order by asset_id asc, ts desc
) o
where a.id = o.asset_id;

alter table public.market_observations drop column if exists dimensions_json;
alter table public.market_observations drop column if exists coverage_json;
alter table public.market_observations drop column if exists computed_at;

alter table public.market_bars drop column if exists coverage_json;
