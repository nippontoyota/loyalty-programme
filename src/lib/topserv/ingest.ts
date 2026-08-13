// Orchestrates a manual daily ingestion run: scans a folder containing
// one branch's TopServ exports for a day, classifies each file by its
// actual columns, runs it through the matching parser, reconciles
// dealer/branch code, and consolidates everything into per-shape record
// sets plus a per-file result log.
//
// One branch per call, by design (see reconcile-branch.ts for why dealer
// and branch code aren't always derivable from the file alone). For 12
// showrooms, call this once per branch's folder — see scripts/ingest-topserv-day.ts.

import * as fs from 'fs';
import * as path from 'path';
import { parseAmcReport } from './amc-report';
import { classifyTopServFile } from './classify';
import { parseCostAndSaleReport } from './cost-and-sale-report';
import { parseFinancialReport } from './financial-report';
import { peekHeader } from './load-sheet';
import { reconcileAmcDealerBranch, reconcileDealerBranch } from './reconcile-branch';
import { detectSerInfoVariant, parseSerInfoReport } from './ser-info-report';
import type { NormalizedAmcRecord, NormalizedTopServRecord, SerInfoVariant, SourceShape } from './types';

const SUPPORTED_EXTENSIONS = new Set(['.csv', '.xlsx', '.xls']);

export type WithSourceFile<T> = T & { sourceFile: string };

export interface FileIngestResult {
  fileName: string;
  shape: SourceShape | null;
  variant: SerInfoVariant | null;
  recordCount: number;
  error: string | null;
}

export interface IngestResult {
  financialReport: WithSourceFile<NormalizedTopServRecord>[];
  costAndSale: WithSourceFile<NormalizedTopServRecord>[];
  serInfo: WithSourceFile<NormalizedTopServRecord>[];
  amc: WithSourceFile<NormalizedAmcRecord>[];
  files: FileIngestResult[];
}

export interface IngestOptions {
  inputDir: string;
  dealerCode: string;
  branchCode: string;
}

export function ingestTopServDirectory(options: IngestOptions): IngestResult {
  const { inputDir, dealerCode, branchCode } = options;

  const fileNames = fs
    .readdirSync(inputDir)
    .filter((f) => SUPPORTED_EXTENSIONS.has(path.extname(f).toLowerCase()))
    .sort();

  const result: IngestResult = { financialReport: [], costAndSale: [], serInfo: [], amc: [], files: [] };

  for (const fileName of fileNames) {
    const filePath = path.join(inputDir, fileName);
    try {
      const header = peekHeader(filePath);
      const shape = classifyTopServFile(header);

      if (shape === 'ssrv246_financial_report') {
        const records = reconcileDealerBranch(parseFinancialReport(filePath), dealerCode, branchCode, fileName);
        result.financialReport.push(...records.map((r) => ({ ...r, sourceFile: fileName })));
        result.files.push({ fileName, shape, variant: null, recordCount: records.length, error: null });
      } else if (shape === 'cost_and_sale_report') {
        const records = reconcileDealerBranch(parseCostAndSaleReport(filePath), dealerCode, branchCode, fileName);
        result.costAndSale.push(...records.map((r) => ({ ...r, sourceFile: fileName })));
        result.files.push({ fileName, shape, variant: null, recordCount: records.length, error: null });
      } else if (shape === 'ser_info_report') {
        const variant = detectSerInfoVariant(header);
        const records = reconcileDealerBranch(parseSerInfoReport(filePath), dealerCode, branchCode, fileName);
        result.serInfo.push(...records.map((r) => ({ ...r, sourceFile: fileName })));
        result.files.push({ fileName, shape, variant, recordCount: records.length, error: null });
      } else if (shape === 'amc_report') {
        const records = reconcileAmcDealerBranch(parseAmcReport(filePath), dealerCode, branchCode, fileName);
        result.amc.push(...records.map((r) => ({ ...r, sourceFile: fileName })));
        result.files.push({ fileName, shape, variant: null, recordCount: records.length, error: null });
      }
    } catch (err) {
      // One bad file in a 12-branch daily run shouldn't take down the
      // other files — but it must be impossible to miss. See the CLI's
      // summary output and exit code.
      result.files.push({
        fileName,
        shape: null,
        variant: null,
        recordCount: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return result;
}
