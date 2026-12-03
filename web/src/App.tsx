import { useCallback, useEffect, useState } from "react";
import { fetchServices, fetchSummary, fetchUsage } from "./api";
import AttentionList from "./components/AttentionList";
import DataNotes from "./components/DataNotes";
import MetricCards from "./components/MetricCards";
import TrendChart from "./components/TrendChart";
import { shortDate } from "./format";
import type { DateRange, Filters, Summary, UsageRecord } from "./types";

interface PageData {
  summary: Summary;
  records: UsageRecord[];
}

export default function App() {
  const [services, setServices] = useState<string[]>([]);
  const [bounds, setBounds] = useState<DateRange | null>(null);
  const [filters, setFilters] = useState<Filters>({ service: "", from: "", to: "" });
  const [data, setData] = useState<PageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // The service list and date bounds are loaded once (and again on retry).
  useEffect(() => {
    fetchServices()
      .then((res) => {
        setServices(res.services);
        setBounds(res.dateRange);
      })
      .catch((e: Error) => setError(e.message));
  }, [attempt]);

  useEffect(() => {
    let cancelled = false; // ignore a slow response for filters the user has since changed
    setLoading(true);
    Promise.all([fetchSummary(filters), fetchUsage(filters)])
      .then(([summary, usage]) => {
        if (cancelled) return;
        setData({ summary, records: usage.records });
        setError(null);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters, attempt]);

  const update = useCallback(
    (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch })),
    [],
  );
  const filtered = filters.service !== "" || filters.from !== "" || filters.to !== "";

  return (
    <main>
      <header>
        <h1>Service health: morning check</h1>
        {bounds && (
          <p className="muted">
            Data from {shortDate(bounds.from)} to {shortDate(bounds.to)}. The newest
            day in the file is treated as "today".
          </p>
        )}
      </header>

      <form className="filters" onSubmit={(e) => e.preventDefault()}>
        <label>
          Service
          <select value={filters.service} onChange={(e) => update({ service: e.target.value })}>
            <option value="">All services</option>
            {services.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          From
          <input
            type="date"
            value={filters.from}
            min={bounds?.from}
            max={filters.to || bounds?.to}
            onChange={(e) => update({ from: e.target.value })}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={filters.to}
            min={filters.from || bounds?.from}
            max={bounds?.to}
            onChange={(e) => update({ to: e.target.value })}
          />
        </label>
        {filtered && (
          <button type="button" onClick={() => setFilters({ service: "", from: "", to: "" })}>
            Reset
          </button>
        )}
        {loading && data && <span className="muted">Updating…</span>}
      </form>

      {error && (
        <div className="state error" role="alert">
          <p>
            <strong>Couldn't load the data.</strong> {error}
          </p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {!data && loading && !error && <div className="state">Loading…</div>}

      {data && !error && (
        <div className={loading ? "stale" : ""}>
          <AttentionList summary={data.summary} onSelect={(service) => update({ service })} />
          <MetricCards summary={data.summary} />
          {data.records.length === 0 ? (
            <div className="state">
              No data for this selection. Try a wider date range or another service.
            </div>
          ) : (
            <TrendChart
              records={data.records}
              allServices={services}
              flagged={data.summary.attention.map((a) => a.service)}
            />
          )}
          <DataNotes quality={data.summary.dataQuality} />
        </div>
      )}
    </main>
  );
}
