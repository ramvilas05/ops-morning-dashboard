import type { Summary } from "../types";

interface Props {
  summary: Summary;
  onSelect: (service: string) => void;
}

/** Always covers every service, whatever the filter, so a problem can't hide behind a selection. */
export default function AttentionList({ summary, onSelect }: Props) {
  const { attention, thresholds } = summary;
  const rule = `Flagged when error rate or p95 latency is more than ${thresholds.relativeIncreasePct}% higher than the previous ${thresholds.windowDays} days (error rate must also rise by at least ${thresholds.minErrorRateIncreasePp} percentage points).`;

  if (attention.length === 0) {
    return (
      <section className="attention ok" aria-label="Attention">
        <h2>
          <span aria-hidden="true">✓</span> Nothing flagged
        </h2>
        <p className="muted">No service got clearly worse this week. {rule}</p>
      </section>
    );
  }

  return (
    <section className="attention alert" aria-label="Attention">
      <h2>
        <span aria-hidden="true">⚠</span> Needs attention ({attention.length})
      </h2>
      <ul>
        {attention.map((item) => (
          <li key={item.service}>
            <button type="button" className="link" onClick={() => onSelect(item.service)}>
              {item.service}
            </button>
            <span>{item.reasons.join(" · ")}</span>
          </li>
        ))}
      </ul>
      <p className="muted">{rule}</p>
    </section>
  );
}
