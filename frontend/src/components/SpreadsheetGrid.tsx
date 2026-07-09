import { useMemo } from "react";

import { evaluateFormula } from "./formula";

type SpreadsheetGridProps = {
  columns: string[];
  rows: Record<string, unknown>[];
  onCellUpdate: (rowIndex: number, key: string, value: unknown) => void;
};

export function SpreadsheetGrid({ columns, rows, onCellUpdate }: SpreadsheetGridProps) {
  const alphaHeader = useMemo(() => {
    return columns.map((_, index) => String.fromCharCode(65 + index));
  }, [columns]);

  return (
    <div className="sheet-wrap">
      <table className="sheet-table">
        <thead>
          <tr>
            <th>#</th>
            {alphaHeader.map((label, idx) => (
              <th key={label}>{label} ({columns[idx]})</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              <td>{rowIndex + 1}</td>
              {columns.map((column) => (
                <td key={`${rowIndex}-${column}`}>
                  <input
                    aria-label={`Row ${rowIndex + 1} ${column}`}
                    defaultValue={String(row[column] ?? "")}
                    onBlur={(event) => {
                      const raw = event.target.value;
                      const next = evaluateFormula(raw, rows, columns);
                      onCellUpdate(rowIndex, column, next);
                    }}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
