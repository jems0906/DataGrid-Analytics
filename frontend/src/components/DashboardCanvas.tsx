import GridLayout, { Layout } from "react-grid-layout";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { DashboardWidget, DatasetDetail } from "../types";

type DashboardCanvasProps = {
  layout: Layout[];
  widgets: DashboardWidget[];
  datasets: DatasetDetail[];
  containerId?: string;
  onLayoutChange?: (next: Layout[]) => void;
  onSelectWidget?: (widget: DashboardWidget) => void;
  onDeleteWidget?: (widgetId: string) => void;
  selectedWidgetId?: string | null;
  readOnly?: boolean;
};

function datasetById(datasets: DatasetDetail[], id: number): DatasetDetail | undefined {
  return datasets.find((dataset) => dataset.id === id);
}

export function DashboardCanvas({
  layout,
  widgets,
  datasets,
  containerId,
  onLayoutChange,
  onSelectWidget,
  onDeleteWidget,
  selectedWidgetId,
  readOnly = false,
}: DashboardCanvasProps) {
  const populatedWidgets = widgets
    .map((widget) => {
      const dataset = datasetById(datasets, widget.datasetId);
      const data = dataset?.rows.map((row) => row.data as Record<string, unknown>) ?? [];
      const numericValues = data
        .map((record) => Number(record[widget.yKey]))
        .filter((value) => !Number.isNaN(value));

      return {
        widget,
        dataset,
        data,
        total: numericValues.reduce((sum, value) => sum + value, 0),
      };
    })
    .filter((item) => item.dataset);

  const totalRows = populatedWidgets.reduce((sum, item) => sum + item.data.length, 0);
  const totalMetric = populatedWidgets.reduce((sum, item) => sum + item.total, 0);
  const datasetsTouched = new Set(populatedWidgets.map((item) => item.dataset?.id)).size;

  return (
    <div id={containerId} className="panel dashboard-panel">
      <div className="dashboard-heading">
        <div>
          <h3>Dashboard Canvas</h3>
          <p>Compose executive-ready views from live datasets, not just raw tables.</p>
        </div>
        <div className="dashboard-summary-strip">
          <div className="dashboard-stat-card">
            <span>Widgets</span>
            <strong>{widgets.length}</strong>
          </div>
          <div className="dashboard-stat-card">
            <span>Rows in view</span>
            <strong>{totalRows}</strong>
          </div>
          <div className="dashboard-stat-card">
            <span>Datasets</span>
            <strong>{datasetsTouched}</strong>
          </div>
          <div className="dashboard-stat-card accent">
            <span>Tracked total</span>
            <strong>{Math.round(totalMetric).toLocaleString()}</strong>
          </div>
        </div>
      </div>

      {!widgets.length && (
        <div className="dashboard-empty-state">
          <h4>Build a realistic board</h4>
          <p>Add a widget to generate a chart with a categorical axis and a numeric measure automatically.</p>
        </div>
      )}

      <GridLayout
        className="layout"
        layout={layout}
        cols={12}
        rowHeight={52}
        width={1100}
        isDraggable={!readOnly}
        isResizable={!readOnly}
        onLayoutChange={(next) => onLayoutChange?.(next)}
      >
        {populatedWidgets.map(({ widget, dataset, data, total }) => {
          const rowsShown = widget.chartType === "table" ? data.slice(0, 8) : data;

          return (
            <div
              key={widget.id}
              className={`widget-card ${selectedWidgetId === widget.id ? "selected" : ""}`}
              onClick={() => onSelectWidget?.(widget)}
            >
              <div className="widget-head">
                <div>
                  <h4>{widget.title}</h4>
                  <p>{dataset?.name} • {widget.chartType.toUpperCase()} • {widget.yKey}</p>
                </div>
                <div className="widget-actions">
                  <div className="widget-total">
                    <span>Total</span>
                    <strong>{Math.round(total).toLocaleString()}</strong>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      className="widget-delete-button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onDeleteWidget?.(widget.id);
                      }}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
              <div className="widget-content">
                {widget.chartType === "bar" && (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={rowsShown} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e8dfd2" />
                      <XAxis dataKey={widget.xKey} tickLine={false} axisLine={false} />
                      <YAxis tickLine={false} axisLine={false} />
                      <Tooltip formatter={(value) => Number(value).toLocaleString()} />
                      <Bar dataKey={widget.yKey} fill="#d95d39" />
                    </BarChart>
                  </ResponsiveContainer>
                )}

                {widget.chartType === "line" && (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={rowsShown} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e8dfd2" />
                      <XAxis dataKey={widget.xKey} tickLine={false} axisLine={false} />
                      <YAxis tickLine={false} axisLine={false} />
                      <Tooltip formatter={(value) => Number(value).toLocaleString()} />
                      <Line type="monotone" dataKey={widget.yKey} stroke="#1f7a8c" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                )}

                {widget.chartType === "table" && (
                  <div className="mini-table">
                    <table>
                      <thead>
                        <tr>
                          <th>{widget.xKey}</th>
                          <th>{widget.yKey}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rowsShown.map((record, idx) => (
                          <tr key={idx}>
                            <td>{String(record[widget.xKey] ?? "")}</td>
                            <td>{String(record[widget.yKey] ?? "")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </GridLayout>
    </div>
  );
}
