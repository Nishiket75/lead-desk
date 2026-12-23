## Incident 1: Late-Night IST Leads Missing From Next Morning's Digest

- Symptom / How I found it: Checking `server/lib/digest.js` and the dashboard flow, leads coming in late at night in IST risked missing the next morning's summary.

- Root cause: `digestWindow()` didn't pin the start of the day to `+05:30` and relied on an inclusive/awkward end boundary instead of a clean half-open window (`[start, end)`), so runs outside IST or right around midnight could shift or drop rows.

- Fix: `server/lib/digest.js` to anchor the IST yesterday window at `00:00:00.000+05:30`, end it 24 hours later, and query with `created_at >= ? AND created_at < ?` using ISO strings.
