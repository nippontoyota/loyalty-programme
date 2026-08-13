import type { DateSniffStatus } from './types';
import type { IngestResult } from './ingest';

function dateStatusBreakdown(records: { occurredAt: { status: DateSniffStatus } }[]): Record<DateSniffStatus, number> {
  const counts: Record<DateSniffStatus, number> = { parsed: 0, ambiguous: 0, unparseable: 0, missing: 0 };
  for (const r of records) counts[r.occurredAt.status]++;
  return counts;
}

export function buildIngestSummary(result: IngestResult): string {
  const lines: string[] = [];

  lines.push('=== Files processed ===');
  for (const f of result.files) {
    if (f.error) {
      lines.push(`  FAILED  ${f.fileName} — ${f.error}`);
    } else {
      const variantTag = f.variant ? ` (${f.variant})` : '';
      lines.push(`  OK      ${f.fileName} — ${f.shape}${variantTag}: ${f.recordCount} records`);
    }
  }

  const shapes: [string, { occurredAt: { status: DateSniffStatus } }[]][] = [
    ['SSRV246 Financial Report', result.financialReport],
    ['Cost and Sale Report', result.costAndSale],
    ['Ser Info Report', result.serInfo],
  ];

  lines.push('');
  lines.push('=== Date resolution (occurredAt) ===');
  for (const [label, records] of shapes) {
    if (records.length === 0) continue;
    const counts = dateStatusBreakdown(records);
    lines.push(
      `  ${label}: ${records.length} total — parsed ${counts.parsed}, ambiguous ${counts.ambiguous}, ` +
        `unparseable ${counts.unparseable}, missing ${counts.missing}`
    );
  }

  lines.push('');
  lines.push('=== Record counts ===');
  lines.push(`  Financial Report:   ${result.financialReport.length}`);
  lines.push(`  Cost and Sale:      ${result.costAndSale.length}`);
  lines.push(`  Ser Info:           ${result.serInfo.length}`);
  lines.push(`  AMC contracts:      ${result.amc.length}`);

  const failures = result.files.filter((f) => f.error);
  if (failures.length > 0) {
    lines.push('');
    lines.push(`⚠ ${failures.length} file(s) failed to parse — see FAILED lines above. Nothing from a failed`);
    lines.push(`  file is included in the counts or output for the other, successfully parsed files.`);
  }

  return lines.join('\n');
}
