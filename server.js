const path = require('path');
const express = require('express');
const { createDatabase } = require('./db');
const { createBlockchainRecorder } = require('./blockchain');
const {
  validateSubmission,
  validateReview,
  validateSubmissionId,
} = require('./validate');

/**
 * Create a configured Express application bound to the provided database instance.
 * Accepting `database` and optional `blockchain` recorder keeps automated tests
 * completely isolated from data.sqlite and any external RPC node.
 *
 * @param {ReturnType<typeof createDatabase>} database
 * @param {{ blockchain?: { recordApproval: (submission: object) => Promise<string | null> } | null }} [options]
 */
function createApp(database, options = {}) {
  const app = express();
  const blockchain =
    options.blockchain !== undefined ? options.blockchain : createBlockchainRecorder();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  /**
   * POST /api/submissions
   * Create a new deliverable submission with initial status "Pending".
   */
  app.post('/api/submissions', (req, res, next) => {
    try {
      const validation = validateSubmission(req.body);
      if (!validation.valid) {
        return res.status(400).json({ errors: validation.errors });
      }

      const created = database.createSubmission(validation.value);
      return res.status(201).json(created);
    } catch (err) {
      return next(err);
    }
  });

  /**
   * GET /api/submissions
   * List all deliverable submissions sorted newest first.
   */
  app.get('/api/submissions', (_req, res, next) => {
    try {
      const submissions = database.getAllSubmissions();
      return res.status(200).json(submissions);
    } catch (err) {
      return next(err);
    }
  });

  /**
   * PATCH /api/submissions/:id/review
   * Record a reviewer decision (Approved or Changes Requested) and feedback.
   * For Approved submissions, optionally record a SHA-256 hash on the local blockchain.
   * If the blockchain is unavailable, approval still succeeds with tx_hash = NULL.
   */
  app.patch('/api/submissions/:id/review', async (req, res, next) => {
    try {
      const idResult = validateSubmissionId(req.params.id);
      if (!idResult.valid) {
        return res.status(400).json({ error: idResult.error });
      }

      const reviewResult = validateReview(req.body);
      if (!reviewResult.valid) {
        return res.status(400).json({ errors: reviewResult.errors });
      }

      const existing = database.getSubmissionById(idResult.value);
      if (!existing) {
        return res.status(404).json({ error: 'Submission not found.' });
      }

      let updated = database.reviewSubmission(idResult.value, {
        ...reviewResult.value,
        tx_hash: null,
      });

      if (updated.status === 'Approved' && blockchain && typeof blockchain.recordApproval === 'function') {
        let txHash = null;
        try {
          txHash = await blockchain.recordApproval(updated);
        } catch (chainErr) {
          console.warn(
            '[Web3] Unexpected recorder error; continuing with tx_hash = NULL:',
            chainErr && chainErr.message ? chainErr.message : chainErr
          );
          txHash = null;
        }

        if (typeof txHash === 'string' && txHash.trim().length > 0) {
          updated = database.setSubmissionTxHash(updated.id, txHash.trim());
        }
      }

      return res.status(200).json(updated);
    } catch (err) {
      return next(err);
    }
  });

  /**
   * Return consistent JSON 404 for unknown API paths.
   */
  app.use('/api', (_req, res) => {
    return res.status(404).json({ error: 'API endpoint not found.' });
  });

  /**
   * Centralized JSON error handler:
   * - Returns HTTP 400 for malformed JSON payloads.
   * - Returns HTTP 500 for unexpected server errors without leaking stack traces.
   */
  app.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'Malformed JSON request body.' });
    }

    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request payload is too large.' });
    }

    // Log server-side only; never expose internal details to clients
    console.error('[Server Error]', err && err.message ? err.message : err);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const database = createDatabase();
  const app = createApp(database);

  const server = app.listen(PORT, () => {
    console.log(`Deliverable Review Tracker listening at http://localhost:${PORT}`);
    console.log(`Developer Dashboard: http://localhost:${PORT}/`);
    console.log(`Reviewer Dashboard:  http://localhost:${PORT}/reviewer.html`);
  });

  const shutdown = () => {
    server.close(() => {
      database.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createApp };
