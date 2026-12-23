## Incident 1: Late-Night IST Leads Missing From Next Morning's Digest

- Symptom / How I found it: Checking `server/lib/digest.js` and the dashboard flow, leads coming in late at night in IST risked missing the next morning's summary.

- Root cause: `digestWindow()` didn't pin the start of the day to `+05:30` and relied on an inclusive/awkward end boundary instead of a clean half-open window (`[start, end)`), so runs outside IST or right around midnight could shift or drop rows.

- Fix: `server/lib/digest.js` to anchor the IST yesterday window at `00:00:00.000+05:30`, end it 24 hours later, and query with `created_at >= ? AND created_at < ?` using ISO strings.

#--------------------------------------------------------------------------------------------------

## Incident 2: "Leads today" counter reset on server restart and drifted from IST midnight

- What happened:- The dashboard's "Leads today" counter (`GET /api/stats`) dropped back to `0` whenever the server restarted, and reset based on the host's local timezone string (`toDateString()`) instead of IST midnight.

- Root cause:- `server/app.js` tracked `leadsToday` and `counterDay` as in-memory variables inside `createApp()` and incremented them on `POST /api/leads`. Any restart wiped the count, and `toDateString()` did not reliably match the `Asia/Kolkata` (UTC+05:30) day boundary.

Fix:-
- Added an `istDayBounds(now)` helper outside `createApp` to compute the current IST day's `[startIso, endIso)` UTC bounds.
- Removed the in-memory `leadsToday` and `counterDay` variables and the counter update block in `POST /api/leads`.
- Updated `GET /api/stats` to query SQLite directly (`SELECT COUNT(*) AS count FROM leads WHERE created_at >= ? AND created_at < ?`) using `istDayBounds(clock())`.