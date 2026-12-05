# Deliverable Review Tracker

A full-stack web application built for remote software engineering teams to submit, review, and track project deliverables with persistent SQLite storage.

---

## Project Overview

**Deliverable Review Tracker** provides two purpose-built web interfaces backed by a single Node.js + Express REST API and SQLite database:

- **Developer Dashboard (`/`)**: Developers submit project deliverables (title, HTTPS GitHub repository URL, and summary), receive immediate inline validation feedback, and track live review statuses and reviewer comments.
- **Reviewer Dashboard (`/reviewer.html`)**: Reviewers view status summary counters, filter submissions in real time (`All`, `Pending`, `Approved`, `Changes Requested`), approve deliverables, or request changes with mandatory feedback.

---

## Problem Statement

Remote software teams often track project deliverables across scattered chat threads, spreadsheets, and email chains. Without a structured review workflow, submissions lack validation, review feedback gets lost, and developers have no clear visibility into what is approved versus what requires revisions.

**Deliverable Review Tracker** solves this with a lightweight, zero-bloat workflow featuring strict server-side validation, persistent SQLite storage, clear status tracking, and instant review visibility.

---

## Key Features

- **Developer Deliverable Submission**: Clean form with character counters, inline client + server validation, loading state, duplicate-submit protection, and auto-refreshing submission history.
- **Strict GitHub Repository URL Validation**: Uses Node's built-in `URL` constructor to enforce HTTPS `github.com/<owner>/<repo>` links (supporting optional `.git` and trailing `/`), rejecting spoofed domains, credentials, custom ports, query strings, hashes, and extra path segments.
- **Reviewer Workflow & Filtering**: Live status summary cards, instant client-side filtering across all four states, one-click approval (optional feedback), and mandatory non-whitespace feedback when requesting changes.
- **Persistent SQLite Storage**: Automatic schema initialization with `CHECK` constraints and 100% parameterized prepared statements via `better-sqlite3`.
- **Security Hardening**: DOM creation with `textContent` (no unsafe `innerHTML`), `target="_blank" rel="noopener noreferrer"` on external links, malformed JSON `400` handling, protective HTTP headers, and sanitized `500` error responses without stack trace leakage.
- **Automated Integration Tests**: 19 automated API tests powered by Node's built-in `node:test` runner and isolated in-memory SQLite databases (`:memory:`).

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Backend Runtime | Node.js 18+ |
| Web Framework | Express.js |
| Database | SQLite (`better-sqlite3`) |
| Frontend | HTML5, CSS3, Vanilla JavaScript (ES6+), Fetch API |
| Automated Testing | `node:test`, `node:assert/strict`, In-Memory SQLite |
| Version Control | Git & GitHub |

---

## Application Architecture

```text
+-----------------------+        REST JSON (Fetch API)        +-------------------+       Prepared SQL        +-------------+
| Developer Dashboard   |  --->  POST /api/submissions  --->  |                   |                           |             |
| (public/index.html)   |  <---  GET  /api/submissions  <---  |  Express Server   |  <--------------------->  |   SQLite    |
+-----------------------+                                     |    (server.js)    |      better-sqlite3       | data.sqlite |
                                                              |   + validate.js   |         (db.js)           |             |
+-----------------------+        REST JSON (Fetch API)        |                   |                           |             |
| Reviewer Dashboard    |  --->  PATCH /api/submissions/ ---> |                   |                           |             |
| (public/reviewer.html)|  <---        :id/review       <---  +-------------------+                           +-------------+
+-----------------------+
```

### File Responsibilities

- `server.js` — Exports `createApp(database)` for clean testability; mounts static assets, REST routes, malformed JSON `400` handler, security headers, and centralized `500` error handler.
- `db.js` — Initializes SQLite (`data.sqlite` or `:memory:`), enforces the `submissions` schema and `CHECK` constraint, and provides parameterized prepared-statement helpers.
- `validate.js` — Server-side validation for submission fields, strict HTTPS GitHub repository URLs, numeric route IDs, and review payloads.
- `seed.js` — Idempotent script that inserts three realistic demo submissions (`Approved`, `Changes Requested`, `Pending`) only when the table is empty.
- `public/index.html` — Developer Dashboard interface and client script.
- `public/reviewer.html` — Reviewer Dashboard interface, summary counters, client-side filtering, and review actions.
- `public/common.js` — Shared Fetch API wrappers, safe DOM helpers (`textContent`), date formatter, and client-side validation helpers.
- `public/style.css` — Responsive SaaS-style layout, typography, cards, and status badge styles.
- `test/api.test.js` — Automated integration test suite using `node:test` and isolated in-memory SQLite.

---

## Project Folder Structure

```text
deliverable-review-tracker/
├── server.js
├── db.js
├── validate.js
├── seed.js
├── package.json
├── .gitignore
├── public/
│   ├── index.html
│   ├── reviewer.html
│   ├── style.css
│   └── common.js
├── test/
│   └── api.test.js
├── README.md
└── TEST_LOG.md
```

---

## Database Schema

Table: `submissions` (stored in `data.sqlite`)

| Column | Type & Constraints | Description |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | Unique submission identifier |
| `title` | `TEXT NOT NULL` | Trimmed project title (3–100 chars) |
| `repo_url` | `TEXT NOT NULL` | Valid HTTPS GitHub repository URL |
| `summary` | `TEXT NOT NULL` | Trimmed project summary (10–500 chars) |
| `status` | `TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Changes Requested'))` | Current review state |
| `feedback` | `TEXT NULL` | Optional for Approved; mandatory for Changes Requested |
| `created_at` | `TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP` | UTC creation timestamp |
| `reviewed_at` | `TEXT NULL` | UTC timestamp of latest review |

---

## API Documentation

### 1. Create Submission

- **Endpoint:** `POST /api/submissions`
- **Request Body:**
  ```json
  {
    "title": "AI Research Assistant",
    "repo_url": "https://github.com/user/repository",
    "summary": "An AI-powered research paper assistant."
  }
  ```
- **Success Response (`201 Created`):**
  ```json
  {
    "id": 1,
    "title": "AI Research Assistant",
    "repo_url": "https://github.com/user/repository",
    "summary": "An AI-powered research paper assistant.",
    "status": "Pending",
    "feedback": null,
    "created_at": "2026-12-05 06:35:36",
    "reviewed_at": null
  }
  ```
- **Validation Error (`400 Bad Request`):**
  ```json
  {
    "errors": {
      "title": "Project title must be between 3 and 100 characters.",
      "repo_url": "Please provide a valid GitHub repository URL (e.g., https://github.com/owner/repo).",
      "summary": "Summary must be between 10 and 500 characters."
    }
  }
  ```

### 2. List Submissions

- **Endpoint:** `GET /api/submissions`
- **Success Response (`200 OK`):** JSON array of all submissions ordered newest first (`ORDER BY created_at DESC, id DESC`).

### 3. Review Submission

- **Endpoint:** `PATCH /api/submissions/:id/review`
- **Request Body:**
  ```json
  {
    "status": "Changes Requested",
    "feedback": "Please improve the project documentation."
  }
  ```
- **Success Response (`200 OK`):** Returns the updated submission object with updated `status`, `feedback`, and `reviewed_at`.
- **Error Responses:**
  - `400 Bad Request` — Invalid submission ID, invalid status, or missing/whitespace feedback when status is `Changes Requested`.
  - `404 Not Found` — Submission ID does not exist.

### Error Handling

- Malformed JSON payloads return `400 Bad Request` with `{ "error": "Malformed JSON request body." }`.
- Unexpected server errors return `500 Internal Server Error` with `{ "error": "Internal server error." }` (no stack traces exposed).

---

## Installation & Local Setup

### Prerequisites

- **Node.js 18+** (tested with Node.js v24.13.1)
- **npm**

### Setup Commands

```bash
npm install
npm run seed
npm start
```

> **Windows PowerShell Note:** If PowerShell execution policy restricts `npm.ps1`, run `npm.cmd install`, `npm.cmd run seed`, `npm.cmd start`, and `npm.cmd test`.

---

## Running the Application

- **Production / Standard Start:**
  ```bash
  npm start
  ```
- **Development Mode (auto-restart on file changes):**
  ```bash
  npm run dev
  ```

### Application URLs

- **Developer Dashboard:** http://localhost:3000/
- **Reviewer Dashboard:** http://localhost:3000/reviewer.html

---

## Seeding Demo Data

Populate `data.sqlite` with three sample records (one `Approved`, one `Changes Requested`, and one `Pending`):

```bash
npm run seed
```

Running `npm run seed` again will detect existing rows and skip insertion to prevent duplicates.

---

## Running Automated Tests

Execute the full `node:test` API test suite (runs against isolated `:memory:` SQLite and never modifies `data.sqlite`):

```bash
npm test
```

---

## Manual Testing Instructions

Follow these steps to verify both review outcomes and SQLite persistence end to end:

1. Start the server with `npm start` and open **Developer Dashboard** at http://localhost:3000/.
2. Submit a valid project (e.g., Title: `Distributed Rate Limiter`, GitHub URL: `https://github.com/acme-engineering/distributed-rate-limiter`, Summary: `Sliding-window HTTP rate limiter service with benchmarks.`).
3. Confirm the success banner appears, the form clears, and the new card appears at the top of **Submission History** with status **Pending**.
4. Open **Reviewer Dashboard** at http://localhost:3000/reviewer.html.
5. On the new Pending card, leave the feedback textarea empty and click **Request Changes** — verify the inline validation error appears and no invalid request is sent.
6. Enter constructive feedback (e.g., `Please document rate limit headers and add burst-load tests.`) and click **Request Changes** — verify the status badge changes to **Changes Requested** immediately and summary counters update.
7. Select another Pending submission and click **Approve** — verify its badge updates to **Approved** immediately and filter tabs (`All`, `Pending`, `Approved`, `Changes Requested`) filter the cards cleanly.
8. Stop the server (`Ctrl + C`) and start it again with `npm start`.
9. Reload both http://localhost:3000/ and http://localhost:3000/reviewer.html and confirm every submission, status, and feedback message persisted in `data.sqlite`.

For actual execution outputs, see [TEST_LOG.md](./TEST_LOG.md).

---

## Screenshots

> Add screenshots after running the application locally in your browser:

### Developer Dashboard
![Developer Dashboard Placeholder](./docs/screenshots/developer-dashboard.png)

### Reviewer Dashboard
![Reviewer Dashboard Placeholder](./docs/screenshots/reviewer-dashboard.png)

### Mobile Responsive View
![Mobile Responsive View Placeholder](./docs/screenshots/mobile-view.png)
