const path = require('path');
const Database = require('better-sqlite3');

const DEFAULT_DB_PATH = path.join(__dirname, 'data.sqlite');

/**
 * Initialize a SQLite database connection and prepare all application queries.
 * Pass ':memory:' for isolated automated tests or omit to use data.sqlite.
 *
 * @param {string} [dbPath=DEFAULT_DB_PATH]
 */
function createDatabase(dbPath = DEFAULT_DB_PATH) {
  const db = new Database(dbPath);

  if (dbPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      repo_url TEXT NOT NULL,
      summary TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending'
        CHECK (status IN ('Pending', 'Approved', 'Changes Requested')),
      feedback TEXT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      reviewed_at TEXT NULL,
      tx_hash TEXT NULL
    );
  `);

  // Non-destructive migration for existing data.sqlite files created before Web3 extension
  const columns = db.prepare('PRAGMA table_info(submissions)').all();
  if (!columns.some((col) => col.name === 'tx_hash')) {
    db.exec('ALTER TABLE submissions ADD COLUMN tx_hash TEXT NULL');
  }

  const insertSubmissionStmt = db.prepare(`
    INSERT INTO submissions (title, repo_url, summary, status, feedback)
    VALUES (@title, @repo_url, @summary, 'Pending', NULL)
  `);

  const insertSeedSubmissionStmt = db.prepare(`
    INSERT INTO submissions (title, repo_url, summary, status, feedback, reviewed_at)
    VALUES (@title, @repo_url, @summary, @status, @feedback, @reviewed_at)
  `);

  const selectAllSubmissionsStmt = db.prepare(`
    SELECT id, title, repo_url, summary, status, feedback, created_at, reviewed_at, tx_hash
    FROM submissions
    ORDER BY created_at DESC, id DESC
  `);

  const selectSubmissionByIdStmt = db.prepare(`
    SELECT id, title, repo_url, summary, status, feedback, created_at, reviewed_at, tx_hash
    FROM submissions
    WHERE id = ?
  `);

  const updateSubmissionReviewStmt = db.prepare(`
    UPDATE submissions
    SET status = @status,
        feedback = @feedback,
        reviewed_at = CURRENT_TIMESTAMP,
        tx_hash = @tx_hash
    WHERE id = @id
  `);

  const updateSubmissionTxHashStmt = db.prepare(`
    UPDATE submissions
    SET tx_hash = @tx_hash
    WHERE id = @id
  `);

  const countSubmissionsStmt = db.prepare(`
    SELECT COUNT(*) AS count
    FROM submissions
  `);

  return {
    /**
     * Create a new developer submission. Status is always 'Pending' and feedback is NULL.
     */
    createSubmission({ title, repo_url, summary }) {
      const result = insertSubmissionStmt.run({ title, repo_url, summary });
      return selectSubmissionByIdStmt.get(result.lastInsertRowid);
    },

    /**
     * Insert a pre-populated record (used only by seed.js).
     */
    insertSeedSubmission({ title, repo_url, summary, status, feedback = null, reviewed_at = null }) {
      const result = insertSeedSubmissionStmt.run({
        title,
        repo_url,
        summary,
        status,
        feedback,
        reviewed_at,
      });
      return selectSubmissionByIdStmt.get(result.lastInsertRowid);
    },

    /**
     * Retrieve all submissions ordered newest first.
     */
    getAllSubmissions() {
      return selectAllSubmissionsStmt.all();
    },

    /**
     * Retrieve a single submission by numeric ID, or undefined if not found.
     */
    getSubmissionById(id) {
      return selectSubmissionByIdStmt.get(id);
    },

    /**
     * Update review status, feedback, reviewed_at, and optional tx_hash for an existing submission.
     * Returns the updated record, or null if no record matched the ID.
     */
    reviewSubmission(id, { status, feedback, tx_hash = null }) {
      const result = updateSubmissionReviewStmt.run({
        id,
        status,
        feedback,
        tx_hash,
      });

      if (result.changes === 0) {
        return null;
      }

      return selectSubmissionByIdStmt.get(id);
    },

    /**
     * Store or clear the blockchain transaction hash for a reviewed submission.
     */
    setSubmissionTxHash(id, txHash) {
      const result = updateSubmissionTxHashStmt.run({
        id,
        tx_hash: txHash ?? null,
      });

      if (result.changes === 0) {
        return null;
      }

      return selectSubmissionByIdStmt.get(id);
    },

    /**
     * Return total number of submission rows.
     */
    countSubmissions() {
      const row = countSubmissionsStmt.get();
      return row.count;
    },

    /**
     * Close the underlying SQLite connection cleanly.
     */
    close() {
      db.close();
    },
  };
}

module.exports = {
  createDatabase,
  DEFAULT_DB_PATH,
};
