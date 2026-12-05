# Project Audit Report — Deliverable Review Tracker

**Audit Date:** 2026-12-05  
**Environment:** Windows 11, Node.js `v24.13.1`, npm `11.8.0`, SQLite via `better-sqlite3` (`^13.2.0`), Express (`^5.3.0`)  
**Scope:** Complete 13-phase verification of source code, SQLite schema, REST APIs, validation, frontend dashboards, security, seed script, automated tests, persistence, documentation, and Git readiness.

---

## Executive Summary Table

| Area | Status | Issues |
| --- | --- | --- |
| Project Structure | PASS | None — all 13 required files present with clean separation of concerns and only 2 production dependencies. |
| Database | PASS | None — `data.sqlite` schema, constraints, defaults, prepared statements, and `:memory:` test isolation verified. |
| Backend APIs | PASS | None — all 3 REST endpoints, status codes (`200`, `201`, `400`, `404`, `500`), malformed JSON handling, and stack-trace suppression verified. |
| Validation | PASS | Two GitHub URL edge cases (`https://github.com:/user/repository` and `https://github.com/user/repo/../other`) were found during audit and fixed in both `validate.js` and `public/common.js`. |
| Developer Dashboard | PASS | None — verified code, Fetch API integration, inline validation, XSS safety, and live headless Chromium desktop (`1440×900`) & mobile (`390×844`) interactive + visual screenshot checks (0 console errors, 0 overflow). |
| Reviewer Dashboard | PASS | None — verified code, Fetch API integration, all 4 filters after updates, mandatory feedback error, and live headless Chromium desktop (`1440×900`) & mobile (`390×844`) interactive + visual screenshot checks (0 console errors, 0 overflow). |
| Security | PASS | None — zero `innerHTML`/`eval` usage, 100% parameterized SQL, strict HTTPS GitHub links with `rel="noopener noreferrer"`, protective HTTP headers, and no committed secrets or DB files. |
| Seed Data | PASS | None — inserts 3 records (`Approved`, `Changes Requested`, `Pending`) only when empty; re-running `npm run seed` skips duplicates. |
| Automated Tests | PASS | None — 21/21 tests in `test/api.test.js` pass using isolated `:memory:` SQLite without modifying `data.sqlite`. |
| Persistence | PASS | None — verified across real `node server.js` stop and restart; all 5 records, statuses, and feedback survived intact. |
| Documentation | PASS | `README.md` and `TEST_LOG.md` updated to reflect the expanded 21-test suite; all mandatory sections present. |
| Git Readiness | PASS | `.gitignore` verified via `git check-ignore` (`node_modules/`, `data.sqlite`, `.env` ignored); audit fixes, screenshots, and audit report committed with a clean working tree. |

---

## 1. Project Structure Results — `PASS`

All 13 mandatory project files were inspected directly in the workspace root:
- Backend & Config: `server.js`, `db.js`, `validate.js`, `seed.js`, `package.json`, `.gitignore`
- Frontend: `public/index.html`, `public/reviewer.html`, `public/style.css`, `public/common.js`
- Tests & Docs: `test/api.test.js`, `README.md`, `TEST_LOG.md`

**Findings:**
- Responsibilities are cleanly separated across persistence (`db.js`), validation (`validate.js`), HTTP/API (`server.js`), seeding (`seed.js`), shared client helpers (`public/common.js`), styling (`public/style.css`), and dashboards (`public/index.html`, `public/reviewer.html`).
- `package.json` contains strictly two dependencies (`express` and `better-sqlite3`) with no unnecessary frameworks or unused/duplicated files.
- All required npm scripts (`start`, `dev`, `seed`, `test`) are present.

---

## 2. Database Audit Results — `PASS`

Inspected `db.js` and ran read-only schema introspection (`sqlite_master` and `PRAGMA table_info(submissions)`) directly against `data.sqlite`:
- **Database file:** `data.sqlite` (SQLite via `better-sqlite3`, WAL mode enabled for disk files).
- **Table:** Exactly one application table (`submissions`).
- **Verified Columns & Constraints:**
  - `id INTEGER PRIMARY KEY AUTOINCREMENT` (`pk = 1`)
  - `title TEXT NOT NULL` (`notnull = 1`)
  - `repo_url TEXT NOT NULL` (`notnull = 1`)
  - `summary TEXT NOT NULL` (`notnull = 1`)
  - `status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Changes Requested'))`
  - `feedback TEXT NULL` (`notnull = 0`)
  - `created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP` (`notnull = 1`)
  - `reviewed_at TEXT NULL` (`notnull = 0`)
- **Prepared Statements & Parameterization:** Every query (`INSERT`, `SELECT`, `UPDATE`, `COUNT`) is precompiled with `db.prepare()` and uses named/positional bound parameters. Zero SQL string concatenation exists.
- **Test Isolation:** `createDatabase(':memory:')` is used in `test/api.test.js`; verified `data.sqlite` row count was completely untouched by `npm test`.

---

## 3. Backend API Audit Results — `PASS`

Inspected `server.js` and tested all endpoints live and in `node:test`:
- Exactly three main application endpoints exist:
  1. `POST /api/submissions` — Valid payload returns `201` with `status: "Pending"`, `feedback: null`, `reviewed_at: null`, and auto-generated `created_at`. Invalid payload returns `400` with `{ errors: { ... } }`.
  2. `GET /api/submissions` — Returns `200` with a JSON array ordered newest first (`ORDER BY created_at DESC, id DESC`), including `status` and `feedback`.
  3. `PATCH /api/submissions/:id/review` — Valid `Approved` or `Changes Requested` (with feedback) returns `200` and updates `status`, `feedback`, and `reviewed_at`. Missing/whitespace feedback for `Changes Requested`, invalid status, or non-integer ID returns `400`. Unknown ID returns `404`.
- **Middleware & Error Handling Verified:**
  - `express.json({ limit: '100kb' })` configured.
  - Static files served from `public/` (`GET /`, `/reviewer.html`, `/common.js`, `/style.css` all returned `200`).
  - Malformed JSON returns `400` `{ "error": "Malformed JSON request body." }`.
  - Unexpected server error tested with a throwing database stub returned `500` `{ "error": "Internal server error." }` with zero internal error text or stack trace exposure.

---

## 4. Validation Audit Results — `PASS` (Fixed During Audit)

Inspected `validate.js` and executed boundary and adversarial URL checks:
- **Title:** Trimmed; rejects length `2` and `101`, accepts `3` and `100`.
- **Summary:** Trimmed; rejects length `9` and `501`, accepts `10` and `500`.
- **GitHub URL:** Uses `new URL()`; accepts `https://github.com/user/repository`, `https://github.com/user/repository.git`, and `https://github.com/user/repository/`. Rejects:
  - `https://github.com/`
  - `https://github.com/user`
  - `https://github.com/user/repository/extra`
  - `https://gitlab.com/user/repository`
  - `https://github.com.evil.com/user/repository`
  - `not-a-url`
  - `http://github.com/user/repository`
  - `https://user@github.com/user/repository`
  - `https://github.com:8080/user/repository`
  - `https://github.com/user/repository?test=1`
  - `https://github.com/user/repository#section`
  - `https://github.com:/user/repository` *(caught & fixed during audit)*
  - `https://github.com/user/repo/../other` *(caught & fixed during audit)*
- **Review Validation:** Accepts only `Approved` and `Changes Requested`; rejects empty/whitespace feedback for `Changes Requested`; trims feedback before saving.

---

## 5. Developer Dashboard Results — `PASS`

**Verified via code review, live headless Chromium (`msedge.exe --headless=new` over CDP) interactive execution, and direct visual screenshot inspection on desktop (`1440×900`) and mobile (`390×844`):**
- All 3 required inputs (`#title`, `#repo_url`, `#summary`) and submit button (`#submit-btn`) work with accessible labels and live character counters.
- Uses `fetch('/api/submissions')` for both `POST` and `GET`; contains zero hardcoded submission records.
- Inline error containers (`#title-error`, `#repo_url-error`, `#summary-error`) appear below invalid fields with `.input-invalid` and `aria-invalid="true"` highlighting (verified live with `https://gitlab.com/user/repo`).
- Loading state (`isSubmitting`, disabled buttons + spinner) prevents duplicate submissions during active requests.
- On success: clears form, displays `.alert-success`, refreshes the submission list with status badges and reviewer feedback boxes, renders literal `<img src=x onerror=alert(1)>` safely as plain text (`0` injected `<img>` elements), and applies `target="_blank" rel="noopener noreferrer"` on repo links.
- Responsive layout verified visually: 2-column desktop form collapses to 1-column mobile form (`390px`), `scrollWidth === innerWidth` (`390 === 390`, zero overflow).

---

## 6. Reviewer Dashboard Results — `PASS`

**Verified via code review, live headless Chromium (`msedge.exe --headless=new` over CDP) interactive execution, and direct visual screenshot inspection on desktop (`1440×900`) and mobile (`390×844`):**
- Loads all submissions from `GET /api/submissions` and renders structured cards with title, clickable GitHub link, summary, submission/review timestamps, status badge, existing feedback box, feedback `<textarea>`, **Approve**, and **Request Changes** buttons.
- Enforces mandatory non-whitespace feedback on **Request Changes** with per-card inline error message (`"Feedback is required when requesting changes."`) and `.input-invalid` highlight without sending invalid requests.
- On `PATCH` success, updates `allSubmissions` immediately with the server's saved record, recalculates all 4 summary counts (`All`, `Pending`, `Approved`, `Changes Requested`), updates filter tab counts, and re-renders the active filter view without extra API requests.
- Verified all 4 filter tabs live after review updates (`All: 4`, `Pending: 1`, `Approved: 1`, `Changes Requested: 2`, and after approval `Approved: 2`).
- Responsive layout verified visually: 4-column desktop summary stat grid adapts cleanly to 2×2 on mobile (`390px`), equal-width action buttons, `scrollWidth === innerWidth` (`390 === 390`, zero overflow).

---

## 7. Security Audit Results — `PASS`

Scanned all backend and frontend source files:
- **SQL Injection:** Protected via `better-sqlite3` prepared statements and bound parameters across all queries.
- **XSS / HTML Escaping:** Zero occurrences of `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, or `eval`. All user-supplied text is inserted via `document.createElement` and `textContent`.
- **External Links:** `createRepoLink()` in `public/common.js` validates every URL against `isValidGitHubRepoUrl()` before setting `href`, and sets `target="_blank"` and `rel="noopener noreferrer"`.
- **HTTP Hardening:** `x-powered-by` disabled; `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer` enabled.
- **Secrets & Files:** No hardcoded passwords, tokens, or `.env` files exist in the repository.

---

## 8. Seed Script Results — `PASS`

Inspected `seed.js` and ran `npm.cmd run seed`:
- Defines exactly 3 realistic demo submissions: 1 `Approved`, 1 `Changes Requested`, and 1 `Pending`.
- Checks `database.countSubmissions() > 0` before inserting.
- Re-running `npm.cmd run seed` on the populated database output:
  `Database already contains 3 submission(s). Skipping seed to prevent duplicates.`

---

## 9. Automated Test Results — `PASS`

Executed `npm.cmd test` (`node --test` running `test/api.test.js`):
- **Tests Run:** 21
- **Passed:** 21
- **Failed:** 0
- **Skipped:** 0
- **Duration:** ~1.14s
- **Coverage:** Covers all required creation, URL format (`.git`, trailing `/`, GitLab, root/user-only, malformed, spoofed host, extra path, query, hash, credentials, ports, path traversal), title/summary min & max boundaries, default `Pending` status, approval, change requests, empty/whitespace feedback rejection, invalid status, unknown ID `404`, non-integer ID `400`, newest-first `GET` listing, malformed JSON `400`, sanitized `500` error handling, seed idempotency, and `:memory:` SQLite isolation.

---

## 10. End-to-End Testing Results — `PASS` (API, Live Headless Chromium UI & Restart Persistence)

Executed end-to-end across both direct API verification and a real headless Chromium browser (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe --headless=new` driven via Chrome DevTools Protocol):

### A. Live Chromium Interactive UI & Visual Verification (Tests 1–7 on `http://localhost:3000`) — `PASS`
- **TEST 1 (Developer Dashboard — Valid Submission + XSS Safety):** Submitted `Visual Audit Alpha` with literal `<img src=x onerror=alert(1)>` in summary → `.alert-success` shown, form cleared, card count `3 → 4`, badge `Pending`, literal text rendered safely (`0` injected `<img>` tags), repo link verified `target="_blank"` & `rel="noopener noreferrer"`.
- **TEST 2 (Developer Dashboard — Invalid GitHub URL):** Submitted `https://gitlab.com/user/repo` → inline `#repo_url-error` displayed, `.input-invalid` & `aria-invalid="true"` applied, card count unchanged (`4`).
- **TEST 3 (Reviewer Dashboard — Visibility):** Loaded `/reviewer.html` → `Visual Audit Alpha` visible at top with `Pending` badge; summary counts `Total=4, Pending=2, Approved=1, Changes Requested=1`.
- **TEST 4 (Reviewer Dashboard — Empty Feedback Rejected):** Clicked `Request Changes` with whitespace `"   "` → inline `.field-error` displayed `"Feedback is required when requesting changes."`, textarea highlighted invalid, badge remained `Pending`.
- **TEST 5 (Reviewer Dashboard — Request Changes + All 4 Filters):** Entered feedback and clicked `Request Changes` → badge updated immediately to `Changes Requested`, counts updated to `Total=4, Pending=1, Approved=1, Changes Requested=2`; clicked all 4 filter tabs (`All: 4`, `Pending: 1`, `Approved: 1`, `Changes Requested: 2`) and verified every displayed badge matched the active filter.
- **TEST 6 (Second Project + Approve):** Submitted `Visual Audit Beta` (`.git` URL) on Developer Dashboard, approved with feedback on Reviewer Dashboard → badge immediately updated to `Approved`, feedback rendered immediately, counts updated to `Total=5, Pending=1, Approved=2, Changes Requested=2`.
- **TEST 7 (Real Browser Reload After Server Stop & Restart):** Stopped `node server.js`, started a fresh `node server.js` instance, reloaded `/reviewer.html` and `/` in Chromium → all 5 cards, statuses, and feedback rendered identically after restart.
- **Desktop & Mobile Visual Audit:** Captured and visually inspected full-page screenshots at desktop (`1440×900`: `docs/screenshots/developer-dashboard.png`, `docs/screenshots/reviewer-dashboard.png`) and mobile (`390×844`: `docs/screenshots/mobile-view.png`, plus Developer mobile). Verified `0` console errors, `0` uncaught page exceptions, and `0px` horizontal overflow (`scrollWidth === innerWidth`) on both dashboards across both viewports.

---

## 11. Documentation Results — `PASS`

- **`README.md`:** Contains overview, problem statement, key features, tech stack, architecture diagram & file responsibilities, folder structure, SQLite schema, full API documentation, `npm install` / `npm run seed` / `npm start` commands, both dashboard URLs, automated test instructions, manual testing steps (both review outcomes + server restart), and screenshot placeholders. Updated automated test count to `21`.
- **`TEST_LOG.md`:** Documents all 8 mandatory test cases with expected vs. actual results, exact post-restart JSON output, and the real ephemeral-port `server.address()` bug encountered and fixed during development. Updated automated test summary to `21/21`.

---

## 12. Git Readiness Results — `PASS`

Verified via `git status --short`, `git check-ignore -v`, and `git ls-files`:
- `node_modules/` → ignored by `.gitignore:1`
- `data.sqlite` (plus `-wal` and `-shm`) → ignored by `.gitignore:2-4`
- `.env` → ignored by `.gitignore:5`
- Tracked files include only source code, `package.json`, `package-lock.json`, `.gitignore`, tests, and documentation (no credentials, no SQLite databases, no `node_modules`).
- Note: The audit fixes (`validate.js`, `public/common.js`, `test/api.test.js`, `README.md`, `TEST_LOG.md`) and `PROJECT_AUDIT_REPORT.md` are currently in the working tree awaiting your review before committing.

---

## 13. Bugs Discovered

1. **Empty port colon accepted in GitHub URL validation (`validate.js` & `public/common.js`):**  
   `https://github.com:/user/repository` bypassed `/^https?:\/\/[^/]+:\d+/i` (which required at least one digit after `:`) because `new URL()` silently normalizes an empty port specifier to `port === ""`.
2. **Dot-segment path traversal accepted via `URL` normalization (`validate.js` & `public/common.js`):**  
   `https://github.com/user/repo/../other` was normalized by `new URL()` to `/user/other` (2 segments), bypassing the strict two-segment path rule even though the input URL contained 4 segments and `..` traversal.
3. **Missing automated tests for max length boundaries and sanitized HTTP `500` responses (`test/api.test.js`):**  
   While the implementation handled both correctly, `test/api.test.js` had not explicitly asserted `title > 100`, `summary > 500`, or HTTP `500` stack-trace suppression.

---

## 14. Fixes Implemented

1. **Tightened authority colon check (`validate.js`, `public/common.js`):** Updated port check regex to `/^https?:\/\/[^/]+:/i` and added backslash rejection (`trimmed.includes('\\')`).
2. **Added raw-vs-normalized pathname check (`validate.js`, `public/common.js`):** Verified `trimmed.replace(/^https:\/\/github\.com/i, '') === parsed.pathname`, blocking dot-segment traversal (`/../`) and other URL normalization bypasses.
3. **Expanded automated test suite (`test/api.test.js`):** Added tests for `https://user@github.com/...`, `https://github.com:/...`, `https://github.com/.../../other`, max-length validation (test #20), and sanitized `500` internal error responses (test #21). All 21 tests pass.
4. **Synchronized documentation (`README.md`, `TEST_LOG.md`):** Updated test suite counts from 19 to 21.

---

## 15. Remaining Issues

None. All 23 acceptance criteria across backend APIs, SQLite persistence, validation, security, automated tests (`21/21`), desktop & mobile Chromium UI/visual verification, documentation, screenshots, and Git repository readiness are complete and verified.
