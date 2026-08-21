-- Nippon Toyota Loyalty Program
-- Migration 0015: TopServ integration mechanism confirmed with the
-- business as permanent, not interim — Toyota's TopServ access is too
-- restricted for an API/webhook/DB-pull, so each of the 18 real
-- branches (migration 0014's dealer rows) uploads its own daily export
-- files by hand, through the browser upload page that already exists
-- (web/src/app/admin/(protected)/integration/upload/).
--
-- Confirmed: each branch's OWN staff does this, not a central ops team
-- — so a new narrow admin role is needed, locked to exactly one
-- branch's upload, the same "confined to one page, enforced server-
-- side" pattern as SALES_COUNTER/UTRUST/INSURANCE (migration 0013).
-- Unlike those three, BRANCH_OPERATOR isn't a fixed role->page mapping
-- — every branch operator shares the same role but a DIFFERENT branch,
-- so the lock uses admin_users.home_dealer_id (placeholder column from
-- migration 0007, unused until now) rather than a static lookup table.

do $$
declare
  v_constraint_name text;
begin
  select con.conname into v_constraint_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  where rel.relname = 'admin_users' and con.contype = 'c' and pg_get_constraintdef(con.oid) ilike '%role%';
  execute format('alter table admin_users drop constraint %I', v_constraint_name);
end $$;

alter table admin_users add constraint admin_users_role_check
  check (role in ('SUPER_ADMIN', 'LOYALTY_ADMIN', 'VIEW_ONLY', 'SALES_COUNTER', 'UTRUST', 'INSURANCE', 'BRANCH_OPERATOR'));

-- TopServ's "Dealer Code" (e.g. GR034) identifies the dealer group
-- registered with Toyota, distinct from "Branch Code" (e.g. CO01B,
-- stored per-row on `dealers`) which identifies the physical showroom.
-- Confirmed with the business: one Dealer Code for the entire network,
-- shared by every branch — so branch operators never need to know or
-- type it, and it lives here as a single config value rather than a
-- column on every dealers row.
insert into system_configuration (key, value, value_type, description, is_confirmed) values
('TOPSERV_DEALER_CODE', '"GR034"', 'string',
 'The single TopServ Dealer Code shared by every branch in the network (distinct from dealers.branch_code, ' ||
 'which identifies the individual showroom). Confirmed: same value for all branches.',
 true);
