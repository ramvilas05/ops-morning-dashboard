# Service health: morning check

A one-page dashboard for an operations lead who has 10 minutes each morning and 30 days of usage data for 8 services. It answers three questions in order: is anything getting worse, where, and is it worth my time today?

## How to run

You need Node 22 (the version I built and tested on).

```bash
npm install && npm run dev
```

Then open http://localhost:5173. The API runs on port 3001 and the page reaches it through the Vite proxy at `/api`.

To run the tests:

```bash
npm test
```

There are no secrets and no `.env` file.

### Running it as one deployed service

For a hosted copy, the API can also serve the built page, so only one process is needed:

```bash
npm install --include=dev && npm run build
npm start
```

This serves the page and the API together on `PORT` (default 3001).

## What's on the page and why

From top to bottom:

**Needs attention.** The page compares each service's last 7 days with the 7 days before and lists any service that got clearly worse. This is the part the page points out without being asked. It always covers every service, even when a filter is on, so a problem can't hide behind a selection. Clicking a service name filters the page to it.

A service is flagged when its error rate or p95 latency is more than 25% higher than the previous week. I picked 25% by looking at the data: healthy services move at most about 12% from week to week, so 25% is roughly double normal noise. Error rate must also rise by at least 0.1 percentage points, so a jump from 0.01% to 0.02% doesn't raise an alarm.

**Three numbers.** Each compares the last 7 days with the 7 before.

| Number | Decision it supports |
|---|---|
| Error rate | Is this a normal week, or does someone need to look today? |
| Failed requests, with the share from the worst service | Where do I send people first? |
| Cost per 1,000 requests | Is spend growing faster than traffic, and worth a review? |

When one service is selected, the second card switches to that service's p95 latency, because "worst service" means nothing for a single service.

I compare whole weeks and use rates because weekend traffic is about 60% of weekday traffic. Comparing yesterday with the day before would mostly show the day of the week.

**Trend chart.** One line per service per day, switchable between error rate, p95 latency and requests. With all services shown, flagged services are coloured and the rest are grey, so the problem stands out. The same numbers are available as a table under the chart.

**Filters.** Service, and a from/to date range. The date range narrows the chart. The cards always compare the 7 days ending on the "to" date with the 7 before it.

**Data notes.** A short list of what was cleaned, so the reader knows what the numbers are built on.

### API

| Endpoint | Returns |
|---|---|
| `GET /api/services` | Service names and the date range of the data |
| `GET /api/usage?service=&from=&to=` | Cleaned daily rows, plus `dataQuality` |
| `GET /api/summary?service=&to=` | The three numbers, the attention list, the thresholds, plus `dataQuality` |

An unknown service returns 404 and a badly formed date returns 400.

## Data issues found and how each was handled

All cleaning is in one pure function, `cleanUsage` in [server/src/clean.ts](server/src/clean.ts). It runs once at startup and returns the cleaned rows plus a count of each fix.

| Issue | Where | What I did |
|---|---|---|
| Exact duplicate row | `payments-api`, 12 Oct, twice | Kept one |
| Service name in different casing | `Payments-API`, 19 Oct | Trimmed and lowercased all names |
| Two different rows for one service on one day | That same row, once renamed, clashes with the real `payments-api` row for 19 Oct | Kept the row closest to the service's usual request volume and dropped the other |
| Missing day | `web-gateway` has no row for 19 Oct | Reported it, did not fill it in |
| Missing latency | `p95_ms` is null for `media-resize` on 5 Oct and `auth-api` on 15 Oct | Kept the rows; they show as gaps and are left out of latency averages |
| Negative cost | `search`, 9 Oct, `-130.28` | Set cost to unknown for that row; it is left out of cost figures |
| Row out of date order | `ledger`, 25 Oct | Sorted |

The `Payments-API` row is the one worth explaining. Its numbers (588,035 requests, 46 ms p95) are nothing like `payments-api` (about 90,000 requests, 180 ms) and look exactly like `web-gateway`, which is the service missing a row that day. So it is almost certainly a `web-gateway` row with the wrong name. Lowercasing the name and adding the two rows together would have made `payments-api` look six times busier for a day. I dropped the row instead of moving it to `web-gateway`, because I can't prove where it belongs and I'd rather show a gap than a guess.

The cleaning also handles things I didn't find in this file but would expect in the next one: numbers stored as text, errors greater than requests, unusable dates, and rows with no request count. These are covered by tests.

One thing I deliberately did not clean: `search` gets much worse from 21 Oct (error rate from about 0.6% to 3.6%, p95 from about 250 ms to nearly 1,400 ms). That is a real problem, not bad data, and it is what the attention list shows.

## Assumptions

- The newest date in the file is "today". The page doesn't use the system clock, so an old file still gives sensible comparisons.
- Unknown is not zero. A missing or impossible value is left out of the calculation it affects, and the rest of the row is still used.
- Error rate is total errors divided by total requests over the period, not an average of daily rates.
- "p95 latency" on the card is the average of the daily p95 values. It is not a true p95 for the week, which can't be worked out from daily figures.
- Every service is expected to report every day between the first and last date in the file.
- Dates are `YYYY-MM-DD`. A row in any other format is dropped and counted.
- When two rows disagree, the one nearer the service's median volume is right. This would be wrong on a day with a real traffic spike.

## How I checked it

- **Tests:** 24 Vitest tests using small inline fixtures. `cleanUsage` has one test per issue above plus the ones I guarded against. The metric tests cover the rate calculation, the comparison windows, and the attention rule, including the two cases that should not be flagged.
- **By hand:** for `search` over 24–30 Oct I added up the raw file myself: 42,156 errors out of 1,564,182 requests, which is 2.70%. The API returns the same three numbers.
- **Endpoints:** I started the app with the one command and called each endpoint with curl, including an unknown service and a bad date.
- **The page:** I opened the default all-services view in a browser and checked it against the API output.
- **Not tied to this file:** I searched the source for service names and dates. There are none outside the tests.

I did not write tests for the React components, and I did not test the page in more than one browser.

## What I'd change with more time

**The main thing:** I'd stop the page treating a wrong-looking row as a quiet decision. The mislabelled `web-gateway` row is dropped and mentioned in a list at the bottom, but the ops lead can't see the row or overrule the choice. I'd add a small review view that shows each dropped or changed row with the reason, and lets them accept or correct it. Cleaning rules that guess should be visible to the person relying on the numbers.

Shorter list:

- Compare against the same weekday in earlier weeks, so a single bad day is caught sooner than a 7-day average allows.
- Add an alert for a service that stops reporting. Today a missing day is only a note.
- Tests for the API routes and the page.
- Share the types between server and page; they are written out twice.
- Dark mode, and a check on a phone-sized screen.

## Where I stopped

Everything in the core brief is done, along with the attention list and the date range filter. The gaps are the ones listed above: no component or route tests, and the date range narrows only the chart, not the cards' 7-day windows.
