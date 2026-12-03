import { describe, expect, it } from "vitest";
import {
  addDays,
  compare,
  findAttention,
  summarise,
  windowStats,
  windowsEndingOn,
} from "../metrics.js";
import type { UsageRecord } from "../types.js";

const rec = (over: Partial<UsageRecord> = {}): UsageRecord => ({
  date: "2026-01-01",
  service: "api",
  region: "r1",
  requests: 1000,
  errors: 10,
  p95_ms: 100,
  cost_usd: 5,
  ...over,
});

/** 14 days for one service: the first 7 use `before`, the last 7 use `after`. */
function twoWeeks(
  service: string,
  before: Partial<UsageRecord>,
  after: Partial<UsageRecord>,
): UsageRecord[] {
  return Array.from({ length: 14 }, (_, i) =>
    rec({
      service,
      date: addDays("2026-01-01", i),
      ...(i < 7 ? before : after),
    }),
  );
}

describe("windowStats", () => {
  it("builds the error rate from sums, not an average of daily rates", () => {
    const stats = windowStats([
      rec({ requests: 1000, errors: 10 }), // 1%
      rec({ requests: 9000, errors: 0 }), // 0%
    ]);
    expect(stats.errorRatePct).toBeCloseTo(0.1); // 10 / 10000, not 0.5
  });

  it("leaves rows with unknown values out of that ratio only", () => {
    const stats = windowStats([
      rec({ requests: 1000, errors: 10, cost_usd: null, p95_ms: null }),
      rec({ requests: 1000, errors: null, cost_usd: 4, p95_ms: 200 }),
    ]);
    expect(stats.requests).toBe(2000);
    expect(stats.errorRatePct).toBeCloseTo(1); // 10 / 1000
    expect(stats.costPer1kRequests).toBeCloseTo(4); // $4 / 1000 requests
    expect(stats.avgP95Ms).toBe(200);
  });

  it("returns nulls, not NaN, when there are no rows", () => {
    const stats = windowStats([]);
    expect(stats.errorRatePct).toBeNull();
    expect(stats.avgP95Ms).toBeNull();
    expect(stats.costPer1kRequests).toBeNull();
  });
});

describe("windows and comparison", () => {
  it("uses two back-to-back 7 day windows", () => {
    expect(windowsEndingOn("2026-01-14")).toEqual({
      current: { from: "2026-01-08", to: "2026-01-14" },
      previous: { from: "2026-01-01", to: "2026-01-07" },
    });
  });

  it("gives no change when the previous value is missing or zero", () => {
    expect(compare(5, null).changePct).toBeNull();
    expect(compare(5, 0).changePct).toBeNull();
    expect(compare(3, 2).changePct).toBeCloseTo(50);
  });
});

describe("findAttention", () => {
  const steady = twoWeeks("steady", {}, {});
  const anchor = "2026-01-14";

  it("flags a service whose error rate jumps, and not a steady one", () => {
    const worse = twoWeeks("worse", { errors: 10 }, { errors: 30 }); // 1% -> 3%
    const flagged = findAttention([...steady, ...worse], anchor);
    expect(flagged.map((f) => f.service)).toEqual(["worse"]);
    expect(flagged[0]!.errorRate.changePct).toBeCloseTo(200);
  });

  it("flags a latency jump on its own", () => {
    const slow = twoWeeks("slow", { p95_ms: 100 }, { p95_ms: 200 });
    const flagged = findAttention([...steady, ...slow], anchor);
    expect(flagged.map((f) => f.service)).toEqual(["slow"]);
  });

  it("ignores a rise below the 25% threshold", () => {
    const bit = twoWeeks("bit", { errors: 10 }, { errors: 12 }); // +20%
    expect(findAttention(bit, anchor)).toEqual([]);
  });

  it("ignores a big relative rise that is tiny in absolute terms", () => {
    // 0.01% -> 0.02% doubles, but is only +0.01 percentage points.
    const tiny = twoWeeks(
      "tiny",
      { requests: 100000, errors: 10 },
      { requests: 100000, errors: 20 },
    );
    expect(findAttention(tiny, anchor)).toEqual([]);
  });
});

describe("summarise", () => {
  const worse = twoWeeks("worse", { errors: 10 }, { errors: 30 });
  const steady = twoWeeks("steady", {}, {});
  const all = [...steady, ...worse];

  it("anchors on the newest date in the data and names the top offender", () => {
    const s = summarise(all);
    expect(s.windows?.current).toEqual({ from: "2026-01-08", to: "2026-01-14" });
    expect(s.failedRequests.current).toBe(7 * 10 + 7 * 30);
    expect(s.failedRequests.topService).toEqual({
      service: "worse",
      sharePct: 75,
    });
    expect(s.errorRate.current).toBeCloseTo(2); // 280 / 14000
    expect(s.costPer1kRequests.current).toBeCloseTo(5);
  });

  it("scopes the cards to one service but still flags the others", () => {
    const s = summarise(all, { service: "steady" });
    expect(s.errorRate.changePct).toBeCloseTo(0);
    expect(s.attention.map((a) => a.service)).toEqual(["worse"]);
  });

  it("copes with no data", () => {
    const s = summarise([]);
    expect(s.windows).toBeNull();
    expect(s.errorRate.current).toBeNull();
    expect(s.attention).toEqual([]);
  });
});
