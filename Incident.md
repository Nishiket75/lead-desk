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


#-------------------------------------------------------------------------------------------------------

## Incident 3: Slow `GET /api/leads` endpoint with a few hundred leads

What Happened:-
- Reproducing the reported latency on `GET /api/leads` pointed straight to the route handler in `server/app.js`, where the endpoint fetched leads and then looped over every row with `.map()`.
- Reading the handler showed repeated SQLite queries executed per lead inside that loop.

Root Cause:-
- An N+1 query pattern in `GET /api/leads`: after running `SELECT * FROM leads WHERE ...`, the `.map()` callback ran `SELECT name FROM users WHERE id = ?` (for owned leads) and `SELECT COUNT(*) AS count FROM notes WHERE lead_id = ?` for every lead.
- With a few hundred leads, those per-row round trips stacked up into multi-second response times.

Fix:-
- Replaced the per-row `.map()` queries in `server/app.js` with a single SQL query using `LEFT JOIN users` for `owner_name` and a `LEFT JOIN` to a grouped `notes` subquery (`COALESCE(note_counts.notes_count, 0) AS notes_count`), qualifying `ORDER BY leads.created_at DESC`.
- Added regression coverage in `test/performance.test.js` seeding 300 leads across assigned, unassigned, and multi-note cases to verify `owner_name`, `notes_count`, ordering, and response time.

#---------------------------------------------------------------------------------------------------------------

## Incident 4: Sales manager able to see leads from the Accounts team

How I found it:-
- Checked `GET /api/leads` in `server/app.js`, which delegates row filtering to `leadScope(req.user)` from `server/lib/access.js`.
- Inspecting `server/lib/access.js` showed the `manager` role grouped directly into the unrestricted `admin` branch.

What caused it:-
- In `server/lib/access.js`, `leadScope(user)` returned `{ where: '1 = 1', params: [] }` when `user.role === 'admin' || user.role === 'manager'`.
- That bypassed `user.team` filtering for managers, exposing `accounts` leads to a `sales` manager.

 How I fixed it:-
- Updated `leadScope(user)` in `server/lib/access.js` so only `admin` gets `{ where: '1 = 1', params: [] }`, while `manager` is restricted to `{ where: 'leads.team = ?', params: [user.team] }` and `member` stays scoped to in-team assigned or unassigned leads.
- Added a regression test in `test/leads.test.js` verifying `manager` team isolation alongside `member` and `admin` visibility (leaving single-lead `/api/leads/:id` routes scoped as a follow-up hardening note).

#---------------------------------------------------------------------------------------------------------------

## Incident 5: Notes Migration Backfill Failure
-What happened: Existing notes had missing content (399 rows in `data/lead-desk.db` left unbackfilled after migration).

-Root cause: `server/migrations/003_notes_content.sql` used WHERE content IS NOT NULL after adding content, matching no rows.

-Fix: Updated the migration to WHERE content IS NULL, manually backfilled the 399 rows in `data/lead-desk.db`, and added a node:test regression test (`test/notes.test.js`).

#----------------------------------------------------------------------------------------------------------------

## Incident 6: Duplicate leads and thank-you emails
-What happened: Submitting the enquiry form could cause a lead to appear twice in the list and receive the thank-you message twice.

-Root cause: POST /api/leads in server/app.js accepted submission_id without checking for duplicates or enforcing uniqueness in SQLite, allowing retries or concurrent requests to insert multiple rows.

-Fixes: Added a partial unique index on leads(submission_id) (where submission_id IS NOT NULL) via a new migration under server/migrations/ and updated POST /api/leads in server/app.js to check for an existing submission_id, insert the lead first (handling unique-constraint errors by returning the existing lead), and only send the thank-you email for newly inserted leads.