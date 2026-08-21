// One-time bootstrap for admin accounts. There is no admin self-signup
// (brief section 25/32 — admin access must be provisioned, not
// requested) — this is the only way an admin_users row and its
// Supabase Auth identity get created. Run once per new admin.
//
// Usage:
//   npx tsc && node dist/scripts/create-admin.js \
//     --email admin@nippontoyota.com --password "..." \
//     --name "Ops Admin" --role SUPER_ADMIN
//
// SALES_COUNTER/UTRUST/INSURANCE (migration 0013) are narrow award-entry
// roles, each confined server-side to its own single /admin/awards/*
// page — see docs/ARCHITECTURE.md §14.
//
// BRANCH_OPERATOR (migration 0015) is confined to /admin/integration/upload
// for exactly one branch, requires --branch-code (must match an existing
// dealers.branch_code) to set admin_users.home_dealer_id:
//   npx tsc && node dist/scripts/create-admin.js \
//     --email co01a-staff@nippontoyota.com --password "..." \
//     --name "Nettoor Branch Staff" --role BRANCH_OPERATOR --branch-code CO01A

import { getServiceRoleClient } from '../src/lib/db';

const VALID_ROLES = ['SUPER_ADMIN', 'LOYALTY_ADMIN', 'VIEW_ONLY', 'SALES_COUNTER', 'UTRUST', 'INSURANCE', 'BRANCH_OPERATOR'];

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const value = argv[i + 1];
      if (value == null || value.startsWith('--')) throw new Error(`Missing value for --${key}`);
      args[key] = value;
      i++;
    }
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const missing = ['email', 'password', 'name', 'role'].filter((k) => !args[k]);
  if (missing.length > 0) {
    console.error(`Missing required argument(s): ${missing.map((m) => `--${m}`).join(', ')}`);
    console.error('Usage: create-admin --email <email> --password <password> --name <name> --role <SUPER_ADMIN|LOYALTY_ADMIN|VIEW_ONLY>');
    process.exit(1);
  }
  if (!VALID_ROLES.includes(args.role)) {
    console.error(`--role must be one of: ${VALID_ROLES.join(', ')}`);
    process.exit(1);
  }
  if (args.password.length < 12) {
    console.error('--password must be at least 12 characters.');
    process.exit(1);
  }
  if (args.role === 'BRANCH_OPERATOR' && !args['branch-code']) {
    console.error('--branch-code is required for --role BRANCH_OPERATOR (must match an existing dealers.branch_code).');
    process.exit(1);
  }

  const db = getServiceRoleClient();

  const { data: existing, error: existingError } = await db
    .from('admin_users')
    .select('id')
    .eq('email', args.email)
    .maybeSingle();
  if (existingError) throw new Error(`Failed to check for existing admin: ${existingError.message}`);
  if (existing) {
    console.error(`An admin_users row already exists for ${args.email} (id: ${existing.id}). Not creating a duplicate.`);
    process.exit(1);
  }

  let homeDealerId: string | null = null;
  if (args.role === 'BRANCH_OPERATOR') {
    const { data: dealer, error: dealerError } = await db
      .from('dealers')
      .select('id')
      .eq('branch_code', args['branch-code'])
      .maybeSingle();
    if (dealerError) throw new Error(`Failed to look up branch code: ${dealerError.message}`);
    if (!dealer) {
      console.error(`No dealer found with branch_code '${args['branch-code']}'.`);
      process.exit(1);
    }
    homeDealerId = dealer.id;
  }

  const { data: created, error: createError } = await db.auth.admin.createUser({
    email: args.email,
    password: args.password,
    email_confirm: true,
    user_metadata: { admin: true },
  });
  if (createError || !created.user) {
    throw new Error(`Failed to create Supabase Auth user: ${createError?.message}`);
  }

  const { data: adminRow, error: insertError } = await db
    .from('admin_users')
    .insert({
      auth_user_id: created.user.id,
      name: args.name,
      email: args.email,
      role: args.role,
      home_dealer_id: homeDealerId,
    })
    .select('id')
    .single();
  if (insertError) throw new Error(`Failed to create admin_users row: ${insertError.message}`);

  console.log(`Created admin ${args.email} (role: ${args.role}, admin_users.id: ${adminRow.id}).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
