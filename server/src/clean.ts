import type { CleanResult, Issues, MissingDay, UsageRecord } from "./types.js";

const DAY_MS = 86_400_000;

function emptyIssues(): Issues {
  return {
    invalidRowsDropped: 0,
    namesNormalised: 0,
    valuesCoerced: 0,
    exactDuplicatesDropped: 0,
    conflictingDuplicatesDropped: 0,
    invalidErrorsNulled: 0,
    missingLatency: 0,
    invalidCostNulled: 0,
    missingDays: 0,
  };
}

/** Accepts YYYY-MM-DD (optionally followed by a time). Returns null if it isn't a real date. */
function parseDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const day = value.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const time = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(time)) return null;
  // Rejects dates like 2026-02-31, which Date.parse would roll over.
  return new Date(time).toISOString().slice(0, 10) === day ? day : null;
}

/** Number, or a string that holds a number ("123"). Anything else is null. */
function toNumber(value: unknown): { value: number | null; coerced: boolean } {
  if (typeof value === "number") {
    return { value: Number.isFinite(value) ? value : null, coerced: false };
  }
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.trim());
    if (Number.isFinite(n)) return { value: n, coerced: true };
  }
  return { value: null, coerced: false };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function sameValues(a: UsageRecord, b: UsageRecord): boolean {
  return (
    a.region === b.region &&
    a.requests === b.requests &&
    a.errors === b.errors &&
    a.p95_ms === b.p95_ms &&
    a.cost_usd === b.cost_usd
  );
}

/**
 * Turns the raw file into rows the rest of the app can trust.
 * Pure: no I/O, no clock, same input gives the same output.
 *
 * Rules, in order:
 *  1. Drop rows with no usable date, service name or positive request count.
 *  2. Trim and lowercase service names.
 *  3. Accept numbers stored as strings.
 *  4. Impossible values (negative, or errors > requests) become null, not zero.
 *  5. Same service + date with identical values: keep one.
 *  6. Same service + date with different values: keep the row whose request
 *     count is closest to that service's usual (median) volume, drop the rest.
 *  7. List days a service has no row for. They are reported, never filled in.
 */
export function cleanUsage(raw: unknown): CleanResult {
  const issues = emptyIssues();
  const rows = Array.isArray(raw) ? raw : [];
  const parsed: UsageRecord[] = [];

  for (const row of rows) {
    if (typeof row !== "object" || row === null) {
      issues.invalidRowsDropped++;
      continue;
    }
    const r = row as Record<string, unknown>;

    const date = parseDate(r.date);
    const rawName = typeof r.service === "string" ? r.service : "";
    const service = rawName.trim().toLowerCase();
    const requests = toNumber(r.requests);

    // Without these three there is nothing to plot or to divide by.
    if (!date || !service || requests.value === null || requests.value <= 0) {
      issues.invalidRowsDropped++;
      continue;
    }
    if (service !== rawName) issues.namesNormalised++;

    const errors = toNumber(r.errors);
    const p95 = toNumber(r.p95_ms);
    const cost = toNumber(r.cost_usd);
    issues.valuesCoerced += [requests, errors, p95, cost].filter(
      (n) => n.coerced,
    ).length;

    let errorsValue = errors.value;
    if (errorsValue === null || errorsValue < 0 || errorsValue > requests.value) {
      errorsValue = null;
      issues.invalidErrorsNulled++;
    }

    let p95Value = p95.value;
    if (p95Value === null || p95Value < 0) {
      p95Value = null;
      issues.missingLatency++;
    }

    let costValue = cost.value;
    if (costValue === null || costValue < 0) {
      costValue = null;
      issues.invalidCostNulled++;
    }

    parsed.push({
      date,
      service,
      region: typeof r.region === "string" ? r.region.trim() : "",
      requests: requests.value,
      errors: errorsValue,
      p95_ms: p95Value,
      cost_usd: costValue,
    });
  }

  // Group by service + date to find duplicates.
  const groups = new Map<string, UsageRecord[]>();
  for (const record of parsed) {
    const key = `${record.service}|${record.date}`;
    const group = groups.get(key);
    if (group) group.push(record);
    else groups.set(key, [record]);
  }

  // Exact copies first, so only real disagreements are left.
  for (const [key, group] of groups) {
    const unique: UsageRecord[] = [];
    for (const record of group) {
      if (unique.some((kept) => sameValues(kept, record))) {
        issues.exactDuplicatesDropped++;
      } else {
        unique.push(record);
      }
    }
    groups.set(key, unique);
  }

  // A service's usual volume, taken only from days that have no conflict.
  const undisputed = new Map<string, number[]>();
  for (const group of groups.values()) {
    if (group.length !== 1) continue;
    const record = group[0]!;
    const list = undisputed.get(record.service);
    if (list) list.push(record.requests);
    else undisputed.set(record.service, [record.requests]);
  }

  const records: UsageRecord[] = [];
  for (const group of groups.values()) {
    let winner = group[0]!;
    if (group.length > 1) {
      const usual = median(undisputed.get(winner.service) ?? []);
      if (usual !== null) {
        for (const candidate of group) {
          if (
            Math.abs(candidate.requests - usual) <
            Math.abs(winner.requests - usual)
          ) {
            winner = candidate;
          }
        }
      }
      // With no other days to compare against, the first row wins.
      issues.conflictingDuplicatesDropped += group.length - 1;
    }
    records.push(winner);
  }

  records.sort(
    (a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service),
  );

  const missingDays = findMissingDays(records);
  issues.missingDays = missingDays.length;

  return { records, issues, missingDays };
}

/** Every service is expected to report on every day between the first and last date seen. */
function findMissingDays(records: UsageRecord[]): MissingDay[] {
  if (records.length === 0) return [];
  const first = records[0]!.date;
  const last = records[records.length - 1]!.date;
  const present = new Set(records.map((r) => `${r.service}|${r.date}`));
  const services = [...new Set(records.map((r) => r.service))].sort();

  const missing: MissingDay[] = [];
  for (
    let t = Date.parse(`${first}T00:00:00Z`);
    t <= Date.parse(`${last}T00:00:00Z`);
    t += DAY_MS
  ) {
    const date = new Date(t).toISOString().slice(0, 10);
    for (const service of services) {
      if (!present.has(`${service}|${date}`)) missing.push({ service, date });
    }
  }
  return missing;
}
