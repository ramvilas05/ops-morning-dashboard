import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { compact, int, percent, shortDate } from "../format";
import type { UsageRecord } from "../types";

type MetricKey = "errorRate" | "p95" | "requests";

const METRICS: Record<
  MetricKey,
  { label: string; value: (r: UsageRecord) => number | null; format: (n: number) => string; axis: (n: number) => string }
> = {
  errorRate: {
    label: "Error rate",
    value: (r) => (r.errors === null ? null : (r.errors / r.requests) * 100),
    format: (n) => percent(n),
    axis: (n) => `${n}%`,
  },
  p95: {
    label: "p95 latency",
    value: (r) => r.p95_ms,
    format: (n) => `${int(n)} ms`,
    axis: (n) => `${compact(n)} ms`,
  },
  requests: {
    label: "Requests",
    value: (r) => r.requests,
    format: (n) => int(n),
    axis: (n) => compact(n),
  },
};

// One fixed colour per service (by its place in the full service list), so a
// service keeps its colour whatever the filter shows.
const SERIES_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const QUIET = "#b5b5b5";

interface Props {
  records: UsageRecord[];
  allServices: string[];
  flagged: string[];
}

export default function TrendChart({ records, allServices, flagged }: Props) {
  const [metric, setMetric] = useState<MetricKey>("errorRate");
  const m = METRICS[metric];

  const { rows, services } = useMemo(() => {
    const byDate = new Map<string, Record<string, number | string | null>>();
    const seen = new Set<string>();
    for (const r of records) {
      seen.add(r.service);
      const row = byDate.get(r.date) ?? { date: r.date };
      row[r.service] = METRICS[metric].value(r);
      byDate.set(r.date, row);
    }
    return {
      rows: [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date))),
      services: allServices.filter((s) => seen.has(s)),
    };
  }, [records, allServices, metric]);

  // With many lines, colour only the flagged services and grey the rest.
  const highlight = services.length > 1 && services.some((s) => flagged.includes(s));
  const isLoud = (s: string) => !highlight || flagged.includes(s);
  const colorOf = (s: string) =>
    isLoud(s) ? SERIES_COLORS[allServices.indexOf(s) % SERIES_COLORS.length]! : QUIET;
  const quietCount = services.filter((s) => !isLoud(s)).length;

  return (
    <section className="panel" aria-label="Trend">
      <div className="panel-head">
        <h2>
          {m.label} per day
          {services.length === 1 ? ` · ${services[0]}` : ""}
        </h2>
        <div className="toggle" role="group" aria-label="Metric">
          {(Object.keys(METRICS) as MetricKey[]).map((key) => (
            <button
              key={key}
              type="button"
              className={key === metric ? "active" : ""}
              aria-pressed={key === metric}
              onClick={() => setMetric(key)}
            >
              {METRICS[key].label}
            </button>
          ))}
        </div>
      </div>

      {services.length > 1 && (
        <ul className="legend">
          {services.filter(isLoud).map((s) => (
            <li key={s}>
              <span className="swatch" style={{ background: colorOf(s) }} />
              {s}
            </li>
          ))}
          {quietCount > 0 && (
            <li>
              <span className="swatch" style={{ background: QUIET }} />
              {quietCount} other services (not flagged)
            </li>
          )}
        </ul>
      )}

      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e7e7e7" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={shortDate}
              tick={{ fill: "#666666", fontSize: 12 }}
              stroke="#c2c2c2"
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              tickFormatter={m.axis}
              tick={{ fill: "#666666", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              width={64}
            />
            <Tooltip
              labelFormatter={(label) => shortDate(String(label))}
              formatter={(value, name) => [m.format(Number(value)), String(name)]}
              itemSorter={(item) => -Number(item.value)}
              contentStyle={{ borderRadius: 6, border: "1px solid #e7e7e7", fontSize: 13 }}
              itemStyle={{ color: "#191919" }}
            />
            {/* Quiet lines first so the flagged ones are drawn on top. */}
            {[...services].sort((a, b) => Number(isLoud(a)) - Number(isLoud(b))).map((s) => (
              <Line
                key={s}
                type="linear"
                dataKey={s}
                stroke={colorOf(s)}
                strokeWidth={isLoud(s) ? 2 : 1}
                dot={false}
                activeDot={{ r: 4 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="muted">Gaps in a line are days with no reading.</p>

      <details>
        <summary>Show these numbers as a table</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                {services.map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={String(row.date)}>
                  <td>{shortDate(String(row.date))}</td>
                  {services.map((s) => {
                    const v = row[s];
                    return <td key={s}>{typeof v === "number" ? m.format(v) : "–"}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
