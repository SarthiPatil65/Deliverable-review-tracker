# Project Audit Report — Deliverable Review Tracker

**Audit Date:** 2026-12-05  
**Environment:** Windows 11, Node.js `v24.13.1`, npm `11.8.0`, Express `^5.3.0`, SQLite via `better-sqlite3` `^13.2.0`, Ethers.js `^6.17.0`, Hardhat `^2.22.19`  
**Scope:** End-to-end verification of all 23 mandatory project requirements plus the 7 optional Web3 extension requirements across source code, SQLite schema, REST APIs, validation, frontend dashboards, security, seed script, automated tests, live Chromium UI & mobile layout, persistence, documentation, and Git readiness.  
**Related Docs:** [README.md](./README.md) &middot; [TEST_LOG.md](./TEST_LOG.md)

---

## Executive Summary Table

| Area | Status | Issues |
| --- | --- | --- |
| Project Structure | PASS | None — all 13 core files plus the modular Web3 files (`blockchain.js`, `hardhat.config.js`, `contracts/DeliverableRegistry.sol`, `scripts/deploy.js`) and screenshots are cleanly organized. |
| Database | PASS | None — `data.sqlite` schema (including nullable `tx_hash` with auto-migration), `CHECK` constraint, defaults, prepared statements, and `:memory:` test isolation verified. |
| Backend APIs | PASS | None — all 3 REST endpoints, status codes (`200`, `201`, `400`, `404`, `500`), malformed JSON handling, optional on-chain recording, and stack-trace suppression verified. |
| Validation | PASS | Two GitHub URL edge cases (`https://github.com:/user/repository` and `https://github.com/user/repo/../other`) were caught during audit and fixed in both `validate.js` and `public/common.js`. |
| Developer Dashboard | PASS | None — verified code, Fetch API integration, inline validation, XSS safety, `tx_hash` card display, and live headless Chromium desktop (`1440×900`) & mobile (`390×844`) checks (`0` console errors, `0px` overflow). |
| Reviewer Dashboard | PASS | None — verified code, Fetch API integration, all 4 filters after updates, mandatory feedback error, `tx_hash` card display, and live headless Chromium desktop (`1440×900`) & mobile (`390×844`) checks (`0` console errors, `0px` overflow). |
| Security | PASS | None — zero `innerHTML`/`eval` usage, 100% parameterized SQL, strict HTTPS GitHub links with `rel="noopener noreferrer"`, protective HTTP headers, and no committed secrets or DB files. |
| Seed Data | PASS | None — inserts 3 records (`Approved`, `Changes Requested`, `Pending`) only when empty; re-running `npm run seed` skips duplicates. |
| Automated Tests | PASS | None — **24/24** tests in `test/api.test.js` pass using isolated `:memory:` SQLite without modifying `data.sqlite`. |
| Persistence | PASS | None — verified across real `node server.js` stop and restart; all records, statuses, and feedback survived intact. |
| Optional Web3 Extension | PASS | None — verified live on Hardhat (`DeliverableRegistry.record(bytes32)` + `DeliverableRecorded` event + UI `tx_hash` rendering) and verified graceful offline fallback (`HTTP 200`, `tx_hash: null`). |
| Documentation | PASS | None — `README.md`, `TEST_LOG.md`, and `PROJECT_AUDIT_REPORT.md` are synchronized with real outputs, real screenshots, and `24/24` tests. |
| Git Readiness | PASS | None — `.gitignore` verified via `git check-ignore` (`node_modules/`, `data.sqlite`, `cache/`, `artifacts/`, `web3-deployment.json`, `.env` ignored); clean working tree on `main`. |

---

## 1. Project Structure Results — `PASS`

All required core files and optional Web3 modules were inspected directly in the workspace root:
- **Core Backend & Config:** `server.js`, `db.js`, `validate.js`, `seed.js`, `package.json`, `.gitignore`
- **Frontend:** `public/index.html`, `public/reviewer.html`, `public/style.css`, `public/common.js`
- **Optional Web3 Extension:** `blockchain.js`, `hardhat.config.js`, `contracts/DeliverableRegistry.sol`, `scripts/deploy.js`
- **Tests, Docs & Screenshots:** `test/api.test.js`, `README.md`, `TEST_LOG.md`, `PROJECT_AUDIT_REPORT.md`, `docs/screenshots/`

**Findings:**
- Responsibilities are cleanly separated across persistence, validation, HTTP/API, seeding, blockchain recording, shared client helpers, styling, and dashboards.
- `package.json` contains only required dependencies (`express`, `better-sqlite3`, `ethers`) and Hardhat devDependencies (`hardhat`, `@nomicfoundation/hardhat-ethers`), with zero unnecessary frontend frameworks.
- All npm scripts (`start`, `dev`, `seed`, `test`, `chain:compile`, `chain:node`, `chain:deploy`) are configured and tested.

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
  - `tx_hash TEXT NULL` (`notnull = 0`, auto-migrated safely via `ALTER TABLE` for pre-existing databases)
- **Prepared Statements & Parameterization:** Every query (`INSERT`, `SELECT`, `UPDATE`, `COUNT`) is precompiled with `db.prepare()` and uses bound parameters. Zero SQL string concatenation exists.
- **Test Isolation:** `createDatabase(':memory:')` is used in `test/api.test.js`; verified `data.sqlite` is untouched by `npm test`.

---

## 3. Backend API Audit Results — `PASS`

Inspected `server.js` and tested all endpoints live and via `node:test`:
- Exactly three main application endpoints exist:
  1. `POST /api/submissions` — Valid payload returns `201` with `status: "Pending"`, `feedback: null`, `reviewed_at: null`, `tx_hash: null`, and auto-generated `created_at`. Invalid payload returns `400` with `{ errors: { ... } }`.
  2. `GET /api/submissions` — Returns `200` with a JSON array ordered newest first (`ORDER BY created_at DESC, id DESC`), including `status`, `feedback`, and `tx_hash`.
  3. `PATCH /api/submissions/:id/review` — Valid `Approved` or `Changes Requested` (with feedback) returns `200` and updates `status`, `feedback`, and `reviewed_at`. For `Approved` reviews, records a SHA-256 `bytes32` hash via `blockchain.js` and saves `tx_hash` (falling back to `null` if the chain is offline). Missing/whitespace feedback for `Changes Requested`, invalid status, or non-integer ID returns `400`. Unknown ID returns `404`.
- **Middleware & Error Handling Verified:**
  - `express.json({ limit: '100kb' })` configured.
  - Static files served from `public/` (`GET /`, `/reviewer.html`, `/common.js`, `/style.css` all returned `200`).
  - Malformed JSON returns `400` `{ "error": "Malformed JSON request body." }`.
  - Unexpected server errors return `500` `{ "error": "Internal server error." }` with zero internal message or stack trace leakage.

---

## 4. Validation Audit Results — `PASS` (Fixed During Audit)

Inspected `validate.js` and verified all boundary and adversarial cases:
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

**Verified via code review, live headless Chromium (`msedge.exe --headless=new` over CDP) interactive execution, and visual screenshot inspection on desktop (`1440×900`) and mobile (`390×844`):**
- All 3 required inputs (`#title`, `#repo_url`, `#summary`) and submit button (`#submit-btn`) work with accessible labels and live character counters.
- Uses `fetch('/api/submissions')` for both `POST` and `GET`; zero hardcoded submission records.
- Inline error containers appear below invalid fields with `.input-invalid` and `aria-invalid="true"` highlighting (verified live with `https://gitlab.com/user/repo`).
- Loading state (`isSubmitting`, disabled buttons + spinner) prevents duplicate submissions.
- On success: clears form, shows `.alert-success`, refreshes the list with status badges, reviewer feedback, and optional `On-Chain Verification (Tx Hash)` boxes on approved cards, renders literal `<img src=x onerror=alert(1)>` safely as plain text (`0` injected `<img>` tags), and enforces `target="_blank" rel="noopener noreferrer"` on repo links.
- Responsive layout verified visually: 2-column desktop form collapses to 1-column mobile form (`390px`), `scrollWidth === innerWidth` (`390 === 390`, zero overflow).

---

## 6. Reviewer Dashboard Results — `PASS`

**Verified via code review, live headless Chromium interactive execution, and visual screenshot inspection on desktop (`1440×900`) and mobile (`390×844`):**
- Loads all submissions from `GET /api/submissions` and renders cards with title, clickable GitHub link, summary, timestamps, status badge, existing feedback box, optional `tx_hash` box, feedback `<textarea>`, **Approve**, and **Request Changes** buttons.
- Enforces mandatory non-whitespace feedback on **Request Changes** with per-card inline error message (`"Feedback is required when requesting changes."`) and `.input-invalid` highlight without sending invalid requests.
- On `PATCH` success, updates local state immediately with the server's saved record, recalculates all 4 summary counts (`All`, `Pending`, `Approved`, `Changes Requested`), updates filter tab counts, and re-renders the active filter view without extra API requests.
- Verified all 4 filter tabs live after review updates (`All`, `Pending`, `Approved`, `Changes Requested`).
- Responsive layout verified visually: 4-column desktop summary stat grid adapts cleanly to 2×2 on mobile (`390px`), equal-width buttons, `scrollWidth === innerWidth` (`390 === 390`, zero overflow).

---

## 7. Security Audit Results — `PASS`

Scanned all backend and frontend source files:
- **SQL Injection:** Protected via `better-sqlite3` prepared statements and bound parameters across all queries.
- **XSS / HTML Escaping:** Zero occurrences of `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, or `eval`. All dynamic text is inserted via `document.createElement` and `textContent`.
- **External Links:** `createRepoLink()` validates every URL against `isValidGitHubRepoUrl()` before setting `href`, and applies `target="_blank"` and `rel="noopener noreferrer"`.
- **HTTP Hardening:** `x-powered-by` disabled; `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer` enabled.
- **Secrets & Files:** No hardcoded passwords, private keys, or `.env` files exist in the repository.

---

## 8. Seed Script Results — `PASS`

Inspected `seed.js` and ran `npm.cmd run seed`:
- Defines 3 realistic demo submissions: 1 `Approved`, 1 `Changes Requested`, and 1 `Pending`.
- Checks `database.countSubmissions() > 0` before inserting.
- Re-running `npm.cmd run seed` skips duplicate insertion cleanly.

---

## 9. Automated Test Results — `PASS`

Executed `npm.cmd test` (`node --test` running `test/api.test.js`):
- **Tests Run:** 24
- **Passed:** 24
- **Failed:** 0
- **Skipped:** 0
- **Coverage:** Covers all submission creation & URL format edge cases, min/max length boundaries, default `Pending` status, approval, change requests, empty/whitespace feedback rejection, invalid status, unknown ID `404`, non-integer ID `400`, newest-first `GET` listing, malformed JSON `400`, sanitized `500` error handling, seed idempotency, `:memory:` SQLite isolation, SHA-256 `bytes32` hashing, `tx_hash` storage/clearing, and offline blockchain `ECONNREFUSED` graceful fallback.

---

## 10. End-to-End Testing Results — `PASS`

### A. Live Headless Chromium Interactive UI & Restart Persistence (Tests 1–7 on `http://localhost:3000`) — `PASS`
- **TEST 1 (Valid Submission + XSS Check):** Submitted `Visual Audit Alpha` with literal `<img src=x onerror=alert(1)>` → `.alert-success` shown, form cleared, card count `3 → 4`, badge `Pending`, `0` injected `<img>` tags, safe link attributes verified.
- **TEST 2 (Invalid GitHub URL):** Submitted `https://gitlab.com/user/repo` → inline `#repo_url-error` displayed, `.input-invalid` & `aria-invalid="true"` applied, card count unchanged (`4`).
- **TEST 3 (Reviewer Visibility):** Loaded `/reviewer.html` → `Visual Audit Alpha` visible at top with `Pending` badge; summary counts `Total=4, Pending=2, Approved=1, Changes Requested=1`.
- **TEST 4 (Empty Feedback Rejected):** Clicked `Request Changes` with whitespace `"   "` → inline `.field-error` shown, badge remained `Pending`.
- **TEST 5 (Request Changes + All 4 Filters):** Saved feedback → badge updated immediately to `Changes Requested`, counts updated to `Total=4, Pending=1, Approved=1, Changes Requested=2`; all 4 filter tabs verified.
- **TEST 6 (Second Project + Approve):** Submitted `Visual Audit Beta` (`.git` URL) and approved with feedback → badge updated immediately to `Approved`, counts updated to `Total=5, Pending=1, Approved=2, Changes Requested=2`.
- **TEST 7 (Server Stop & Restart Reload):** Stopped and restarted `node server.js`, reloaded both dashboards in Chromium → all 5 cards, statuses, and feedback persisted identically (`0` console/page errors).
- **Visual Screenshots Verified:** `docs/screenshots/developer-dashboard.png`, `docs/screenshots/reviewer-dashboard.png`, `docs/screenshots/mobile-view.png`, and `docs/screenshots/web3-onchain-approval.png`.

### B. Live Local Hardhat Web3 E2E & Offline Fallback — `PASS`
- Started local Hardhat node (`127.0.0.1:8545`) and deployed `DeliverableRegistry.sol` to `0x5FbDB2315678afecb367f032d93F642f64180aa3`.
- Approved submission `#3` via `PATCH /api/submissions/3/review` → `HTTP 200`, saved `tx_hash: "0x118483974c22d471a639cee96f5b6e39f69a58c15067339946b4cfaa51f3216f"`.
- Verified transaction receipt (`status: 1`), `DeliverableRecorded` event digest (`0x5ceefbc5196d22731bf9cc15d338a0e641c2a84ecf185b0076ee87fbed1f2a84`), `recordedAt` on-chain timestamp, and `.tx-hash-value` rendered on the Approved card in headless Chromium.
- Stopped the Hardhat node and approved submission `#4` → `HTTP 200`, `status: "Approved"`, `tx_hash: null` (graceful fallback confirmed).

---

## 11. Documentation Results — `PASS`

- **`README.md`:** Clear, professional guide covering overview, problem statement, key features, tech stack, architecture & file breakdown, folder structure, SQLite schema (including `tx_hash`), API reference, setup/run commands, manual testing steps, optional Web3 local Hardhat instructions, and real captured screenshots.
- **`TEST_LOG.md`:** Documents all 10 verification cases (8 core + 2 Web3), actual post-restart JSON output, `24/24` automated test summary, and the real ephemeral-port test harness bug fix.
- **`PROJECT_AUDIT_REPORT.md`:** Synchronized with `README.md` and `TEST_LOG.md` across all 30 criteria.

---

## 12. Git Readiness Results — `PASS`

Verified via `git status --short` and `git check-ignore -v`:
- `node_modules/` → ignored (`.gitignore:1`)
- `data.sqlite` (plus `-wal` and `-shm`) → ignored (`.gitignore:2-4`)
- `cache/`, `artifacts/`, `web3-deployment.json` → ignored (`.gitignore:5-7`)
- `.env` → ignored (`.gitignore:8`)
- Tracked files contain only clean source code, config, tests, screenshots, and documentation (zero credentials, zero SQLite databases, zero `node_modules`, zero Hardhat build artifacts).

---

## 13. Bugs Discovered

1. **Empty port colon accepted in GitHub URL validation (`validate.js` & `public/common.js`):**  
   `https://github.com:/user/repository` bypassed `/^https?:\/\/[^/]+:\d+/i` because `new URL()` normalizes an empty port specifier to `port === ""`.
2. **Dot-segment path traversal accepted via `URL` normalization (`validate.js` & `public/common.js`):**  
   `https://github.com/user/repo/../other` was normalized by `new URL()` to `/user/other` (2 segments), bypassing the strict two-segment path rule.
3. **Missing automated test coverage for max-length boundaries and sanitized HTTP `500` responses (`test/api.test.js`):**  
   Implementation handled both correctly, but automated assertions were missing prior to the audit.

---

## 14. Fixes Implemented

1. **Tightened authority colon & backslash check (`validate.js`, `public/common.js`):** Updated regex to `/^https?:\/\/[^/]+:/i` and added backslash rejection.
2. **Added raw-vs-normalized pathname check (`validate.js`, `public/common.js`):** Verified `trimmed.replace(/^https:\/\/github\.com/i, '') === parsed.pathname` to block dot-segment traversal (`/../`) and normalization bypasses.
3. **Expanded automated test suite (`test/api.test.js`):** Added tests for URL edge cases, max-length validation (#20), sanitized HTTP `500` handling (#21), and optional Web3 hashing/recording/offline fallback (#22–#24) — all **24/24** pass.
4. **Synchronized all documentation (`README.md`, `TEST_LOG.md`, `PROJECT_AUDIT_REPORT.md`):** Unified test counts (`24/24`), schema (`tx_hash`), Web3 walkthrough, and real captured screenshots.

---

## 15. Remaining Issues

None. All **23 mandatory acceptance criteria + 7 optional Web3 requirements (`30/30`)** are complete, tested, visually verified, documented consistently, and committed cleanly to Git.
