import { compact, percent, rangeLabel, signedPercent } from "../format";
import type { Comparison, Summary } from "../types";

interface CardProps {
  label: string;
  value: string;
  comparison: Comparison;
  threshold: number;
  detail: string;
  helps: string;
}

/** For every card here, up is worse. A move past the alert threshold gets a colour and a word. */
function Card({ label, value, comparison, threshold, detail, helps }: CardProps) {
  const change = comparison.changePct;
  let tone = "neutral";
  let word = "about the same";
  if (change !== null && change > threshold) [tone, word] = ["bad", "worse"];
  else if (change !== null && change < -threshold) [tone, word] = ["good", "better"];

  return (
    <article className="card">
      <h3>{label}</h3>
      <p className="card-value">{value}</p>
      <p className={`card-change ${tone}`}>
        {change === null ? (
          "No earlier week to compare"
        ) : (
          <>
            <span aria-hidden="true">{change > 0 ? "▲" : change < 0 ? "▼" : "•"}</span>{" "}
            {signedPercent(change)} vs previous 7 days · {word}
          </>
        )}
      </p>
      <p className="card-detail">{detail}</p>
      <p className="card-helps">{helps}</p>
    </article>
  );
}

export default function MetricCards({ summary }: { summary: Summary }) {
  const { errorRate, failedRequests, p95, costPer1kRequests, thresholds } = summary;
  const threshold = thresholds.relativeIncreasePct;
  const dash = "–";
  const top = failedRequests.topService;

  return (
    <section aria-label="Key numbers">
      {summary.windows && (
        <p className="muted">
          Last 7 days ({rangeLabel(summary.windows.current)}) compared with the 7 days
          before ({rangeLabel(summary.windows.previous)}).
        </p>
      )}
      <div className="cards">
        <Card
          label="Error rate"
          value={errorRate.current === null ? dash : percent(errorRate.current)}
          comparison={errorRate}
          threshold={threshold}
          detail={
            errorRate.previous === null
              ? ""
              : `Was ${percent(errorRate.previous)} the week before`
          }
          helps="Decide: is this a normal week, or does someone need to look today?"
        />

        {summary.service === null ? (
          <Card
            label="Failed requests"
            value={failedRequests.current === null ? dash : compact(failedRequests.current)}
            comparison={failedRequests}
            threshold={threshold}
            detail={
              top ? `${top.sharePct.toFixed(0)}% of them come from ${top.service}` : ""
            }
            helps="Decide: where to send people first."
          />
        ) : (
          <Card
            label="p95 latency"
            value={p95.current === null ? dash : `${Math.round(p95.current)} ms`}
            comparison={p95}
            threshold={threshold}
            detail={
              p95.previous === null
                ? ""
                : `Was ${Math.round(p95.previous)} ms the week before (average of daily p95)`
            }
            helps="Decide: is it getting slow for users, even before it fails?"
          />
        )}

        <Card
          label="Cost per 1,000 requests"
          value={
            costPer1kRequests.current === null
              ? dash
              : `$${costPer1kRequests.current.toFixed(3)}`
          }
          comparison={costPer1kRequests}
          threshold={threshold}
          detail={
            costPer1kRequests.previous === null
              ? ""
              : `Was $${costPer1kRequests.previous.toFixed(3)} the week before`
          }
          helps="Decide: is spend growing faster than traffic and worth a review?"
        />
      </div>
    </section>
  );
}
