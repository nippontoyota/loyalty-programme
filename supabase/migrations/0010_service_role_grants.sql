-- Nippon Toyota Loyalty Program
-- Migration 0010: service_role table grants.
--
-- Tables created via a directly-connected CLI migration (`supabase db
-- push --db-url ...`) do not automatically pick up the anon/
-- authenticated/service_role grants that Supabase provisions for
-- tables created through its own managed tooling. Every backend read/
-- write in this codebase goes through the service_role key exclusively
-- (see src/lib/db/client.ts — the anon key is reserved for session/auth
-- calls only, never direct table access) precisely because RLS
-- policies don't exist yet (see migration 0007's note on issue #13).
--
-- Grant service_role full access to close that gap. Deliberately do
-- NOT grant anon/authenticated anything here — that waits for real RLS
-- policies, so the public REST API can't be used to read/write customer
-- data directly in the meantime.

grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public grant all privileges on tables to service_role;
alter default privileges in schema public grant all privileges on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
