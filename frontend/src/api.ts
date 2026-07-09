import axios from "axios";

import { Dashboard, DatasetDetail, DatasetSummary } from "./types";

const apiBase = import.meta.env.VITE_API_BASE || "/api";
const tokenStorageKey = "datagrid_access_token";

export const api = axios.create({
  baseURL: apiBase,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(tokenStorageKey);
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getStoredToken(): string | null {
  return localStorage.getItem(tokenStorageKey);
}

export function clearStoredToken(): void {
  localStorage.removeItem(tokenStorageKey);
}

export async function registerUser(username: string, password: string): Promise<{ username: string }> {
  const { data } = await api.post<{ username: string }>("/auth/register", { username, password });
  return data;
}

export async function loginUser(username: string, password: string): Promise<void> {
  const { data } = await api.post<{ access_token: string; token_type: string }>("/auth/login", {
    username,
    password,
  });
  localStorage.setItem(tokenStorageKey, data.access_token);
}

export async function listDatasets(): Promise<DatasetSummary[]> {
  const { data } = await api.get<DatasetSummary[]>("/datasets");
  return data;
}

export async function getDataset(datasetId: number): Promise<DatasetDetail> {
  const { data } = await api.get<DatasetDetail>(`/datasets/${datasetId}`);
  return data;
}

export async function uploadCsv(file: File, datasetName: string): Promise<DatasetSummary> {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await api.post<DatasetSummary>(`/datasets/upload-csv?dataset_name=${encodeURIComponent(datasetName)}`, formData);
  return data;
}

export async function updateCell(datasetId: number, rowIndex: number, key: string, value: unknown): Promise<void> {
  await api.patch(`/datasets/${datasetId}/rows/${rowIndex}`, { key, value });
}

export async function pivotDataset(datasetId: number, payload: { index: string; columns?: string; values: string; aggfunc: string }): Promise<{ records: Record<string, unknown>[] }> {
  const { data } = await api.post<{ records: Record<string, unknown>[] }>(`/datasets/${datasetId}/pivot`, payload);
  return data;
}

export async function listDashboards(): Promise<Dashboard[]> {
  const { data } = await api.get<Dashboard[]>("/dashboards");
  return data;
}

export async function createDashboard(payload: { name: string; layout: Dashboard["layout"]; widgets: Dashboard["widgets"]; filters: Dashboard["filters"]; saved_views: Dashboard["saved_views"] }): Promise<Dashboard> {
  const { data } = await api.post<Dashboard>("/dashboards", payload);
  return data;
}

export async function updateDashboard(dashboardId: number, payload: { name?: string; layout?: Dashboard["layout"]; widgets?: Dashboard["widgets"]; filters?: Dashboard["filters"]; saved_views?: Dashboard["saved_views"] }): Promise<Dashboard> {
  const { data } = await api.patch<Dashboard>(`/dashboards/${dashboardId}`, payload);
  return data;
}

export async function getSharedDashboard(token: string): Promise<Dashboard> {
  const { data } = await api.get<Dashboard>(`/dashboards/shared/${token}`);
  return data;
}

export async function trackEvent(eventName: string, payload: Record<string, unknown> = {}): Promise<void> {
  try {
    await api.post("/analytics/events", {
      event_name: eventName,
      payload,
    });
  } catch {
    // Analytics should not block product actions.
  }
}

export async function getAnalyticsSummary(hours = 24): Promise<{
  hours: number;
  total_events: number;
  unique_events: number;
  by_event: Array<{ event_name: string; count: number }>;
}> {
  const { data } = await api.get(`/analytics/summary?hours=${hours}`);
  return data;
}

export async function getCacheStats(): Promise<{ entries: number; ttl_seconds: number }> {
  const { data } = await api.get("/connections/cache/stats");
  return data;
}

export async function clearCache(): Promise<{ cleared: number }> {
  const { data } = await api.delete("/connections/cache");
  return data;
}
