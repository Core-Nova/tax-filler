import type { VatFinding, VatReturn, VatReturnCell } from './types';

/** The parts of the return: what was charged, the credit, and the result with what a person enters. */
const CELL_GROUPS = ['charged', 'credit', 'result'] as const;
type CellGroup = (typeof CELL_GROUPS)[number];

/**
 * The part of the official form a cell is printed in. The form numbers its cells by part (tens 0 to 2, 3 and 4, 5 and
 * up); this only decides under which heading a cell is shown. Which cells there are comes from the rule pack.
 */
export function groupOf(cell: string): CellGroup {
  const ten = Number(cell.slice(0, 1));
  if (ten <= 2) return 'charged';
  return ten <= 4 ? 'credit' : 'result';
}

export function groupedCells(
  cells: VatReturnCell[],
): { group: CellGroup; cells: VatReturnCell[] }[] {
  return CELL_GROUPS.map((group) => ({
    group,
    cells: cells.filter((c) => groupOf(c.cell) === group),
  }));
}

/** The findings in the order a person works through them: what blocks filing first, the rest in the engine's order. */
export function orderedFindings(result: VatReturn | null): VatFinding[] {
  const all = result?.findings ?? [];
  return [
    ...all.filter((f) => f.severity === 'blocks_filing'),
    ...all.filter((f) => f.severity !== 'blocks_filing'),
  ];
}
