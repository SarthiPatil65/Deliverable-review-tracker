# Deliverable Review Tracker

A clean, full-stack web application that helps remote software teams submit, review, and track project deliverables in one place—backed by a Node.js + Express REST API, a persistent SQLite database, and an optional local Web3 audit trail.

---

## Overview

**Deliverable Review Tracker** gives engineering teams two focused dashboards connected to the same backend:

- **Developer Dashboard (`/`):** Developers submit a project title, a valid GitHub repository link, and a short summary. Every new submission starts as **Pending**, and developers can track status updates and reviewer feedback right below the form.
- **Reviewer Dashboard (`/reviewer.html`):** Reviewers see live status counts, filter submissions by status (`All`, `Pending`, `Approved`, `Changes Requested`), approve completed work, or request changes with required feedback.

---

## Problem Statement

In remote teams, project handoffs often get buried in chat messages, emails, and spreadsheets. Links go unchecked, feedback is hard to find, and developers are left wondering whether their work was approved.

This app replaces that messy process with a simple, reliable workflow: every submission is validated on the server, saved permanently in SQLite, and updated immediately when a reviewer makes a decision.

---

## Key Features

- **Simple Deliverable Submission:** Clean form with live character counters, helpful inline error messages, duplicate-click protection, and automatic list refresh.
- **Strict GitHub URL Validation:** Accepts only valid HTTPS `github.com/<owner>/<repo>` links (with optional `.git` or trailing `/`) and blocks invalid hosts, query strings, hashes, custom ports, and malformed links.
- **Fast Reviewer Workflow:** Live summary cards and instant status filter tabs that work without unnecessary page reloads.
- **Actionable Feedback Enforcement:** Approving a project allows optional feedback, while requesting changes requires clear, non-empty written feedback.
- **Persistent SQLite Storage:** Data is saved in `data.sqlite` using parameterized queries so submissions and reviews survive server restarts.
- **Built-In Security:** Uses safe DOM rendering (`textContent`, never `innerHTML`), `rel="noopener noreferrer"` on external links, safe JSON error handling, and hides internal server errors from users.
- **Automated Testing:** Includes 24 automated tests using Node's built-in test runner (`node:test`) and an isolated in-memory SQLite database.
- **Optional Web3 Audit Trail:** When a local Hardhat blockchain is running, approved submissions are hashed with SHA-256 and recorded on-chain, displaying the transaction ID on approved cards. If the blockchain is offline, approvals still work normally.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Backend | Node.js (18+), Express.js |
| Database | SQLite (`better-sqlite3`) |
| Frontend | HTML5, CSS3, Vanilla JavaScript (ES6+), Fetch API |
| Testing | Node.js built-in test runner (`node:test`), `node:assert`, in-memory SQLite |
| Optional Web3 | Solidity (`0.8.24`), Hardhat (local blockchain), Ethers.js v6 |
| Version Control | Git & GitHub |

---

## How It Works (Architecture)

```text
Developer Dashboard (/)         ──┐
                                  ├──▶  Express REST API (server.js + validate.js)
Reviewer Dashboard (/reviewer)  ──┘            │
                                               ├──▶ SQLite Database (db.js → data.sqlite)
                                               └──▶ Optional Hardhat Chain (blockchain.js)
```

### File Breakdown

- `server.js` — Sets up the Express app, serves static pages from `public/`, defines the three REST endpoints, and handles JSON and server errors cleanly.
- `db.js` — Creates and manages the SQLite `submissions` table using safe prepared statements (supports both `data.sqlite` and `:memory:` for tests).
- `validate.js` — Validates project titles, summaries, GitHub URLs, submission IDs, and review decisions on the server.
- `seed.js` — Adds 3 sample submissions (`Approved`, `Changes Requested`, `Pending`) only when the database is empty.
- `blockchain.js` — Hashes approved submissions with SHA-256 and records them on a local Hardhat node, falling back cleanly to `null` if the node is offline.
- `contracts/DeliverableRegistry.sol` — Smart contract with `record(bytes32 hash)` that logs a `DeliverableRecorded` event on-chain.
- `scripts/deploy.js` & `hardhat.config.js` — Compiles and deploys the contract to the local Hardhat network.
- `public/index.html` — Developer Dashboard UI.
- `public/reviewer.html` — Reviewer Dashboard UI.
- `public/common.js` — Shared Fetch API calls, date formatting, client validation, and safe DOM helpers.
- `public/style.css` — Responsive desktop and mobile styling.
- `test/api.test.js` — 24 automated API and Web3 fallback tests.

---

## Project Structure

```text
Deliverable-review-tracker/
├── server.js
├── db.js
├── validate.js
├── seed.js
├── blockchain.js
├── hardhat.config.js
├── package.json
├── .gitignore
├── contracts/
│   └── DeliverableRegistry.sol
├── scripts/
│   └── deploy.js
├── public/
│   ├── index.html
│   ├── reviewer.html
│   ├── style.css
│   └── common.js
├── test/
│   └── api.test.js
├── docs/
│   └── screenshots/
├── README.md
├── TEST_LOG.md
└── PROJECT_AUDIT_REPORT.md
```

---

## Database Schema

Table: `submissions` (stored in `data.sqlite`)

| Column | Type | Purpose |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | Unique ID for each submission |
| `title` | `TEXT NOT NULL` | Project title (3–100 characters) |
| `repo_url` | `TEXT NOT NULL` | Valid HTTPS GitHub repository URL |
| `summary` | `TEXT NOT NULL` | Project summary (10–500 characters) |
| `status` | `TEXT NOT NULL DEFAULT 'Pending'` | Allowed values: `Pending`, `Approved`, `Changes Requested` |
| `feedback` | `TEXT NULL` | Reviewer comments (required for `Changes Requested`, optional for `Approved`) |
| `created_at` | `TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP` | Date and time when submitted (UTC) |
| `reviewed_at` | `TEXT NULL` | Date and time of the latest review (UTC) |
| `tx_hash` | `TEXT NULL` | Optional blockchain transaction ID for approved projects |

---

## REST API Reference

### 1. Create a Submission

- **Request:** `POST /api/submissions`
  ```json
  {
    "title": "AI Research Assistant",
    "repo_url": "https://github.com/user/repository",
    "summary": "An AI-powered assistant that summarizes engineering papers."
  }
  ```
- **Success (`201 Created`):** Returns the saved submission with `status: "Pending"` and `feedback: null`.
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

### 2. List All Submissions

- **Request:** `GET /api/submissions`
- **Success (`200 OK`):** Returns a JSON array of all submissions ordered newest first.

### 3. Review a Submission

- **Request:** `PATCH /api/submissions/:id/review`
  ```json
  {
    "status": "Changes Requested",
    "feedback": "Please add setup instructions and test coverage details to the README."
  }
  ```
- **Success (`200 OK`):** Returns the updated submission with the new `status`, `feedback`, `reviewed_at`, and optional `tx_hash`.
- **Errors:**
  - `400 Bad Request` — Invalid ID, invalid status, or missing feedback for `Changes Requested`.
  - `404 Not Found` — No submission exists with the given ID.

### General Error Responses

- Malformed JSON returns `400 Bad Request` (`{ "error": "Malformed JSON request body." }`).
- Unexpected server errors return `500 Internal Server Error` (`{ "error": "Internal server error." }`) without exposing stack traces.

---

## Getting Started

### Prerequisites

- **Node.js 18+** and **npm**

### Install, Seed, and Run

```bash
npm install
npm run seed
npm start
```

> **Windows PowerShell tip:** If PowerShell blocks `npm`, use `npm.cmd install`, `npm.cmd run seed`, `npm.cmd start`, and `npm.cmd test`.

### Open the App

- **Developer Dashboard:** http://localhost:3000/
- **Reviewer Dashboard:** http://localhost:3000/reviewer.html

### Other Useful Commands

- **Auto-reload during development:** `npm run dev`
- **Add demo data (safe to run multiple times—won't create duplicates):** `npm run seed`
- **Run all 24 automated tests:** `npm test`

---

## How to Test Manually

1. Start the server (`npm start`) and open the **Developer Dashboard** (`http://localhost:3000/`).
2. Submit a new project with a valid GitHub URL and confirm it appears at the top with a **Pending** badge.
3. Try submitting an invalid URL (such as `https://gitlab.com/user/repo`) and confirm the error message appears under the URL field.
4. Open the **Reviewer Dashboard** (`http://localhost:3000/reviewer.html`).
5. On a Pending project, click **Request Changes** with an empty feedback box and confirm the validation error appears.
6. Type reviewer feedback and click **Request Changes**—verify the badge changes to **Changes Requested** immediately and the feedback is displayed.
7. Approve another project and test all four filter tabs (`All`, `Pending`, `Approved`, `Changes Requested`).
8. Stop the server (`Ctrl + C`), run `npm start` again, refresh both dashboards, and verify that all submissions, statuses, and feedback are still saved.

See [TEST_LOG.md](./TEST_LOG.md) for actual recorded test results and [PROJECT_AUDIT_REPORT.md](./PROJECT_AUDIT_REPORT.md) for the complete end-to-end QA audit report.

---

## Optional Web3 Extension (Local Hardhat Blockchain)

When a project is approved, the backend can record a SHA-256 hash of the approved record on a local Ethereum node using Hardhat and Ethers.js, and show the transaction hash (`tx_hash`) on Approved cards.

If the blockchain node is turned off, approvals still work normally and save `tx_hash` as `NULL`.

### Steps to Try It Locally

1. Start the local Hardhat blockchain in **Terminal 1**:
   ```bash
   npm run chain:node
   ```
2. Compile and deploy the contract in **Terminal 2**:
   ```bash
   npm run chain:compile
   npm run chain:deploy
   ```
3. Start the web app:
   ```bash
   npm start
   ```
4. Approve a submission in the **Reviewer Dashboard** (`http://localhost:3000/reviewer.html`) to see the **On-Chain Verification (Tx Hash)** box appear on both dashboards.

---

## Screenshots

### Developer Dashboard (Desktop)
![Developer Dashboard](./docs/screenshots/developer-dashboard.png)

### Reviewer Dashboard (Desktop)
![Reviewer Dashboard](./docs/screenshots/reviewer-dashboard.png)

### Mobile Responsive View
![Mobile Responsive View](./docs/screenshots/mobile-view.png)

### On-Chain Approval Transaction Hash (Web3 Extension)
![On-Chain Approval Verification](./docs/screenshots/web3-onchain-approval.png)
