import * as path from 'path';

const FIXTURE_DIR = path.join(__dirname, '..', '..', '..', '..', 'test', 'fixtures', 'co01b');

export const FIXTURES = {
  financialReport: path.join(FIXTURE_DIR, 'ssrv246-financial-report.csv'),
  costAndSaleBp: path.join(FIXTURE_DIR, 'cost-and-sale-report-bp.xlsx'),
  costAndSaleGs: path.join(FIXTURE_DIR, 'cost-and-sale-report-gs.xlsx'),
  serInfoBp: path.join(FIXTURE_DIR, 'ser-info-report-bp.xlsx'),
  serInfoGs: path.join(FIXTURE_DIR, 'ser-info-report-gs.xlsx'),
  amc: path.join(FIXTURE_DIR, 'amc-co01b.xls'),
};
