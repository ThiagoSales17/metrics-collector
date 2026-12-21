-- Localização por item/anúncio para agrupar várias lojas de placas em um único perfil por dono.
alter table public.shop_items add column if not exists x double precision;
alter table public.shop_items add column if not exists y double precision;
alter table public.shop_items add column if not exists z double precision;
alter table public.shop_items add column if not exists world text;
alter table public.shop_items add column if not exists town_name text;
alter table public.shop_items add column if not exists nation_name text;
alter table public.shop_items add column if not exists location_key text;
