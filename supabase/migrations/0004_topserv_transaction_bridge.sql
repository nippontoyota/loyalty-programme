-- Nippon Toyota Loyalty Program
-- Migration 0004: TopServ -> transactions/customers bridge.
--
-- The TopServ Financial Report shape (the one selected as the eligible-
-- amount source, see system_configuration.TOPSERV_ELIGIBLE_AMOUNT_SOURCE)
-- carries no customer mobile number — only "Cust Code" (a TopServ-
-- internal customer identifier) and vehicle VIN/registration number.
-- That means the mobile-first matching in src/lib/customer-matching/
-- cannot resolve TopServ invoices to `customers` rows; this migration
-- adds what TopServ-side resolution actually needs instead:
--
--   customers.topserv_customer_code / topserv_dealer_code
--     — cached link from a TopServ Cust Code (scoped to dealer, since
--       Cust Code is not guaranteed globally unique) to our customer.
--       Populated lazily by src/lib/topserv/resolve-customer.ts on
--       first successful vehicle-based resolution, not backfilled in
--       bulk here.
--   vehicles.vin
--     — TopServ's primary vehicle identifier; migration 0001 only had
--       registration_number.
--   topserv_unmatched_transactions
--     — review queue for invoices that resolve to no customer/vehicle
--       on file. Per brief section 3, this must never fall back to
--       guessing off Cust Name alone.
--   integration_logs
--     — one row per sync run, for the admin integration-status view
--       (brief section 22/31).

alter table customers add column topserv_customer_code text;
alter table customers add column topserv_dealer_code text;
create unique index idx_customers_topserv_code
  on customers(topserv_dealer_code, topserv_customer_code)
  where topserv_customer_code is not null;

alter table vehicles add column vin text;
create unique index idx_vehicles_vin on vehicles(vin) where vin is not null;

create table topserv_unmatched_transactions (
  id                  uuid primary key default gen_random_uuid(),

  dealer_code         text not null,
  branch_code         text not null,
  invoice_key         text not null,
  source_file         text,

  topserv_customer_code  text,
  topserv_customer_name  text,
  vehicle_vin            text,
  vehicle_reg_no         text,

  eligible_amount        numeric,
  occurred_at             date,

  reason                  text not null,
  raw                     jsonb not null,

  status                  text not null default 'pending'
                            check (status in ('pending', 'resolved', 'ignored')),
  resolved_customer_id    uuid references customers(id),
  resolved_by             text,
  resolved_at             timestamptz,

  created_at              timestamptz not null default now()
);

create unique index idx_topserv_unmatched_invoice
  on topserv_unmatched_transactions(dealer_code, invoice_key)
  where status = 'pending';
create index idx_topserv_unmatched_status on topserv_unmatched_transactions(status);

create table integration_logs (
  id                     uuid primary key default gen_random_uuid(),
  source_system          text not null default 'topserv',
  dealer_code            text,
  branch_code            text,

  run_started_at         timestamptz not null default now(),
  run_completed_at       timestamptz,

  records_seen           integer not null default 0,
  transactions_created   integer not null default 0,
  transactions_duplicate integer not null default 0,
  transactions_unmatched integer not null default 0,
  transactions_failed    integer not null default 0,

  errors                 jsonb not null default '[]',
  status                 text not null default 'running'
                           check (status in ('running', 'completed', 'failed')),

  created_at             timestamptz not null default now()
);

create index idx_integration_logs_status on integration_logs(status);
create index idx_integration_logs_branch on integration_logs(branch_code);

-- Department is required on `transactions` (migration 0001) but the
-- Financial Report shape carries no department column. Counter-billed
-- service invoices are what this report shape represents, but that
-- mapping has not been confirmed by the business — configurable rather
-- than hard-coded, matching the brief's instruction not to bake in
-- unconfirmed rules.
insert into system_configuration (key, value, value_type, description, is_confirmed) values
('TOPSERV_FINANCIAL_REPORT_DEPARTMENT', '"counter"', 'string',
 'transactions.department to assign to TopServ Financial Report invoices, which carry no department column of ' ||
 'their own. Assumed "counter" (standard service billing) — not confirmed by the business.',
 false);
