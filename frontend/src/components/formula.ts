function colToIndex(col: string): number {
  let idx = 0;
  for (let i = 0; i < col.length; i += 1) {
    idx = idx * 26 + (col.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function parseCellRef(ref: string): { row: number; col: number } | null {
  const match = ref.toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!match) {
    return null;
  }
  return {
    col: colToIndex(match[1]),
    row: Number(match[2]) - 1,
  };
}

export function evaluateFormula(input: string, rows: Record<string, unknown>[], columns: string[]): unknown {
  if (!input.startsWith("=")) {
    return input;
  }

  const normalized = input.toUpperCase().trim();
  const rangeMatch = normalized.match(/^=(SUM|AVG)\(([A-Z]+\d+):([A-Z]+\d+)\)$/);
  if (!rangeMatch) {
    return input;
  }

  const fn = rangeMatch[1];
  const start = parseCellRef(rangeMatch[2]);
  const end = parseCellRef(rangeMatch[3]);
  if (!start || !end || start.col !== end.col) {
    return input;
  }

  const [from, to] = [Math.min(start.row, end.row), Math.max(start.row, end.row)];
  const targetCol = columns[start.col];
  if (!targetCol) {
    return input;
  }

  const values: number[] = [];
  for (let i = from; i <= to; i += 1) {
    const raw = rows[i]?.[targetCol];
    const value = Number(raw);
    if (!Number.isNaN(value)) {
      values.push(value);
    }
  }

  if (!values.length) {
    return 0;
  }

  if (fn === "SUM") {
    return values.reduce((acc, item) => acc + item, 0);
  }
  return values.reduce((acc, item) => acc + item, 0) / values.length;
}
