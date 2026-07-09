import { Layout } from "react-grid-layout";
import { useEffect, useMemo, useState } from "react";
import { v4 as uuidv4 } from "uuid";

import {
  api,
  clearStoredToken,
  clearCache,
  createDashboard,
  getAnalyticsSummary,
  getCacheStats,
  getDataset,
  getStoredToken,
  getSharedDashboard,
  loginUser,
  listDashboards,
  listDatasets,
  pivotDataset,
  registerUser,
  trackEvent,
  updateCell,
  updateDashboard,
  uploadCsv,
} from "./api";
import { DashboardCanvas } from "./components/DashboardCanvas";
import { PivotBuilder } from "./components/PivotBuilder";
import { SpreadsheetGrid } from "./components/SpreadsheetGrid";
import { Dashboard, DashboardFilter, DashboardSavedView, DashboardWidget, DatasetDetail, DatasetSummary } from "./types";

type Tab = "sources" | "explore" | "dashboard";

type ConnectionType = "postgresql" | "sqlite";

function findDashboardKeys(dataset: DatasetDetail): { xKey: string; yKey: string } {
  const sampleRows = dataset.rows.map((row) => row.data);
  const numericColumns = dataset.columns.filter((column) =>
    sampleRows.some((row) => {
      const value = Number(row[column]);
      return !Number.isNaN(value);
    })
  );
  const dimensionColumns = dataset.columns.filter((column) => !numericColumns.includes(column));

  return {
    xKey: dimensionColumns[0] || dataset.columns[0] || "",
    yKey: numericColumns[0] || dataset.columns[1] || dataset.columns[0] || "",
  };
}

function nextChartType(widgetCount: number): DashboardWidget["chartType"] {
  const chartTypes: DashboardWidget["chartType"][] = ["bar", "line", "table"];
  return chartTypes[widgetCount % chartTypes.length];
}

function isDateLike(value: unknown): boolean {
  if (typeof value !== "string") {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

function downloadTextFile(fileName: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function applyDashboardFiltersToDataset(dataset: DatasetDetail, filters: DashboardFilter[]): DatasetDetail {
  const relevantFilters = filters.filter((filter) => {
    const appliesToDataset = filter.scope === "dashboard" || filter.datasetId === dataset.id;
    const datasetHasColumn = dataset.columns.includes(filter.column);
    if (!appliesToDataset || !datasetHasColumn) {
      return false;
    }
    if (filter.operator === "dateRange") {
      return Boolean(filter.from || filter.to);
    }
    return filter.value.trim().length > 0;
  });
  if (!relevantFilters.length) {
    return dataset;
  }

  return {
    ...dataset,
    rows: dataset.rows.filter((row) =>
      relevantFilters.every((filter) => {
        const raw = row.data[filter.column];
        const text = String(raw ?? "").toLowerCase();

        if (filter.operator === "equals") {
          return text === filter.value.trim().toLowerCase();
        }
        if (filter.operator === "dateRange") {
          const current = Date.parse(String(raw ?? ""));
          if (Number.isNaN(current)) {
            return false;
          }
          const from = filter.from ? Date.parse(filter.from) : null;
          const to = filter.to ? Date.parse(filter.to) : null;
          if (from !== null && !Number.isNaN(from) && current < from) {
            return false;
          }
          if (to !== null && !Number.isNaN(to) && current > to) {
            return false;
          }
          return true;
        }

        return text.includes(filter.value.trim().toLowerCase());
      })
    ),
  };
}

export default function App() {
  const guestModeEnabled = import.meta.env.VITE_ENABLE_GUEST_MODE !== "false";
  const [tab, setTab] = useState<Tab>("sources");
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [dashboardDatasets, setDashboardDatasets] = useState<DatasetDetail[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<number | null>(null);
  const [selectedDataset, setSelectedDataset] = useState<DatasetDetail | null>(null);
  const [pivotRecords, setPivotRecords] = useState<Record<string, unknown>[]>([]);
  const [rowFilter, setRowFilter] = useState("");

  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [activeDashboard, setActiveDashboard] = useState<Dashboard | null>(null);

  const [datasetName, setDatasetName] = useState("sales-data");
  const [file, setFile] = useState<File | null>(null);

  const [connName, setConnName] = useState("warehouse");
  const [connType, setConnType] = useState<ConnectionType>("postgresql");
  const [connHost, setConnHost] = useState("db");
  const [connPort, setConnPort] = useState("5432");
  const [connUser, setConnUser] = useState("postgres");
  const [connPassword, setConnPassword] = useState("postgres");
  const [connDatabase, setConnDatabase] = useState("postgres");
  const [sqlitePath, setSqlitePath] = useState("./local.db");
  const [connectionId, setConnectionId] = useState<number | null>(null);
  const [sqlPreview, setSqlPreview] = useState("SELECT 1 AS value");
  const [previewRecords, setPreviewRecords] = useState<Record<string, unknown>[]>([]);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authUsername, setAuthUsername] = useState("demo");
  const [authPassword, setAuthPassword] = useState("demo12345");
  const [isAuthed, setIsAuthed] = useState(Boolean(getStoredToken()));
  const [widgetDatasetId, setWidgetDatasetId] = useState<number | null>(null);
  const [widgetChartType, setWidgetChartType] = useState<DashboardWidget["chartType"]>("bar");
  const [widgetXKey, setWidgetXKey] = useState("");
  const [widgetYKey, setWidgetYKey] = useState("");
  const [widgetTitle, setWidgetTitle] = useState("");
  const [editingWidgetId, setEditingWidgetId] = useState<string | null>(null);
  const [filterScope, setFilterScope] = useState<DashboardFilter["scope"]>("dataset");
  const [filterDatasetId, setFilterDatasetId] = useState<number | null>(null);
  const [filterColumn, setFilterColumn] = useState("");
  const [filterOperator, setFilterOperator] = useState<DashboardFilter["operator"]>("contains");
  const [filterValue, setFilterValue] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const [savedViewName, setSavedViewName] = useState("");
  const [analyticsSummary, setAnalyticsSummary] = useState<{
    hours: number;
    total_events: number;
    unique_events: number;
    by_event: Array<{ event_name: string; count: number }>;
  } | null>(null);
  const [cacheStats, setCacheStats] = useState<{ entries: number; ttl_seconds: number } | null>(null);

  const shareToken = useMemo(() => new URLSearchParams(window.location.search).get("share"), []);

  async function loadDatasets() {
    const data = await listDatasets();
    setDatasets(data);
    if (!selectedDatasetId && data.length) {
      setSelectedDatasetId(data[0].id);
    }
  }

  async function loadDashboards() {
    const data = await listDashboards();
    setDashboards(data);
    if (!activeDashboard && data.length) {
      setActiveDashboard(data[0]);
    }
  }

  async function loadOpsInsights() {
    try {
      const [summary, cache] = await Promise.all([getAnalyticsSummary(24), getCacheStats()]);
      setAnalyticsSummary(summary);
      setCacheStats(cache);
    } catch {
      setAnalyticsSummary(null);
      setCacheStats(null);
    }
  }

  useEffect(() => {
    if (!shareToken && (guestModeEnabled || getStoredToken())) {
      loadDatasets();
      loadDashboards();
      loadOpsInsights();
    }
  }, [guestModeEnabled, shareToken]);

  useEffect(() => {
    if (!selectedDatasetId) {
      return;
    }
    getDataset(selectedDatasetId).then((detail) => {
      setSelectedDataset(detail);
      setDashboardDatasets((current) => {
        const next = current.filter((item) => item.id !== detail.id);
        return [...next, detail];
      });
    });
  }, [selectedDatasetId]);

  useEffect(() => {
    if (widgetDatasetId || (!selectedDatasetId && !datasets.length)) {
      return;
    }
    setWidgetDatasetId(selectedDatasetId ?? datasets[0]?.id ?? null);
  }, [datasets, selectedDatasetId, widgetDatasetId]);

  useEffect(() => {
    if (filterDatasetId || (!selectedDatasetId && !datasets.length)) {
      return;
    }
    setFilterDatasetId(selectedDatasetId ?? datasets[0]?.id ?? null);
  }, [datasets, selectedDatasetId, filterDatasetId]);

  useEffect(() => {
    if (!widgetDatasetId) {
      return;
    }
    const existing = [selectedDataset, ...dashboardDatasets].find((item) => item?.id === widgetDatasetId);
    if (existing) {
      return;
    }
    getDataset(widgetDatasetId).then((detail) => {
      setDashboardDatasets((current) => {
        const next = current.filter((item) => item.id !== detail.id);
        return [...next, detail];
      });
    });
  }, [dashboardDatasets, selectedDataset, widgetDatasetId]);

  useEffect(() => {
    if (!shareToken) {
      return;
    }
    getSharedDashboard(shareToken).then((dashboard) => {
      setTab("dashboard");
      setActiveDashboard(dashboard);
    });
  }, [shareToken]);

  async function handleUploadCsv() {
    if (!file) {
      alert("Pick a CSV file first.");
      return;
    }
    const created = await uploadCsv(file, datasetName);
    await trackEvent("dataset_uploaded", { datasetName, source: "csv" });
    await loadDatasets();
    setSelectedDatasetId(created.id);
    setTab("explore");
  }

  async function handleAuthSubmit() {
    if (!authUsername || !authPassword) {
      alert("Username and password are required.");
      return;
    }

    try {
      if (authMode === "register") {
        try {
          await registerUser(authUsername, authPassword);
        } catch (error) {
          const status = typeof error === "object" && error !== null && "response" in error
            ? (error as { response?: { status?: number } }).response?.status
            : undefined;
          if (status !== 409) {
            throw error;
          }
        }
      }

      await loginUser(authUsername, authPassword);
      setIsAuthed(true);
      await loadDatasets();
      await loadDashboards();
      await loadOpsInsights();
    } catch (error) {
      const message = typeof error === "object" && error !== null && "response" in error
        ? String(
            (error as { response?: { data?: { detail?: string } }; message?: string }).response?.data?.detail
              || (error as { message?: string }).message
              || "Authentication failed."
          )
        : "Authentication failed.";
      alert(message);
    }
  }

  async function handleLogout() {
    clearStoredToken();
    setIsAuthed(false);
    setDatasets([]);
    setDashboards([]);
    setSelectedDataset(null);
    setSelectedDatasetId(null);
    setActiveDashboard(null);
    setAnalyticsSummary(null);
    setCacheStats(null);
  }

  async function handleClearCache() {
    const result = await clearCache();
    await trackEvent("cache_cleared", { cleared: result.cleared });
    await loadOpsInsights();
    alert(`Cleared ${result.cleared} cache entries.`);
  }

  async function handleCellUpdate(rowIndex: number, key: string, value: unknown) {
    if (!selectedDatasetId) {
      return;
    }
    await updateCell(selectedDatasetId, rowIndex, key, value);
    setSelectedDataset((current) => {
      if (!current) {
        return current;
      }
      const nextRows = [...current.rows];
      const existing = nextRows[rowIndex] ?? { row_index: rowIndex, data: {} };
      nextRows[rowIndex] = { ...existing, data: { ...existing.data, [key]: value } };
      return { ...current, rows: nextRows };
    });
  }

  async function handlePivot(payload: { index: string; columns?: string; values: string; aggfunc: string }) {
    if (!selectedDatasetId) {
      return;
    }
    const response = await pivotDataset(selectedDatasetId, payload);
    await trackEvent("pivot_generated", {
      datasetId: selectedDatasetId,
      index: payload.index,
      value: payload.values,
      aggfunc: payload.aggfunc,
    });
    setPivotRecords(response.records);
  }

  async function handleSaveConnection() {
    const config =
      connType === "postgresql"
        ? {
            type: connType,
            host: connHost,
            port: Number(connPort),
            username: connUser,
            password: connPassword,
            database: connDatabase,
          }
        : {
            type: connType,
            sqlite_path: sqlitePath,
          };

    const { data } = await api.post("/connections", {
      name: connName,
      type: connType,
      config,
    });
    await trackEvent("connection_saved", { type: connType, name: connName });
    setConnectionId(data.id);
    alert(`Connection saved with ID ${data.id}`);
  }

  async function handlePreviewQuery() {
    if (!connectionId) {
      alert("Save a connection first.");
      return;
    }

    const { data } = await api.post("/connections/preview", {
      connection_id: connectionId,
      sql: sqlPreview,
    });
    await trackEvent("query_previewed", {
      connectionId,
      sqlLength: sqlPreview.length,
      recordCount: (data.records || []).length,
      cached: Boolean(data.cached),
    });
    setPreviewRecords(data.records || []);
  }

  async function handleImportPreviewAsDataset() {
    if (!connectionId) {
      alert("Save a connection first.");
      return;
    }
    const { data } = await api.post("/datasets/import-from-connection", {
      connection_id: connectionId,
      sql: sqlPreview,
      dataset_name: `${connName}-import`,
    });
    await trackEvent("dataset_imported_from_sql", {
      connectionId,
      datasetName: `${connName}-import`,
    });
    await loadDatasets();
    setSelectedDatasetId(data.id);
    setTab("explore");
  }

  async function handleCreateDashboard() {
    const created = await createDashboard({ name: `Dashboard ${dashboards.length + 1}`, layout: [], widgets: [], filters: [], saved_views: [] });
    await trackEvent("dashboard_created", { dashboardId: created.id, name: created.name });
    setDashboards((current) => [created, ...current]);
    setActiveDashboard(created);
  }

  async function handleAddWidget() {
    const builderDataset = [selectedDataset, ...dashboardDatasets].find((item) => item?.id === widgetDatasetId);

    if (!activeDashboard || !builderDataset || !widgetXKey || !widgetYKey) {
      alert("Choose a dataset, dimension, and metric first.");
      return;
    }

    const widget: DashboardWidget = {
      id: editingWidgetId || uuidv4(),
      title: widgetTitle.trim() || `${widgetYKey} by ${widgetXKey}`,
      chartType: widgetChartType,
      datasetId: builderDataset.id,
      xKey: widgetXKey,
      yKey: widgetYKey,
    };
    const existingIndex = activeDashboard.widgets.findIndex((item) => item.id === widget.id);
    const nextWidgets = existingIndex >= 0
      ? activeDashboard.widgets.map((item) => (item.id === widget.id ? widget : item))
      : [...activeDashboard.widgets, widget];
    const nextLayout: Layout[] = existingIndex >= 0
      ? activeDashboard.layout
      : [
          ...activeDashboard.layout,
          { i: widget.id, x: (activeDashboard.widgets.length * 3) % 12, y: Infinity, w: 6, h: 5 },
        ];

    const updated = await updateDashboard(activeDashboard.id, {
      widgets: nextWidgets,
      layout: nextLayout,
    });
    await trackEvent("dashboard_widget_added", {
      dashboardId: activeDashboard.id,
      widgetType: widgetChartType,
      datasetId: widget.datasetId,
    });
    setActiveDashboard(updated);
    setWidgetChartType(nextChartType(nextWidgets.length));
    setEditingWidgetId(null);
    setWidgetTitle("");
    await loadDashboards();
  }

  function handleSelectWidget(widget: DashboardWidget) {
    setEditingWidgetId(widget.id);
    setWidgetDatasetId(widget.datasetId);
    setWidgetChartType(widget.chartType);
    setWidgetXKey(widget.xKey);
    setWidgetYKey(widget.yKey);
    setWidgetTitle(widget.title);
  }

  async function handleDeleteWidget(widgetId: string) {
    if (!activeDashboard) {
      return;
    }
    const updated = await updateDashboard(activeDashboard.id, {
      widgets: activeDashboard.widgets.filter((widget) => widget.id !== widgetId),
      layout: activeDashboard.layout.filter((item) => item.i !== widgetId),
    });
    setActiveDashboard(updated);
    if (editingWidgetId === widgetId) {
      setEditingWidgetId(null);
      setWidgetTitle("");
    }
    await trackEvent("dashboard_widget_deleted", { dashboardId: activeDashboard.id, widgetId });
  }

  async function handleLayoutChange(nextLayout: Layout[]) {
    if (!activeDashboard) {
      return;
    }
    const updated = await updateDashboard(activeDashboard.id, { layout: nextLayout });
    await trackEvent("dashboard_layout_updated", {
      dashboardId: activeDashboard.id,
      itemCount: nextLayout.length,
    });
    setActiveDashboard(updated);
  }

  async function handleAddDashboardFilter() {
    if (!activeDashboard || !filterColumn) {
      alert("Choose a column first.");
      return;
    }

    if (filterOperator === "dateRange") {
      if (!filterFrom && !filterTo) {
        alert("Set a start or end date.");
        return;
      }
    } else if (!filterValue.trim()) {
      alert("Enter a filter value.");
      return;
    }

    const filter: DashboardFilter = {
      id: uuidv4(),
      scope: filterScope,
      datasetId: filterScope === "dashboard" ? null : filterDatasetId,
      column: filterColumn,
      operator: filterOperator,
      value: filterValue.trim(),
      from: filterOperator === "dateRange" ? filterFrom : undefined,
      to: filterOperator === "dateRange" ? filterTo : undefined,
    };

    const updated = await updateDashboard(activeDashboard.id, {
      filters: [...activeDashboard.filters, filter],
    });
    setActiveDashboard(updated);
    await trackEvent("dashboard_filter_added", { dashboardId: activeDashboard.id, datasetId: filterDatasetId, column: filterColumn, scope: filterScope, operator: filterOperator });
    setFilterValue("");
    setFilterFrom("");
    setFilterTo("");
  }

  async function handleRemoveDashboardFilter(filterId: string) {
    if (!activeDashboard) {
      return;
    }
    const updated = await updateDashboard(activeDashboard.id, {
      filters: activeDashboard.filters.filter((filter) => filter.id !== filterId),
    });
    setActiveDashboard(updated);
  }

  async function handleSaveCurrentView() {
    if (!activeDashboard || !savedViewName.trim()) {
      alert("Enter a view name first.");
      return;
    }

    const nextView: DashboardSavedView = {
      id: uuidv4(),
      name: savedViewName.trim(),
      filters: activeDashboard.filters,
    };

    const updated = await updateDashboard(activeDashboard.id, {
      saved_views: [...activeDashboard.saved_views, nextView],
    });
    setActiveDashboard(updated);
    await trackEvent("dashboard_view_saved", { dashboardId: activeDashboard.id, viewName: nextView.name, filterCount: nextView.filters.length });
    setSavedViewName("");
  }

  async function handleApplySavedView(viewId: string) {
    if (!activeDashboard) {
      return;
    }
    const view = activeDashboard.saved_views.find((item) => item.id === viewId);
    if (!view) {
      return;
    }
    const updated = await updateDashboard(activeDashboard.id, {
      filters: view.filters,
    });
    setActiveDashboard(updated);
    await trackEvent("dashboard_view_applied", { dashboardId: activeDashboard.id, viewName: view.name });
  }

  async function handleExportDashboardCsv() {
    if (!activeDashboard) {
      return;
    }

    const lines = ["dataset,widget,dimension,metric,value"];
    for (const widget of activeDashboard.widgets) {
      const dataset = filteredDashboardDatasets.find((item) => item.id === widget.datasetId);
      const rows = dataset?.rows ?? [];
      for (const row of rows) {
        const dimension = String(row.data[widget.xKey] ?? "").split(",").join(" ");
        const metric = String(row.data[widget.yKey] ?? "").split(",").join(" ");
        lines.push([
          dataset?.name ?? "",
          widget.title,
          widget.xKey,
          dimension,
          metric,
        ].join(","));
      }
    }

    downloadTextFile(`${activeDashboard.name.split(" ").join("-").toLowerCase()}-export.csv`, lines.join("\n"), "text/csv;charset=utf-8");
    await trackEvent("dashboard_export_csv", { dashboardId: activeDashboard.id, rows: lines.length - 1 });
  }

  async function handleExportDashboardPng() {
    if (!activeDashboard) {
      return;
    }

    const element = document.getElementById("dashboard-export-surface");
    if (!element) {
      alert("Dashboard surface was not found.");
      return;
    }

    const { default: html2canvas } = await import("html2canvas");
    const canvas = await html2canvas(element, {
      backgroundColor: "#fffdf8",
      scale: 2,
      useCORS: true,
    });
    const dataUrl = canvas.toDataURL("image/png");
    const anchor = document.createElement("a");
    anchor.href = dataUrl;
    anchor.download = `${activeDashboard.name.split(" ").join("-").toLowerCase()}-dashboard.png`;
    anchor.click();
    await trackEvent("dashboard_export_png", { dashboardId: activeDashboard.id });
  }

  const selectedRows = selectedDataset?.rows.map((r) => r.data) || [];
  const filteredRows = selectedRows.filter((row) => {
    if (!rowFilter.trim()) {
      return true;
    }
    const needle = rowFilter.trim().toLowerCase();
    return Object.values(row)
      .map((value) => String(value ?? "").toLowerCase())
      .some((value) => value.includes(needle));
  });
  const allLoadedDatasets = [
    ...new Map(
      [selectedDataset, ...dashboardDatasets, ...datasets.map((d) => (d.id === selectedDataset?.id ? selectedDataset : null))]
        .filter(Boolean)
        .map((item) => [item!.id, item!])
    ).values(),
  ] as DatasetDetail[];
  const filteredDashboardDatasets = allLoadedDatasets.map((dataset) =>
    activeDashboard ? applyDashboardFiltersToDataset(dataset, activeDashboard.filters) : dataset
  );
  const builderDataset = allLoadedDatasets.find((dataset) => dataset.id === widgetDatasetId) || null;
  const filterDataset = allLoadedDatasets.find((dataset) => dataset.id === filterDatasetId) || null;
  const filterColumnOptions = filterScope === "dashboard"
    ? Array.from(new Set(allLoadedDatasets.flatMap((dataset) => dataset.columns)))
    : (filterDataset?.columns || []);
  const selectedFilterColumnLooksLikeDate = allLoadedDatasets.some((dataset) =>
    dataset.columns.includes(filterColumn) && dataset.rows.some((row) => isDateLike(row.data[filterColumn]))
  );

  useEffect(() => {
    if (!builderDataset) {
      return;
    }
    const { xKey, yKey } = findDashboardKeys(builderDataset);
    setWidgetXKey(builderDataset.columns.includes(widgetXKey) ? widgetXKey : xKey);
    setWidgetYKey(builderDataset.columns.includes(widgetYKey) ? widgetYKey : yKey);
    setWidgetTitle((current) => current || `${yKey} by ${xKey}`);
  }, [builderDataset, widgetXKey, widgetYKey]);

  return (
    <main className="app-shell">
      <header>
        <h1>DataGrid Analytics</h1>
        <p>Spreadsheet exploration + SQL ingestion + Dashboard composition in one lightweight product.</p>
        {!shareToken && (
          <div className="auth-row">
            <select
              aria-label="Authentication mode"
              value={authMode}
              onChange={(event) => setAuthMode(event.target.value as "login" | "register")}
            >
              <option value="login">Login</option>
              <option value="register">Register + Login</option>
            </select>
            <input
              aria-label="Username"
              placeholder="username"
              value={authUsername}
              onChange={(event) => setAuthUsername(event.target.value)}
            />
            <input
              aria-label="Password"
              type="password"
              placeholder="password"
              value={authPassword}
              onChange={(event) => setAuthPassword(event.target.value)}
            />
            <button type="button" onClick={handleAuthSubmit}>
              {authMode === "login" ? "Login" : "Register"}
            </button>
            <button type="button" onClick={handleLogout}>Logout</button>
            <span className="auth-state">
              {isAuthed ? "Authenticated" : guestModeEnabled ? "Guest mode" : "Authentication required"}
            </span>
          </div>
        )}
      </header>

      <nav className="tabs">
        <button className={tab === "sources" ? "active" : ""} onClick={() => setTab("sources")}>Data Sources</button>
        <button className={tab === "explore" ? "active" : ""} onClick={() => setTab("explore")}>Explore</button>
        <button className={tab === "dashboard" ? "active" : ""} onClick={() => setTab("dashboard")}>Dashboards</button>
      </nav>

      {tab === "sources" && (
        <section className="section-grid">
          <div className="panel">
            <h3>Upload CSV</h3>
            <label>
              Dataset name
              <input value={datasetName} onChange={(event) => setDatasetName(event.target.value)} />
            </label>
            <input
              aria-label="CSV file"
              type="file"
              accept=".csv"
              onChange={(event) => setFile(event.target.files?.[0] || null)}
            />
            <button type="button" onClick={handleUploadCsv}>Upload</button>
          </div>

          <div className="panel">
            <h3>Connect SQL (PostgreSQL/SQLite)</h3>
            <label>
              Connection name
              <input value={connName} onChange={(event) => setConnName(event.target.value)} />
            </label>
            <label>
              Type
              <select value={connType} onChange={(event) => setConnType(event.target.value as ConnectionType)}>
                <option value="postgresql">PostgreSQL</option>
                <option value="sqlite">SQLite</option>
              </select>
            </label>

            {connType === "postgresql" ? (
              <>
                <label><span>Host</span><input value={connHost} onChange={(event) => setConnHost(event.target.value)} /></label>
                <label><span>Port</span><input value={connPort} onChange={(event) => setConnPort(event.target.value)} /></label>
                <label><span>User</span><input value={connUser} onChange={(event) => setConnUser(event.target.value)} /></label>
                <label><span>Password</span><input value={connPassword} onChange={(event) => setConnPassword(event.target.value)} type="password" /></label>
                <label><span>Database</span><input value={connDatabase} onChange={(event) => setConnDatabase(event.target.value)} /></label>
              </>
            ) : (
              <label>
                SQLite path
                <input value={sqlitePath} onChange={(event) => setSqlitePath(event.target.value)} />
              </label>
            )}

            <button type="button" onClick={handleSaveConnection}>Save Connection</button>
          </div>

          <div className="panel wide">
            <h3>Query Preview & Import</h3>
            <textarea
              aria-label="SQL query preview"
              value={sqlPreview}
              onChange={(event) => setSqlPreview(event.target.value)}
            />
            <div className="actions">
              <button type="button" onClick={handlePreviewQuery}>Preview Query</button>
              <button type="button" onClick={handleImportPreviewAsDataset}>Import As Dataset</button>
            </div>
            <div className="preview-table">
              <table>
                <thead>
                  <tr>
                    {(previewRecords[0] ? Object.keys(previewRecords[0]) : []).map((key) => (
                      <th key={key}>{key}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewRecords.slice(0, 25).map((row, idx) => (
                    <tr key={idx}>
                      {Object.keys(previewRecords[0] || {}).map((key) => (
                        <td key={`${idx}-${key}`}>{String(row[key] ?? "")}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {tab === "explore" && (
        <section className="section-stack">
          <div className="panel">
            <h3>Dataset</h3>
            <select
              aria-label="Select dataset"
              value={selectedDatasetId ?? ""}
              onChange={(event) => setSelectedDatasetId(Number(event.target.value))}
            >
              {datasets.map((dataset) => (
                <option key={dataset.id} value={dataset.id}>{dataset.name}</option>
              ))}
            </select>
          </div>

          {selectedDataset && (
            <>
              <div className="panel">
                <h3>Filter Rows</h3>
                <input
                  aria-label="Filter rows"
                  placeholder="Type to filter rows across all columns"
                  value={rowFilter}
                  onChange={(event) => setRowFilter(event.target.value)}
                />
              </div>

              <SpreadsheetGrid
                columns={selectedDataset.columns}
                rows={filteredRows}
                onCellUpdate={handleCellUpdate}
              />

              <PivotBuilder columns={selectedDataset.columns} onRun={handlePivot} />

              <div className="panel">
                <h3>Pivot Result</h3>
                <div className="preview-table">
                  <table>
                    <thead>
                      <tr>
                        {(pivotRecords[0] ? Object.keys(pivotRecords[0]) : []).map((key) => (
                          <th key={key}>{key}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {pivotRecords.map((row, idx) => (
                        <tr key={idx}>
                          {Object.keys(pivotRecords[0] || {}).map((key) => (
                            <td key={`${idx}-${key}`}>{String(row[key] ?? "")}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {tab === "dashboard" && (
        <section className="section-stack">
          <div className="panel">
            <h3>Ops Insights (Last 24h)</h3>
            <div className="ops-grid">
              <div>
                <strong>Total events:</strong> {analyticsSummary?.total_events ?? "-"}
              </div>
              <div>
                <strong>Unique events:</strong> {analyticsSummary?.unique_events ?? "-"}
              </div>
              <div>
                <strong>Cache entries:</strong> {cacheStats?.entries ?? "-"}
              </div>
              <div>
                <strong>Cache TTL (s):</strong> {cacheStats?.ttl_seconds ?? "-"}
              </div>
            </div>
            <div className="actions">
              <button type="button" onClick={loadOpsInsights}>Refresh Insights</button>
              <button type="button" onClick={handleClearCache}>Clear Query Cache</button>
            </div>
            <div className="preview-table">
              <table>
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Count</th>
                  </tr>
                </thead>
                <tbody>
                  {(analyticsSummary?.by_event || []).slice(0, 10).map((item) => (
                    <tr key={item.event_name}>
                      <td>{item.event_name}</td>
                      <td>{item.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <h3>Widget Builder</h3>
            {editingWidgetId && <p>Editing selected widget. Save changes to update it.</p>}
            <div className="widget-builder-grid">
              <label>
                Dataset
                <select
                  aria-label="Select widget dataset"
                  value={widgetDatasetId ?? ""}
                  onChange={(event) => {
                    const nextId = Number(event.target.value);
                    setWidgetDatasetId(nextId);
                    const detail = allLoadedDatasets.find((dataset) => dataset.id === nextId);
                    if (detail) {
                      const { xKey, yKey } = findDashboardKeys(detail);
                      setWidgetXKey(xKey);
                      setWidgetYKey(yKey);
                      setWidgetTitle(`${yKey} by ${xKey}`);
                    }
                  }}
                >
                  {datasets.map((dataset) => (
                    <option key={dataset.id} value={dataset.id}>{dataset.name}</option>
                  ))}
                </select>
              </label>

              <label>
                Chart type
                <select
                  aria-label="Select widget chart type"
                  value={widgetChartType}
                  onChange={(event) => setWidgetChartType(event.target.value as DashboardWidget["chartType"])}
                >
                  <option value="bar">Bar</option>
                  <option value="line">Line</option>
                  <option value="table">Table</option>
                </select>
              </label>

              <label>
                Dimension
                <select
                  aria-label="Select widget dimension"
                  value={widgetXKey}
                  onChange={(event) => setWidgetXKey(event.target.value)}
                >
                  {(builderDataset?.columns || []).map((column) => (
                    <option key={column} value={column}>{column}</option>
                  ))}
                </select>
              </label>

              <label>
                Metric
                <select
                  aria-label="Select widget metric"
                  value={widgetYKey}
                  onChange={(event) => setWidgetYKey(event.target.value)}
                >
                  {(builderDataset?.columns || []).map((column) => (
                    <option key={column} value={column}>{column}</option>
                  ))}
                </select>
              </label>

              <label>
                Title
                <input
                  aria-label="Widget title"
                  value={widgetTitle}
                  onChange={(event) => setWidgetTitle(event.target.value)}
                />
              </label>
            </div>
            <div className="actions">
              <button type="button" onClick={handleAddWidget}>{editingWidgetId ? "Save Widget" : "Add Widget"}</button>
              {editingWidgetId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingWidgetId(null);
                    setWidgetTitle("");
                  }}
                >
                  Cancel Edit
                </button>
              )}
            </div>
          </div>

          <div className="panel">
            <h3>Views & Filters</h3>
            <div className="widget-builder-grid">
              <label>
                Scope
                <select
                  aria-label="Select filter scope"
                  value={filterScope}
                  onChange={(event) => setFilterScope(event.target.value as DashboardFilter["scope"])}
                >
                  <option value="dataset">Dataset</option>
                  <option value="dashboard">Dashboard</option>
                </select>
              </label>
              <label>
                Filter dataset
                <select
                  aria-label="Select filter dataset"
                  disabled={filterScope === "dashboard"}
                  value={filterDatasetId ?? ""}
                  onChange={(event) => {
                    const nextId = Number(event.target.value);
                    setFilterDatasetId(nextId);
                    const detail = allLoadedDatasets.find((dataset) => dataset.id === nextId);
                    setFilterColumn(detail?.columns[0] || "");
                  }}
                >
                  {datasets.map((dataset) => (
                    <option key={dataset.id} value={dataset.id}>{dataset.name}</option>
                  ))}
                </select>
              </label>
              <label>
                Column
                <select
                  aria-label="Select filter column"
                  value={filterColumn}
                  onChange={(event) => setFilterColumn(event.target.value)}
                >
                  {filterColumnOptions.map((column) => (
                    <option key={column} value={column}>{column}</option>
                  ))}
                </select>
              </label>
              <label>
                Operator
                <select
                  aria-label="Select filter operator"
                  value={filterOperator}
                  onChange={(event) => setFilterOperator(event.target.value as DashboardFilter["operator"])}
                >
                  <option value="contains">Contains</option>
                  <option value="equals">Equals</option>
                  {selectedFilterColumnLooksLikeDate && <option value="dateRange">Date Range</option>}
                </select>
              </label>
              <label>
                {filterOperator === "dateRange" ? "Start date" : "Filter value"}
                <input
                  aria-label={filterOperator === "dateRange" ? "Filter start date" : "Filter value"}
                  type={filterOperator === "dateRange" ? "date" : "text"}
                  value={filterOperator === "dateRange" ? filterFrom : filterValue}
                  onChange={(event) => {
                    if (filterOperator === "dateRange") {
                      setFilterFrom(event.target.value);
                    } else {
                      setFilterValue(event.target.value);
                    }
                  }}
                />
              </label>
              {filterOperator === "dateRange" && (
                <label>
                  End date
                  <input
                    aria-label="Filter end date"
                    type="date"
                    value={filterTo}
                    onChange={(event) => setFilterTo(event.target.value)}
                  />
                </label>
              )}
              <label>
                Saved view name
                <input
                  aria-label="Saved view name"
                  value={savedViewName}
                  onChange={(event) => setSavedViewName(event.target.value)}
                />
              </label>
            </div>
            <div className="actions">
              <button type="button" onClick={handleAddDashboardFilter}>Add Filter</button>
              <button type="button" onClick={handleSaveCurrentView}>Save Current View</button>
            </div>
            <div className="saved-view-list">
              {(activeDashboard?.saved_views || []).map((view) => (
                <button key={view.id} type="button" className="saved-view-chip" onClick={() => handleApplySavedView(view.id)}>
                  {view.name}
                </button>
              ))}
            </div>
            <div className="saved-filter-list">
              {(activeDashboard?.filters || []).map((filter) => (
                <div key={filter.id} className="saved-filter-chip">
                  <span>
                    {filter.scope === "dashboard" ? "All datasets" : allLoadedDatasets.find((dataset) => dataset.id === filter.datasetId)?.name}
                    {" • "}
                    {filter.column}
                    {" • "}
                    {filter.operator === "dateRange"
                      ? `${filter.from || "..."} to ${filter.to || "..."}`
                      : `${filter.operator} ${filter.value}`}
                  </span>
                  <button type="button" onClick={() => handleRemoveDashboardFilter(filter.id)}>Remove</button>
                </div>
              ))}
            </div>
          </div>

          <div className="panel actions-row">
            <select
              aria-label="Select dashboard"
              value={activeDashboard?.id ?? ""}
              onChange={(event) => {
                const found = dashboards.find((item) => item.id === Number(event.target.value));
                if (found) {
                  setActiveDashboard(found);
                }
              }}
            >
              {dashboards.map((dashboard) => (
                <option key={dashboard.id} value={dashboard.id}>{dashboard.name}</option>
              ))}
            </select>
            <button type="button" onClick={handleCreateDashboard}>Create Dashboard</button>
            <button type="button" onClick={handleExportDashboardCsv}>Export CSV</button>
            <button type="button" onClick={handleExportDashboardPng}>Export PNG</button>
            {activeDashboard && (
              <a
                href={`${window.location.origin}?share=${activeDashboard.share_token}`}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  void trackEvent("dashboard_share_link_clicked", {
                    dashboardId: activeDashboard.id,
                  });
                }}
              >
                Share Link
              </a>
            )}
          </div>

          {activeDashboard && (
            <DashboardCanvas
              containerId="dashboard-export-surface"
              layout={activeDashboard.layout as Layout[]}
              widgets={activeDashboard.widgets}
              datasets={filteredDashboardDatasets}
              onLayoutChange={handleLayoutChange}
              onSelectWidget={handleSelectWidget}
              onDeleteWidget={handleDeleteWidget}
              selectedWidgetId={editingWidgetId}
              readOnly={Boolean(shareToken)}
            />
          )}
        </section>
      )}
    </main>
  );
}
