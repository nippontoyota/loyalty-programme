-- Nippon Toyota Loyalty Program
-- Migration 0007: admin identity/roles + audit log.
--
-- NOT included here, and deliberately so: Row Level Security policies.
-- Migration 0001's original notes flag branch-scoped vs system-wide
-- customer visibility (issue #13) as open and blocking RLS design —
-- that is still unresolved. admin_users.home_dealer_id exists as a
-- nullable column so the schema doesn't need to change shape once #13
-- is decided, but nothing here enforces branch scoping yet. Until RLS
-- ships, the admin API layer (Phase 4, not yet built) MUST enforce
-- authorization in application code and must not be treated as
-- defense-in-depth on its own.
--
-- Roles match brief section 25 exactly: SUPER_ADMIN (config, users,
-- points, rewards, offers, integrations), LOYALTY_ADMIN (customers,
-- offers, rewards, point adjustments), VIEW_ONLY (read-only). Which
-- specific actions map to which role is enforced in the admin API layer
-- (Phase 4), not in the database — this table only records identity.

create table admin_users (
  id                uuid primary key default gen_random_uuid(),
  auth_user_id      uuid unique,        -- Supabase Auth identity, set on first login
  name              text not null,
  email             text not null unique,
  role              text not null check (role in ('SUPER_ADMIN', 'LOYALTY_ADMIN', 'VIEW_ONLY')),
  home_dealer_id    uuid references dealers(id),   -- placeholder for #13; unused until resolved
  status            text not null default 'active' check (status in ('active', 'disabled')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index idx_admin_users_role on admin_users(role);

-- Append-only. Every row is a fact about something that already
-- happened — never updated or deleted by application code.
create table audit_logs (
  id            uuid primary key default gen_random_uuid(),

  actor_type    text not null check (actor_type in ('admin', 'system', 'customer')),
  actor         text not null,          -- admin_users.email, 'system', or customer_accounts.id

  action        text not null,          -- e.g. 'points.adjust', 'offer.create', 'config.update', 'admin.login_failed'
  entity_type   text not null,          -- e.g. 'points_ledger', 'offers', 'system_configuration'
  entity_id     uuid,

  before        jsonb,
  after         jsonb,
  reason        text,

  ip_address    text,
  user_agent    text,

  created_at    timestamptz not null default now()
);

create index idx_audit_logs_entity on audit_logs(entity_type, entity_id);
create index idx_audit_logs_actor on audit_logs(actor);
create index idx_audit_logs_action on audit_logs(action);
create index idx_audit_logs_created_at on audit_logs(created_at);
