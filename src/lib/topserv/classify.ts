// Identifies which of the 4 known TopServ shapes a file is, from its
// header columns — not its filename. Only 3 of the 4 sample filenames
// reliably encode the branch code (Cost and Sale Report's does not), and
// across 12 showrooms filename conventions are exactly the kind of thing
// that drifts, so shape detection deliberately doesn't depend on it.
//
// Each signature is a set of column names that, together, appear in
// exactly one known shape. Fails loudly if a header matches zero or more
// than one signature, rather than guessing.

import { TopServParseError, type SourceShape } from './types';

const SIGNATURES: Record<SourceShape, string[]> = {
  ssrv246_financial_report: ['Invoice No', 'Bill Amt Before Tax', 'Total Invoice Amt Before Round Off'],
  cost_and_sale_report: ['Invoice Doc No.', 'Part Supply Doc. No.', 'Total Sale'],
  ser_info_report: ['Job Code', 'Job Desc', 'Job Order No'],
  amc_report: ['AMC Sale ID', 'AMC Purchase Date'],
};

export function classifyTopServFile(header: string[]): SourceShape {
  const matches = (Object.keys(SIGNATURES) as SourceShape[]).filter((shape) =>
    SIGNATURES[shape].every((col) => header.includes(col))
  );

  if (matches.length === 1) return matches[0];

  if (matches.length === 0) {
    throw new TopServParseError(
      `Header matches none of the known TopServ shapes. This is a new/unknown export — refusing to guess. ` +
        `Header: ${header.join(', ')}`
    );
  }

  throw new TopServParseError(
    `Header matches more than one known TopServ shape (${matches.join(', ')}) — signatures are supposed to be ` +
      `mutually exclusive, so this needs investigation rather than an automatic pick. Header: ${header.join(', ')}`
  );
}
