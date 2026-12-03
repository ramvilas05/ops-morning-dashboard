/** One cleaned row: one service on one day. Null means "unknown", never zero. */
export interface UsageRecord {
  date: string; // YYYY-MM-DD
  service: string; // trimmed, lowercase
  region: string;
  requests: number;
  errors: number | null;
  p95_ms: number | null;
  cost_usd: number | null;
}

/** How many times each kind of fix was applied by cleanUsage. */
export interface Issues {
  invalidRowsDropped: number;
  namesNormalised: number;
  valuesCoerced: number;
  exactDuplicatesDropped: number;
  conflictingDuplicatesDropped: number;
  invalidErrorsNulled: number;
  missingLatency: number;
  invalidCostNulled: number;
  missingDays: number;
}

export interface MissingDay {
  service: string;
  date: string;
}

export interface CleanResult {
  records: UsageRecord[];
  issues: Issues;
  /** The service/date pairs behind issues.missingDays, so the page can name them. */
  missingDays: MissingDay[];
}
