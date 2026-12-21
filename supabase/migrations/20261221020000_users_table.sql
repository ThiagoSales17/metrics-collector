alter table if exists public.profiles rename to users;
alter table public.users add column if not exists password_hash text not null default 'supabase-auth';
