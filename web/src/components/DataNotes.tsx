import { shortDate } from "../format";
import type { DataQuality } from "../types";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Turns the cleaning counts into sentences. Only issues that actually occurred are listed. */
function notes(q: DataQuality): string[] {
  const i = q.issues;
  const count = (key: string) => i[key] ?? 0;
  const out: string[] = [];

  if (count("exactDuplicatesDropped") > 0)
    out.push(`${plural(count("exactDuplicatesDropped"), "exact duplicate row was", "exact duplicate rows were")} removed.`);
  if (count("namesNormalised") > 0)
    out.push(`${plural(count("namesNormalised"), "service name was", "service names were")} tidied (extra spaces or capitals).`);
  if (count("conflictingDuplicatesDropped") > 0)
    out.push(`${plural(count("conflictingDuplicatesDropped"), "row was", "rows were")} dropped because a service had two different rows for the same day. The row closest to that service's usual volume was kept.`);
  if (count("missingLatency") > 0)
    out.push(`${plural(count("missingLatency"), "row has", "rows have")} no latency reading. They show as gaps and are left out of latency averages.`);
  if (count("invalidCostNulled") > 0)
    out.push(`${plural(count("invalidCostNulled"), "row had", "rows had")} a missing or negative cost, which is left out of cost figures.`);
  if (count("invalidErrorsNulled") > 0)
    out.push(`${plural(count("invalidErrorsNulled"), "row had", "rows had")} an impossible error count, which is left out of error rates.`);
  if (count("valuesCoerced") > 0)
    out.push(`${plural(count("valuesCoerced"), "number was", "numbers were")} stored as text and converted.`);
  if (count("invalidRowsDropped") > 0)
    out.push(`${plural(count("invalidRowsDropped"), "row was", "rows were")} dropped for having no usable date, service or request count.`);
  if (q.missingDays.length > 0) {
    const shown = q.missingDays.slice(0, 5).map((m) => `${m.service} on ${shortDate(m.date)}`);
    const rest = q.missingDays.length - shown.length;
    out.push(`${plural(q.missingDays.length, "day has", "days have")} no data: ${shown.join(", ")}${rest > 0 ? ` and ${rest} more` : ""}. Nothing was filled in.`);
  }
  return out;
}

export default function DataNotes({ quality }: { quality: DataQuality }) {
  const list = notes(quality);
  return (
    <section className="panel" aria-label="Data notes">
      <h2>Data notes</h2>
      <p className="muted">
        {quality.cleanRows} of {quality.rawRows} rows used.
        {list.length === 0 && " No problems found in the data."}
      </p>
      {list.length > 0 && (
        <ul className="notes">
          {list.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
