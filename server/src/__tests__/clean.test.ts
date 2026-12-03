import { describe, expect, it } from "vitest";
import { cleanUsage } from "../clean.js";

const row = (over: Record<string, unknown> = {}) => ({
  date: "2026-01-01",
  service: "api",
  region: "r1",
  requests: 1000,
  errors: 10,
  p95_ms: 100,
  cost_usd: 5,
  ...over,
});

describe("cleanUsage", () => {
  it("passes clean rows through untouched", () => {
    const { records, issues } = cleanUsage([row()]);
    expect(records).toEqual([row()]);
    expect(Object.values(issues).every((n) => n === 0)).toBe(true);
  });

  it("drops an exact duplicate and counts it", () => {
    const { records, issues } = cleanUsage([row(), row()]);
    expect(records).toHaveLength(1);
    expect(issues.exactDuplicatesDropped).toBe(1);
    expect(issues.conflictingDuplicatesDropped).toBe(0);
  });

  it("normalises casing and whitespace in service names", () => {
    const { records, issues } = cleanUsage([
      row({ date: "2026-01-01", service: "api" }),
      row({ date: "2026-01-02", service: " API " }),
    ]);
    expect(records.map((r) => r.service)).toEqual(["api", "api"]);
    expect(issues.namesNormalised).toBe(1);
  });

  it("keeps the plausible row when a mislabelled row collides with a real one", () => {
    // "API" on day 3 carries another service's volume. After normalising the
    // name it clashes with the real "api" row and must lose, not be summed.
    const { records, issues } = cleanUsage([
      row({ date: "2026-01-01", requests: 1000 }),
      row({ date: "2026-01-02", requests: 1100 }),
      row({ date: "2026-01-03", service: "API", requests: 50000, errors: 40 }),
      row({ date: "2026-01-03", requests: 1050 }),
    ]);
    const day3 = records.filter((r) => r.date === "2026-01-03");
    expect(day3).toHaveLength(1);
    expect(day3[0]!.requests).toBe(1050);
    expect(issues.conflictingDuplicatesDropped).toBe(1);
    expect(issues.exactDuplicatesDropped).toBe(0);
  });

  it("keeps a row with null latency and counts it", () => {
    const { records, issues } = cleanUsage([row({ p95_ms: null })]);
    expect(records).toHaveLength(1);
    expect(records[0]!.p95_ms).toBeNull();
    expect(issues.missingLatency).toBe(1);
  });

  it("nulls a negative cost instead of guessing the sign", () => {
    const { records, issues } = cleanUsage([row({ cost_usd: -130.28 })]);
    expect(records[0]!.cost_usd).toBeNull();
    expect(records[0]!.requests).toBe(1000);
    expect(issues.invalidCostNulled).toBe(1);
  });

  it("nulls errors that exceed requests", () => {
    const { records, issues } = cleanUsage([row({ errors: 5000 })]);
    expect(records[0]!.errors).toBeNull();
    expect(issues.invalidErrorsNulled).toBe(1);
  });

  it("accepts numbers stored as strings", () => {
    const { records, issues } = cleanUsage([row({ requests: "1000" })]);
    expect(records[0]!.requests).toBe(1000);
    expect(issues.valuesCoerced).toBe(1);
  });

  it("drops rows with no usable date, service or request count", () => {
    const { records, issues } = cleanUsage([
      row(),
      row({ date: "not a date" }),
      row({ date: "2026-02-31" }),
      row({ service: "  " }),
      row({ requests: 0 }),
      row({ requests: "lots" }),
      null,
    ]);
    expect(records).toHaveLength(1);
    expect(issues.invalidRowsDropped).toBe(6);
  });

  it("reports missing days per service without filling them", () => {
    const { records, issues, missingDays } = cleanUsage([
      row({ date: "2026-01-01", service: "a" }),
      row({ date: "2026-01-02", service: "a" }),
      row({ date: "2026-01-03", service: "a" }),
      row({ date: "2026-01-01", service: "b" }),
      row({ date: "2026-01-03", service: "b" }),
    ]);
    expect(records).toHaveLength(5);
    expect(missingDays).toEqual([{ service: "b", date: "2026-01-02" }]);
    expect(issues.missingDays).toBe(1);
  });

  it("returns rows sorted by date whatever the input order", () => {
    const { records } = cleanUsage([
      row({ date: "2026-01-03" }),
      row({ date: "2026-01-01" }),
      row({ date: "2026-01-02" }),
    ]);
    expect(records.map((r) => r.date)).toEqual([
      "2026-01-01",
      "2026-01-02",
      "2026-01-03",
    ]);
  });

  it("returns nothing for input that is not an array", () => {
    expect(cleanUsage({ oops: true }).records).toEqual([]);
  });
});
