-- O frontend usa apenas Supabase Auth; dados da aplicação passam pela API do servidor.
-- Remove qualquer acesso direto via PostgREST (anon/authenticated) à tabela users.
revoke all on table public.users from anon, authenticated;
drop policy if exists "profiles_select_own" on public.users;
drop policy if exists "profiles_update_own" on public.users;
