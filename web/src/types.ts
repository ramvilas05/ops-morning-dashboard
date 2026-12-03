// Mirrors the API responses in server/src. Kept by hand: three small shapes.

export interface UsageRecord {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number | null;
  p95_ms: number | null;
  cost_usd: number | null;
}

export interface DateRange {
  from: string;
  to: string;
}

export interface Comparison {
  current: number | null;
  previous: number | null;
  changePct: number | null;
}

export interface AttentionItem {
  service: string;
  reasons: string[];
  errorRate: Comparison;
  p95: Comparison;
}

export interface DataQuality {
  rawRows: number;
  cleanRows: number;
  issues: Record<string, number>;
  missingDays: { service: string; date: string }[];
}

export interface Summary {
  service: string | null;
  windows: { current: DateRange; previous: DateRange } | null;
  errorRate: Comparison;
  failedRequests: Comparison & {
    topService: { service: string; sharePct: number } | null;
  };
  p95: Comparison;
  costPer1kRequests: Comparison;
  attention: AttentionItem[];
  thresholds: {
    relativeIncreasePct: number;
    minErrorRateIncreasePp: number;
    windowDays: number;
  };
  dataQuality: DataQuality;
}

export interface ServicesResponse {
  services: string[];
  dateRange: DateRange | null;
}

export interface UsageResponse {
  records: UsageRecord[];
  dataQuality: DataQuality;
}

export interface Filters {
  service: string; // "" means all services
  from: string;
  to: string;
}
