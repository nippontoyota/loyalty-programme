// Manual CLI: ingest one branch's daily TopServ export folder AND sync
// the Financial Report records into the loyalty database (transactions
// -> points_ledger), idempotently. This is scripts/ingest-topserv-day.ts
// (CSV-only, human review) plus the DB write — the real integration
// mechanism (API/webhook/scheduled DB pull, brief section 30/31) is not
// yet decided, so this manual per-branch CLI is the interim path.
//
// Usage:
//   npx tsc && node dist/scripts/sync-topserv-day.js \
//     --input "./drops/2026-08-13/CO01B" \
//     --dealer GR034 \
//     --branch CO01B

import { loadConfigStore } from '../src/lib/config';
import { getServiceRoleClient } from '../src/lib/db/client';
import { ingestTopServDirectory, syncFinancialReportRecords } from '../src/lib/topserv';

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const value = argv[i + 1];
      if (value == null || value.startsWith('--')) {
        throw new Error(`Missing value for --${key}`);
      }
      args[key] = value;
      i++;
    }
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const missing = ['input', 'dealer', 'branch'].filter((k) => !args[k]);
  if (missing.length > 0) {
    console.error(`Missing required argument(s): ${missing.map((m) => `--${m}`).join(', ')}`);
    console.error('Usage: sync-topserv-day --input <dir> --dealer <code> --branch <code>');
    process.exit(1);
  }

  const db = getServiceRoleClient();
  const config = await loadConfigStore(db);

  const ingestResult = ingestTopServDirectory({
    inputDir: args.input,
    dealerCode: args.dealer,
    branchCode: args.branch,
  });

  console.log(`Ingested ${ingestResult.financialReport.length} Financial Report record(s) from ${args.input}`);
  const fileFailures = ingestResult.files.filter((f) => f.error);
  for (const f of fileFailures) console.error(`  FILE ERROR: ${f.fileName}: ${f.error}`);

  const summary = await syncFinancialReportRecords({
    db,
    config,
    dealerCode: args.dealer,
    branchCode: args.branch,
    financialReportRecords: ingestResult.financialReport,
  });

  console.log('\n=== Sync summary ===');
  console.log(`Integration log:        ${summary.integrationLogId}`);
  console.log(`Records seen:           ${summary.recordsSeen}`);
  console.log(`Transactions created:   ${summary.transactionsCreated}`);
  console.log(`Duplicates skipped:     ${summary.transactionsDuplicate}`);
  console.log(`Unmatched (review):     ${summary.transactionsUnmatched}`);
  console.log(`Failed:                 ${summary.transactionsFailed}`);
  console.log(`Points awarded:         ${summary.pointsAwarded}`);

  process.exit(fileFailures.length > 0 || summary.transactionsFailed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
