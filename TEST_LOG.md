# Test Execution Log — Deliverable Review Tracker

**Environment:** Windows 11, Node.js `v24.13.1`, npm `11.8.0`, Express `^5.3.0`, SQLite via `better-sqlite3` `^13.2.0`, Ethers.js `^6.17.0`, Hardhat `^2.22.19`  
**Automated Test Suite (`npm test`):** 24 tests run, **24 passed**, 0 failed (isolated in-memory SQLite `:memory:`)  
**Related Docs:** [README.md](./README.md) &middot; [PROJECT_AUDIT_REPORT.md](./PROJECT_AUDIT_REPORT.md)

---

## Verification Test Matrix

| # | Test Case | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- |
| 1 | Invalid GitHub URL rejected (`https://gitlab.com/team/repo`) | HTTP `400` with structured `errors.repo_url` message | HTTP `400` `{ "errors": { "repo_url": "Please provide a valid GitHub repository URL (e.g., https://github.com/owner/repo)." } }` | **PASS** |
| 2 | Valid GitHub URL accepted (`https://github.com/acme-engineering/distributed-rate-limiter`) | HTTP `201` with new record, status `Pending`, feedback `null` | HTTP `201` returned record `id: 4`, `status: "Pending"`, `feedback: null`, `created_at: "2026-12-05 06:35:36"` | **PASS** |
| 3 | Feedback required for `Changes Requested` (whitespace `"   "`) | HTTP `400` with structured `errors.feedback` message | HTTP `400` `{ "errors": { "feedback": "Feedback is required when requesting changes." } }` | **PASS** |
| 4 | Approval successfully saved (`PATCH /api/submissions/3/review`) | HTTP `200`, status `Approved`, `reviewed_at` populated | HTTP `200`, record `#3` updated to `status: "Approved"`, `feedback: "All onboarding API endpoints verified."`, `reviewed_at: "2026-12-05 06:35:36"` | **PASS** |
| 5 | Updated feedback successfully saved (`PATCH /api/submissions/4/review`) | HTTP `200`, status `Changes Requested`, trimmed feedback saved | HTTP `200`, record `#4` updated to `status: "Changes Requested"`, `feedback: "Please document rate limit headers and add burst-load tests."` | **PASS** |
| 6 | Unknown submission returns `404` (`PATCH /api/submissions/9999/review`) | HTTP `404` JSON error response | HTTP `404` `{ "error": "Submission not found." }` | **PASS** |
| 7 | Malformed JSON returns `400` (`POST /api/submissions` with `{invalid-json`) | HTTP `400` JSON error without stack trace | HTTP `400` `{ "error": "Malformed JSON request body." }` (no `stack` field) | **PASS** |
| 8 | Database persistence after server restart (PID `20920` stopped, PID `17428` started) | All submitted records, statuses, and feedback retained in `data.sqlite` | HTTP `200` on `GET /api/submissions` returned all 4 records newest-first with preserved statuses, feedback, and timestamps | **PASS** |
| 9 | Web3 on-chain approval recording on live Hardhat node (`DeliverableRegistry` at `0x5FbDB2315678afecb367f032d93F642f64180aa3`) | HTTP `200`, valid `0x...` `tx_hash` saved, `DeliverableRecorded` event emitted with SHA-256 digest, displayed in UI | HTTP `200`, `tx_hash: "0x118483974c22d471a639cee96f5b6e39f69a58c15067339946b4cfaa51f3216f"`, SHA-256 `0x5ceefbc5196d22731bf9cc15d338a0e641c2a84ecf185b0076ee87fbed1f2a84` verified in receipt logs & `recordedAt`, rendered in `.tx-hash-value` | **PASS** |
| 10 | Web3 graceful fallback with Hardhat node stopped (`ECONNREFUSED 127.0.0.1:8545`) | HTTP `200`, status `Approved`, `tx_hash: null` | HTTP `200`, record `#4` saved with `status: "Approved"` and `tx_hash: null` | **PASS** |

---

## Actual Submission List Output After Server Restart

The server process (`node server.js`, PID `20920`) was stopped after running tests 1–7 and restarted as a fresh process (PID `17428`). Querying `GET http://localhost:3000/api/submissions` immediately after restart returned HTTP `200` with the following exact JSON payload:

```json
[
  {
    "id": 4,
    "title": "Distributed Rate Limiter",
    "repo_url": "https://github.com/acme-engineering/distributed-rate-limiter",
    "summary": "Sliding-window HTTP rate limiter service with Redis-compatible API and benchmark suite.",
    "status": "Changes Requested",
    "feedback": "Please document rate limit headers and add burst-load tests.",
    "created_at": "2026-12-05 06:35:36",
    "reviewed_at": "2026-12-05 06:35:36"
  },
  {
    "id": 3,
    "title": "Customer Onboarding Portal API",
    "repo_url": "https://github.com/acme-engineering/onboarding-portal-api",
    "summary": "REST API service managing workspace provisioning, role-based invite links, and step-by-step onboarding checklist progress.",
    "status": "Approved",
    "feedback": "All onboarding API endpoints verified.",
    "created_at": "2026-12-05 06:31:13",
    "reviewed_at": "2026-12-05 06:35:36"
  },
  {
    "id": 2,
    "title": "Real-Time Webhook Dispatcher",
    "repo_url": "https://github.com/acme-engineering/webhook-dispatcher",
    "summary": "Reliable outbound webhook delivery worker supporting exponential backoff retries, HMAC signing, and dead-letter logging.",
    "status": "Changes Requested",
    "feedback": "Please add retry timeout configuration to the README and include unit tests for invalid HMAC signature verification.",
    "created_at": "2026-12-05 06:31:13",
    "reviewed_at": "2026-12-03 14:15:00"
  },
  {
    "id": 1,
    "title": "Cloud Cost Analytics Service",
    "repo_url": "https://github.com/acme-engineering/cloud-cost-analytics",
    "summary": "Automated daily cloud spend ingestion pipeline with per-service budget alerts and CSV export endpoints.",
    "status": "Approved",
    "feedback": "Clean architecture, thorough edge-case validation, and clear setup instructions. Ready for release.",
    "created_at": "2026-12-05 06:31:13",
    "reviewed_at": "2026-12-01 10:30:00"
  }
]
```

Both static dashboard pages (`GET /` and `GET /reviewer.html`) also returned HTTP `200`.

---

## Real Bug Encountered & Resolution

### Issue: Ephemeral Port Lookup Returned `null` in Test Harness

- **What caused it:** During initial Express API smoke testing, the test harness called `const server = app.listen(0, '127.0.0.1');` and immediately attempted `const { port } = server.address();` synchronously before the underlying TCP socket finished binding.
- **How it was identified:** Running the Phase 5 REST API smoke test threw `TypeError: Cannot destructure property 'port' of 'server.address(...)' as it is null.` on Windows with Node.js v24.13.1.
- **How it was fixed:** Updated the server startup helper (`startTestServer()` in `test/api.test.js`) to explicitly `await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); })` before accessing `server.address().port`. After applying this fix, the automated integration test suite (now 24/24 tests) ran reliably without race conditions.
