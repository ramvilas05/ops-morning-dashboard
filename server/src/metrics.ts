import type { UsageRecord } from "./types.js";

const DAY_MS = 86_400_000;

/** Comparison window: last 7 days against the 7 before. Whole weeks, because weekends are quieter. */
export const WINDOW_DAYS = 7;

/**
 * A service is flagged when it gets more than 25% worse week over week.
 * In this data healthy services move at most ~12% between weeks, so 25% is
 * roughly double normal noise. Error rate must also rise by at least 0.1
 * percentage points, so 0.01% -> 0.02% does not raise an alarm.
 */
export const THRESHOLDS = {
  relativeIncreasePct: 25,
  minErrorRateIncreasePp: 0.1,
};

export interface DateRange {
  from: string;
  to: string;
}

export interface WindowStats {
  days: number;
  requests: number;
  errors: number;
  /** Percent, 0-100. Null when there is nothing to divide by. */
  errorRatePct: number | null;
  /** Plain average of the daily p95 values. Not a true p95 of the whole period. */
  avgP95Ms: number | null;
  costUsd: number;
  costPer1kRequests: number | null;
}

export interface Comparison {
  current: number | null;
  previous: number | null;
  /** Relative change in percent. Null when either side is unknown. */
  changePct: number | null;
}

export interface AttentionItem {
  service: string;
  reasons: string[];
  errorRate: Comparison;
  p95: Comparison;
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
  thresholds: typeof THRESHOLDS & { windowDays: number };
}

export function addDays(date: string, days: number): string {
  const t = Date.parse(`${date}T00:00:00Z`) + days * DAY_MS;
  return new Date(t).toISOString().slice(0, 10);
}

export function filterRecords(
  records: UsageRecord[],
  filter: { service?: string; from?: string; to?: string },
): UsageRecord[] {
  return records.filter(
    (r) =>
      (!filter.service || r.service === filter.service) &&
      (!filter.from || r.date >= filter.from) &&
      (!filter.to || r.date <= filter.to),
  );
}

/**
 * Totals for a set of rows. Rates are built from sums (total errors / total
 * requests), so a missing day or a quiet weekend does not skew them. A row
 * with unknown errors or cost is left out of that particular ratio only.
 */
export function windowStats(records: UsageRecord[]): WindowStats {
  let requests = 0;
  let errors = 0;
  let requestsWithErrors = 0;
  let costUsd = 0;
  let requestsWithCost = 0;
  let p95Sum = 0;
  let p95Count = 0;

  for (const r of records) {
    requests += r.requests;
    if (r.errors !== null) {
      errors += r.errors;
      requestsWithErrors += r.requests;
    }
    if (r.cost_usd !== null) {
      costUsd += r.cost_usd;
      requestsWithCost += r.requests;
    }
    if (r.p95_ms !== null) {
      p95Sum += r.p95_ms;
      p95Count++;
    }
  }

  return {
    days: new Set(records.map((r) => r.date)).size,
    requests,
    errors,
    errorRatePct:
      requestsWithErrors > 0 ? (errors / requestsWithErrors) * 100 : null,
    avgP95Ms: p95Count > 0 ? p95Sum / p95Count : null,
    costUsd,
    costPer1kRequests:
      requestsWithCost > 0 ? (costUsd / requestsWithCost) * 1000 : null,
  };
}

export function compare(
  current: number | null,
  previous: number | null,
): Comparison {
  const changePct =
    current === null || previous === null || previous === 0
      ? null
      : ((current - previous) / previous) * 100;
  return { current, previous, changePct };
}

/** The 7 days ending on `anchor`, and the 7 days before those. */
export function windowsEndingOn(anchor: string): {
  current: DateRange;
  previous: DateRange;
} {
  return {
    current: { from: addDays(anchor, -(WINDOW_DAYS - 1)), to: anchor },
    previous: {
      from: addDays(anchor, -(2 * WINDOW_DAYS - 1)),
      to: addDays(anchor, -WINDOW_DAYS),
    },
  };
}

function statsFor(
  records: UsageRecord[],
  anchor: string,
): { current: WindowStats; previous: WindowStats } {
  const w = windowsEndingOn(anchor);
  return {
    current: windowStats(filterRecords(records, w.current)),
    previous: windowStats(filterRecords(records, w.previous)),
  };
}

/** Services whose error rate or latency got clearly worse, worst first. */
export function findAttention(
  records: UsageRecord[],
  anchor: string,
): AttentionItem[] {
  const services = [...new Set(records.map((r) => r.service))].sort();
  const items: AttentionItem[] = [];

  for (const service of services) {
    const { current, previous } = statsFor(
      filterRecords(records, { service }),
      anchor,
    );
    const errorRate = compare(current.errorRatePct, previous.errorRatePct);
    const p95 = compare(current.avgP95Ms, previous.avgP95Ms);
    const reasons: string[] = [];

    if (
      errorRate.changePct !== null &&
      errorRate.changePct > THRESHOLDS.relativeIncreasePct &&
      errorRate.current! - errorRate.previous! >=
        THRESHOLDS.minErrorRateIncreasePp
    ) {
      reasons.push(
        `Error rate ${errorRate.previous!.toFixed(2)}% → ${errorRate.current!.toFixed(2)}% (+${errorRate.changePct.toFixed(0)}%)`,
      );
    }
    if (p95.changePct !== null && p95.changePct > THRESHOLDS.relativeIncreasePct) {
      reasons.push(
        `p95 latency ${p95.previous!.toFixed(0)} ms → ${p95.current!.toFixed(0)} ms (+${p95.changePct.toFixed(0)}%)`,
      );
    }
    if (reasons.length > 0) items.push({ service, reasons, errorRate, p95 });
  }

  const worst = (item: AttentionItem) =>
    Math.max(item.errorRate.changePct ?? 0, item.p95.changePct ?? 0);
  return items.sort((a, b) => worst(b) - worst(a));
}

/**
 * Everything the metric cards need.
 * `anchor` is the last day of the "current" week. It defaults to the newest
 * date in the data, not today's clock, so a stale file still gives sane numbers.
 * The attention list always covers every service, whatever the filter.
 */
export function summarise(
  records: UsageRecord[],
  options: { service?: string; anchor?: string } = {},
): Summary {
  const thresholds = { ...THRESHOLDS, windowDays: WINDOW_DAYS };
  const empty = compare(null, null);
  const newest = records.reduce<string | null>(
    (max, r) => (max === null || r.date > max ? r.date : max),
    null,
  );
  const anchor = options.anchor ?? newest;

  if (anchor === null) {
    return {
      service: options.service ?? null,
      windows: null,
      errorRate: empty,
      failedRequests: { ...empty, topService: null },
      p95: empty,
      costPer1kRequests: empty,
      attention: [],
      thresholds,
    };
  }

  const scoped = filterRecords(records, { service: options.service });
  const windows = windowsEndingOn(anchor);
  const { current, previous } = statsFor(scoped, anchor);

  // Which service produced the most failures this week?
  const errorsByService = new Map<string, number>();
  for (const r of filterRecords(scoped, windows.current)) {
    errorsByService.set(
      r.service,
      (errorsByService.get(r.service) ?? 0) + (r.errors ?? 0),
    );
  }
  let topService: { service: string; sharePct: number } | null = null;
  if (current.errors > 0) {
    const [service, errors] = [...errorsByService].sort(
      (a, b) => b[1] - a[1],
    )[0]!;
    topService = { service, sharePct: (errors / current.errors) * 100 };
  }

  const hasCurrent = current.days > 0;
  const hasPrevious = previous.days > 0;

  return {
    service: options.service ?? null,
    windows,
    errorRate: compare(current.errorRatePct, previous.errorRatePct),
    failedRequests: {
      ...compare(
        hasCurrent ? current.errors : null,
        hasPrevious ? previous.errors : null,
      ),
      topService,
    },
    p95: compare(current.avgP95Ms, previous.avgP95Ms),
    costPer1kRequests: compare(
      current.costPer1kRequests,
      previous.costPer1kRequests,
    ),
    attention: findAttention(records, anchor),
    thresholds,
  };
}
