-- Verificação de lojas é manual, feita por administradores do site.
alter table public.users add column if not exists is_admin boolean not null default false;

update public.users
set is_admin = true
where lower(email) in ('postal.luiz+emc@gmail.com', 'dev@economytracker.local');

alter table public.shops add column if not exists verification_note text;
alter table public.shops add column if not exists verified_by_user_id bigint references public.users(id) on delete set null;
