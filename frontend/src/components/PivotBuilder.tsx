import { useState } from "react";

type PivotBuilderProps = {
  columns: string[];
  onRun: (payload: { index: string; columns?: string; values: string; aggfunc: string }) => Promise<void>;
};

export function PivotBuilder({ columns, onRun }: PivotBuilderProps) {
  const [index, setIndex] = useState(columns[0] || "");
  const [groupColumn, setGroupColumn] = useState("");
  const [values, setValues] = useState(columns[1] || columns[0] || "");
  const [aggfunc, setAggfunc] = useState("sum");

  return (
    <div className="panel">
      <h3>Pivot Table Builder</h3>
      <div className="grid-inline">
        <label>
          Index
          <select value={index} onChange={(event) => setIndex(event.target.value)}>
            {columns.map((col) => (
              <option key={col} value={col}>{col}</option>
            ))}
          </select>
        </label>

        <label>
          Column Group (optional)
          <select value={groupColumn} onChange={(event) => setGroupColumn(event.target.value)}>
            <option value="">None</option>
            {columns.map((col) => (
              <option key={col} value={col}>{col}</option>
            ))}
          </select>
        </label>

        <label>
          Value
          <select value={values} onChange={(event) => setValues(event.target.value)}>
            {columns.map((col) => (
              <option key={col} value={col}>{col}</option>
            ))}
          </select>
        </label>

        <label>
          Aggregation
          <select value={aggfunc} onChange={(event) => setAggfunc(event.target.value)}>
            <option value="sum">SUM</option>
            <option value="mean">AVG</option>
            <option value="count">COUNT</option>
            <option value="max">MAX</option>
            <option value="min">MIN</option>
          </select>
        </label>
      </div>

      <button
        type="button"
        onClick={() => onRun({ index, columns: groupColumn || undefined, values, aggfunc })}
      >
        Generate Pivot
      </button>
    </div>
  );
}
