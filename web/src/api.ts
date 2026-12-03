import type {
  Filters,
  ServicesResponse,
  Summary,
  UsageResponse,
} from "./types";

async function get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => value !== ""),
  ).toString();
  const res = await fetch(query ? `${path}?${query}` : path);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const fetchServices = () => get<ServicesResponse>("/api/services");

export const fetchUsage = (f: Filters) =>
  get<UsageResponse>("/api/usage", { service: f.service, from: f.from, to: f.to });

// Cards always compare the 7 days ending on `to` with the 7 before; `from` only affects the chart.
export const fetchSummary = (f: Filters) =>
  get<Summary>("/api/summary", { service: f.service, to: f.to });
