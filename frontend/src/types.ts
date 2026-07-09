export type DatasetSummary = {
  id: number;
  name: string;
  source_type: string;
  columns: string[];
};

export type DatasetRow = {
  row_index: number;
  data: Record<string, unknown>;
};

export type DatasetDetail = {
  id: number;
  name: string;
  source_type: string;
  columns: string[];
  rows: DatasetRow[];
};

export type DashboardWidget = {
  id: string;
  title: string;
  chartType: "bar" | "line" | "table";
  datasetId: number;
  xKey: string;
  yKey: string;
};

export type DashboardFilter = {
  id: string;
  scope: "dataset" | "dashboard";
  datasetId: number | null;
  column: string;
  operator: "contains" | "equals" | "dateRange";
  value: string;
  from?: string;
  to?: string;
};

export type DashboardSavedView = {
  id: string;
  name: string;
  filters: DashboardFilter[];
};

export type Dashboard = {
  id: number;
  name: string;
  layout: Array<{ i: string; x: number; y: number; w: number; h: number }>;
  widgets: DashboardWidget[];
  filters: DashboardFilter[];
  saved_views: DashboardSavedView[];
  share_token: string;
};
