-- Remove índices duplicados que repetem constraints unique / prefixos de índices compostos.
drop index if exists public.idx_obs_asset_ts;      -- duplicado de market_observations_asset_id_ts_key (asset_id, ts)
drop index if exists public.idx_bars_asset_bucket; -- duplicado de market_bars_asset_id_interval_bucket_start_key
drop index if exists public.idx_players_snap;      -- prefixo de idx_players_snap_name / idx_players_snap_balance
drop index if exists public.idx_towns_snap;        -- prefixo de idx_towns_snap_name / idx_towns_snap_balance
drop index if exists public.idx_nations_snap;      -- prefixo de idx_nations_snap_name / idx_nations_snap_balance
