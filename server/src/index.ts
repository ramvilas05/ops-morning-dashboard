import express from "express";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cleanUsage } from "./clean.js";
import { filterRecords, summarise } from "./metrics.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE =
  process.env.DATA_FILE ?? path.resolve(here, "../../service-usage.json");
const PORT = Number(process.env.PORT ?? 3001);

// Load and clean once at startup. The file is small and does not change while running.
const raw: unknown = JSON.parse(readFileSync(DATA_FILE, "utf8"));
const rawRows = Array.isArray(raw) ? raw.length : 0;
const { records, issues, missingDays } = cleanUsage(raw);
const services = [...new Set(records.map((r) => r.service))].sort();
const dateRange =
  records.length > 0
    ? { from: records[0]!.date, to: records[records.length - 1]!.date }
    : null;
const dataQuality = { rawRows, cleanRows: records.length, issues, missingDays };

const app = express();

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Reads ?service=&from=&to= and returns either the filter or a message for a 400/404. */
function readFilter(query: Record<string, unknown>):
  | { ok: true; service?: string; from?: string; to?: string }
  | { ok: false; status: number; message: string } {
  const text = (v: unknown) =>
    typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
  const service = text(query.service)?.toLowerCase();
  const from = text(query.from);
  const to = text(query.to);

  if (service && !services.includes(service)) {
    return { ok: false, status: 404, message: `Unknown service "${service}"` };
  }
  for (const [name, value] of [["from", from], ["to", to]] as const) {
    if (value && !isDate(value)) {
      return { ok: false, status: 400, message: `"${name}" must be YYYY-MM-DD` };
    }
  }
  if (from && to && from > to) {
    return { ok: false, status: 400, message: `"from" must not be after "to"` };
  }
  return { ok: true, service, from, to };
}

app.get("/api/services", (_req, res) => {
  res.json({ services, dateRange });
});

app.get("/api/usage", (req, res) => {
  const filter = readFilter(req.query);
  if (!filter.ok) {
    res.status(filter.status).json({ error: filter.message });
    return;
  }
  res.json({ records: filterRecords(records, filter), dataQuality });
});

// The cards compare the 7 days ending on `to` (default: newest day in the data)
// with the 7 days before that.
app.get("/api/summary", (req, res) => {
  const filter = readFilter(req.query);
  if (!filter.ok) {
    res.status(filter.status).json({ error: filter.message });
    return;
  }
  const anchor =
    filter.to && dateRange && filter.to < dateRange.to ? filter.to : undefined;
  res.json({
    ...summarise(records, { service: filter.service, anchor }),
    dataQuality,
  });
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// In production there is no Vite dev server, so the API also serves the built
// page (created by `npm run build`). In development this folder doesn't exist
// and Vite serves the page instead.
const WEB_DIST = path.resolve(here, "../../web/dist");
if (existsSync(path.join(WEB_DIST, "index.html"))) {
  app.use(express.static(WEB_DIST));
  app.get(/.*/, (_req, res) => {
    res.sendFile(path.join(WEB_DIST, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(
    `API on http://localhost:${PORT} (${records.length} clean rows from ${rawRows} raw)`,
  );
});
