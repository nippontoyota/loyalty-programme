// Manual CLI: ingest one branch's daily TopServ export folder into
// consolidated, reviewable CSVs.
//
// Usage:
//   npx tsc && node dist/scripts/ingest-topserv-day.js \
//     --input "./drops/2026-08-13/CO01B" \
//     --output "./out/2026-08-13/CO01B" \
//     --dealer GR034 \
//     --branch CO01B
//
// Run once per branch per day. Files are classified by their actual
// columns (see classify.ts), not filename or folder name, so this
// doesn't depend on TopServ's export naming staying consistent across
// all 12 showrooms.

import { ingestTopServDirectory } from '../src/lib/topserv/ingest';
import { buildIngestSummary } from '../src/lib/topserv/summary';
import { writeConsolidatedOutput } from '../src/lib/topserv/write-output';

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

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const missing = ['input', 'output', 'dealer', 'branch'].filter((k) => !args[k]);
  if (missing.length > 0) {
    console.error(`Missing required argument(s): ${missing.map((m) => `--${m}`).join(', ')}`);
    console.error('Usage: ingest-topserv-day --input <dir> --output <dir> --dealer <code> --branch <code>');
    process.exit(1);
  }

  const result = ingestTopServDirectory({
    inputDir: args.input,
    dealerCode: args.dealer,
    branchCode: args.branch,
  });

  const writtenFiles = writeConsolidatedOutput(result, args.output);

  console.log(buildIngestSummary(result));
  console.log('');
  console.log('=== Output written ===');
  for (const f of writtenFiles) console.log(`  ${f}`);
  if (writtenFiles.length === 0) console.log('  (nothing — no files parsed successfully)');

  const hadFailures = result.files.some((f) => f.error);
  process.exit(hadFailures ? 1 : 0);
}

main();
