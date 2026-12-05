const { describe, test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createDatabase } = require('../db');
const { createApp } = require('../server');
const { seedDatabase } = require('../seed');
const { hashApprovedSubmission, createBlockchainRecorder } = require('../blockchain');

async function startTestServer(options = { blockchain: null }) {
  const db = createDatabase(':memory:');
  const app = createApp(db, options);
  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }

  return { db, baseUrl, close };
}

async function requestJson(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  const body = await response.json();
  return { status: response.status, body };
}

const VALID_PAYLOAD = {
  title: 'AI Research Assistant',
  repo_url: 'https://github.com/octocat/ai-research-assistant',
  summary: 'An AI-powered research paper assistant built for remote engineering teams.',
};

describe('Deliverable Review Tracker REST API', () => {
  let ctx;

  beforeEach(async () => {
    ctx = await startTestServer();
  });

  afterEach(async () => {
    if (ctx) {
      await ctx.close();
    }
  });

  describe('POST /api/submissions — Create Submission', () => {
    test('1. accepts a valid GitHub repository URL and returns HTTP 201', async () => {
      const res = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify(VALID_PAYLOAD),
      });

      assert.equal(res.status, 201);
      assert.equal(typeof res.body.id, 'number');
      assert.equal(res.body.title, VALID_PAYLOAD.title);
      assert.equal(res.body.repo_url, VALID_PAYLOAD.repo_url);
      assert.equal(res.body.summary, VALID_PAYLOAD.summary);
      assert.equal(res.body.status, 'Pending');
      assert.equal(res.body.feedback, null);
      assert.ok(res.body.created_at);
      assert.equal(res.body.reviewed_at, null);
    });

    test('2. accepts a valid GitHub URL ending with .git', async () => {
      const res = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          ...VALID_PAYLOAD,
          repo_url: 'https://github.com/octocat/hello-world.git',
        }),
      });

      assert.equal(res.status, 201);
      assert.equal(res.body.repo_url, 'https://github.com/octocat/hello-world.git');
    });

    test('3. accepts a valid GitHub URL ending with a trailing slash', async () => {
      const res = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          ...VALID_PAYLOAD,
          repo_url: 'https://github.com/octocat/hello-world/',
        }),
      });

      assert.equal(res.status, 201);
      assert.equal(res.body.repo_url, 'https://github.com/octocat/hello-world/');
    });

    test('4. rejects an invalid GitLab URL', async () => {
      const res = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          ...VALID_PAYLOAD,
          repo_url: 'https://gitlab.com/octocat/hello-world',
        }),
      });

      assert.equal(res.status, 400);
      assert.ok(res.body.errors.repo_url);
    });

    test('5. rejects GitHub root URL and user-only URL without repository', async () => {
      const invalidUrls = [
        'https://github.com/',
        'https://github.com/octocat',
        'https://github.com/octocat/',
      ];

      for (const repo_url of invalidUrls) {
        const res = await requestJson(ctx.baseUrl, '/api/submissions', {
          method: 'POST',
          body: JSON.stringify({ ...VALID_PAYLOAD, repo_url }),
        });

        assert.equal(res.status, 400, `Expected 400 for ${repo_url}`);
        assert.ok(res.body.errors.repo_url, `Expected repo_url error for ${repo_url}`);
      }
    });

    test('6. rejects malformed URLs, spoofed domains, extra paths, queries, hashes, ports, and credentials', async () => {
      const invalidUrls = [
        'not-a-url',
        'http://github.com/octocat/hello-world',
        'https://github.com.evil.com/octocat/hello-world',
        'https://github.com/octocat/hello-world/extra',
        'https://github.com/octocat/hello-world?tab=readme',
        'https://github.com/octocat/hello-world#readme',
        'https://user:pass@github.com/octocat/hello-world',
        'https://user@github.com/octocat/hello-world',
        'https://github.com:8080/octocat/hello-world',
        'https://github.com:/octocat/hello-world',
        'https://github.com/octocat/hello-world/../other',
        'https://github.com/octocat/.git',
      ];

      for (const repo_url of invalidUrls) {
        const res = await requestJson(ctx.baseUrl, '/api/submissions', {
          method: 'POST',
          body: JSON.stringify({ ...VALID_PAYLOAD, repo_url }),
        });

        assert.equal(res.status, 400, `Expected 400 for ${repo_url}`);
        assert.ok(res.body.errors.repo_url, `Expected repo_url error for ${repo_url}`);
      }
    });

    test('7. rejects missing project title', async () => {
      const res = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          repo_url: VALID_PAYLOAD.repo_url,
          summary: VALID_PAYLOAD.summary,
        }),
      });

      assert.equal(res.status, 400);
      assert.ok(res.body.errors.title);
    });

    test('8. rejects project title shorter than 3 characters (after trimming)', async () => {
      const res = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          ...VALID_PAYLOAD,
          title: '  AI  ',
        }),
      });

      assert.equal(res.status, 400);
      assert.ok(res.body.errors.title);
    });

    test('9. rejects summary shorter than 10 characters (after trimming)', async () => {
      const res = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          ...VALID_PAYLOAD,
          summary: '  Too short ',
        }),
      });

      assert.equal(res.status, 400);
      assert.ok(res.body.errors.summary);
    });

    test('10. always assigns Pending status and NULL feedback on creation even if client sends status', async () => {
      const res = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          ...VALID_PAYLOAD,
          status: 'Approved',
          feedback: 'Trying to self-approve',
        }),
      });

      assert.equal(res.status, 201);
      assert.equal(res.body.status, 'Pending');
      assert.equal(res.body.feedback, null);
    });
  });

  describe('PATCH /api/submissions/:id/review — Review Submission', () => {
    test('11. approves a valid submission with or without feedback', async () => {
      const created = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify(VALID_PAYLOAD),
      });

      const approvedNoFeedback = await requestJson(
        ctx.baseUrl,
        `/api/submissions/${created.body.id}/review`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Approved' }),
        }
      );

      assert.equal(approvedNoFeedback.status, 200);
      assert.equal(approvedNoFeedback.body.status, 'Approved');
      assert.equal(approvedNoFeedback.body.feedback, null);
      assert.ok(approvedNoFeedback.body.reviewed_at);

      const approvedWithFeedback = await requestJson(
        ctx.baseUrl,
        `/api/submissions/${created.body.id}/review`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Approved',
            feedback: '  Clean code and solid tests.  ',
          }),
        }
      );

      assert.equal(approvedWithFeedback.status, 200);
      assert.equal(approvedWithFeedback.body.status, 'Approved');
      assert.equal(approvedWithFeedback.body.feedback, 'Clean code and solid tests.');
    });

    test('12. requests changes with valid trimmed feedback', async () => {
      const created = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify(VALID_PAYLOAD),
      });

      const reviewed = await requestJson(
        ctx.baseUrl,
        `/api/submissions/${created.body.id}/review`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Changes Requested',
            feedback: '  Please improve the project documentation.  ',
          }),
        }
      );

      assert.equal(reviewed.status, 200);
      assert.equal(reviewed.body.status, 'Changes Requested');
      assert.equal(reviewed.body.feedback, 'Please improve the project documentation.');
      assert.ok(reviewed.body.reviewed_at);
    });

    test('13. rejects Changes Requested with empty feedback', async () => {
      const created = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify(VALID_PAYLOAD),
      });

      const res = await requestJson(
        ctx.baseUrl,
        `/api/submissions/${created.body.id}/review`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Changes Requested',
            feedback: '',
          }),
        }
      );

      assert.equal(res.status, 400);
      assert.ok(res.body.errors.feedback);
    });

    test('14. rejects Changes Requested with whitespace-only feedback', async () => {
      const created = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify(VALID_PAYLOAD),
      });

      const res = await requestJson(
        ctx.baseUrl,
        `/api/submissions/${created.body.id}/review`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Changes Requested',
            feedback: '   \t \n  ',
          }),
        }
      );

      assert.equal(res.status, 400);
      assert.ok(res.body.errors.feedback);
    });

    test('15. rejects invalid review status', async () => {
      const created = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify(VALID_PAYLOAD),
      });

      const res = await requestJson(
        ctx.baseUrl,
        `/api/submissions/${created.body.id}/review`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Pending',
            feedback: 'Trying invalid review status',
          }),
        }
      );

      assert.equal(res.status, 400);
      assert.ok(res.body.errors.status);
    });

    test('16. returns HTTP 404 when reviewing an unknown submission ID and HTTP 400 for non-integer ID', async () => {
      const notFound = await requestJson(ctx.baseUrl, '/api/submissions/99999/review', {
        method: 'PATCH',
        body: JSON.stringify({ status: 'Approved' }),
      });

      assert.equal(notFound.status, 404);
      assert.ok(notFound.body.error);

      const badId = await requestJson(ctx.baseUrl, '/api/submissions/not-a-number/review', {
        method: 'PATCH',
        body: JSON.stringify({ status: 'Approved' }),
      });

      assert.equal(badId.status, 400);
      assert.ok(badId.body.error);
    });
  });

  describe('GET /api/submissions & General API Behavior', () => {
    test('17. lists all submissions sorted newest first with status and feedback', async () => {
      const first = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          title: 'First Deliverable',
          repo_url: 'https://github.com/octocat/first-repo',
          summary: 'First submitted project deliverable for testing order.',
        }),
      });

      const second = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Second Deliverable',
          repo_url: 'https://github.com/octocat/second-repo',
          summary: 'Second submitted project deliverable that should appear first.',
        }),
      });

      const listRes = await requestJson(ctx.baseUrl, '/api/submissions');
      assert.equal(listRes.status, 200);
      assert.ok(Array.isArray(listRes.body));
      assert.equal(listRes.body.length, 2);
      assert.equal(listRes.body[0].id, second.body.id);
      assert.equal(listRes.body[1].id, first.body.id);
      assert.equal(listRes.body[0].status, 'Pending');
      assert.equal(listRes.body[0].feedback, null);
    });

    test('18. returns HTTP 400 on malformed JSON without exposing stack traces', async () => {
      const response = await fetch(`${ctx.baseUrl}/api/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"title": "Broken JSON",',
      });

      assert.equal(response.status, 400);
      const body = await response.json();
      assert.ok(body.error);
      assert.equal(body.stack, undefined);
    });

    test('19. preserves submitted and reviewed data across subsequent API queries and seed avoids duplicates', async () => {
      const firstSeed = seedDatabase(ctx.db);
      assert.equal(firstSeed.seeded, true);
      assert.equal(firstSeed.count, 3);

      const secondSeed = seedDatabase(ctx.db);
      assert.equal(secondSeed.seeded, false);
      assert.equal(secondSeed.count, 3);

      const created = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify(VALID_PAYLOAD),
      });
      assert.equal(created.status, 201);

      const reviewed = await requestJson(
        ctx.baseUrl,
        `/api/submissions/${created.body.id}/review`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Changes Requested',
            feedback: 'Add architecture diagram to README.',
          }),
        }
      );
      assert.equal(reviewed.status, 200);

      const listRes = await requestJson(ctx.baseUrl, '/api/submissions');
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.length, 4);

      const saved = listRes.body.find((item) => item.id === created.body.id);
      assert.ok(saved);
      assert.equal(saved.status, 'Changes Requested');
      assert.equal(saved.feedback, 'Add architecture diagram to README.');
      assert.ok(saved.reviewed_at);
    });

    test('20. rejects project title longer than 100 chars and summary longer than 500 chars', async () => {
      const res = await requestJson(ctx.baseUrl, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          title: 'A'.repeat(101),
          repo_url: VALID_PAYLOAD.repo_url,
          summary: 'B'.repeat(501),
        }),
      });

      assert.equal(res.status, 400);
      assert.ok(res.body.errors.title);
      assert.ok(res.body.errors.summary);
    });

    test('21. returns sanitized HTTP 500 on unexpected server errors without leaking stack traces', async () => {
      const failingDb = {
        getAllSubmissions() {
          throw new Error('SECRET_INTERNAL_SQLITE_DIAGNOSTIC');
        },
      };
      const errorApp = createApp(failingDb);
      const errorServer = errorApp.listen(0, '127.0.0.1');
      await new Promise((resolve, reject) => {
        errorServer.once('listening', resolve);
        errorServer.once('error', reject);
      });

      const { port } = errorServer.address();
      try {
        const res = await requestJson(`http://127.0.0.1:${port}`, '/api/submissions');
        assert.equal(res.status, 500);
        assert.equal(res.body.error, 'Internal server error.');
        assert.equal(JSON.stringify(res.body).includes('SECRET_INTERNAL_SQLITE_DIAGNOSTIC'), false);
        assert.equal(res.body.stack, undefined);
      } finally {
        await new Promise((resolve) => errorServer.close(resolve));
      }
    });
  });

  describe('Optional Web3 Extension — On-Chain Approval Recording', () => {
    test('22. generates a deterministic bytes32 SHA-256 hash for an approved submission', () => {
      const sample = {
        id: 1,
        title: 'AI Research Assistant',
        repo_url: 'https://github.com/octocat/ai-research-assistant',
        summary: 'An AI-powered research paper assistant built for remote engineering teams.',
        status: 'Approved',
        feedback: 'Great work.',
        reviewed_at: '2026-12-05 12:00:00',
      };

      const hashA = hashApprovedSubmission(sample);
      const hashB = hashApprovedSubmission({ ...sample });
      const hashChanged = hashApprovedSubmission({ ...sample, title: 'Different Title' });

      assert.match(hashA, /^0x[0-9a-f]{64}$/);
      assert.equal(hashA, hashB);
      assert.notEqual(hashA, hashChanged);
    });

    test('23. stores tx_hash on Approved submissions and clears tx_hash on Changes Requested', async () => {
      const fakeTxHash = '0x' + 'ab'.repeat(32);
      const recordedSubmissions = [];
      const web3Ctx = await startTestServer({
        blockchain: {
          async recordApproval(submission) {
            recordedSubmissions.push(submission);
            return fakeTxHash;
          },
        },
      });

      try {
        const created = await requestJson(web3Ctx.baseUrl, '/api/submissions', {
          method: 'POST',
          body: JSON.stringify(VALID_PAYLOAD),
        });
        assert.equal(created.status, 201);
        assert.equal(created.body.tx_hash, null);

        const approved = await requestJson(
          web3Ctx.baseUrl,
          `/api/submissions/${created.body.id}/review`,
          {
            method: 'PATCH',
            body: JSON.stringify({ status: 'Approved', feedback: 'Ready for release.' }),
          }
        );
        assert.equal(approved.status, 200);
        assert.equal(approved.body.status, 'Approved');
        assert.equal(approved.body.tx_hash, fakeTxHash);
        assert.equal(recordedSubmissions.length, 1);

        const listRes = await requestJson(web3Ctx.baseUrl, '/api/submissions');
        assert.equal(listRes.body[0].tx_hash, fakeTxHash);

        // Requesting changes should NOT call blockchain recorder and should clear tx_hash to null
        const changes = await requestJson(
          web3Ctx.baseUrl,
          `/api/submissions/${created.body.id}/review`,
          {
            method: 'PATCH',
            body: JSON.stringify({ status: 'Changes Requested', feedback: 'Needs minor polish.' }),
          }
        );
        assert.equal(changes.status, 200);
        assert.equal(changes.body.tx_hash, null);
        assert.equal(recordedSubmissions.length, 1);
      } finally {
        await web3Ctx.close();
      }
    });

    test('24. succeeds with tx_hash = NULL when blockchain recording fails or node is unavailable', async () => {
      const offlineRecorder = createBlockchainRecorder({
        rpcUrl: 'http://127.0.0.1:1',
        contractAddress: '0x0000000000000000000000000000000000000001',
        timeoutMs: 500,
      });

      const web3Ctx = await startTestServer({ blockchain: offlineRecorder });
      try {
        const created = await requestJson(web3Ctx.baseUrl, '/api/submissions', {
          method: 'POST',
          body: JSON.stringify(VALID_PAYLOAD),
        });

        const approved = await requestJson(
          web3Ctx.baseUrl,
          `/api/submissions/${created.body.id}/review`,
          {
            method: 'PATCH',
            body: JSON.stringify({ status: 'Approved', feedback: 'Approved while chain offline.' }),
          }
        );

        assert.equal(approved.status, 200);
        assert.equal(approved.body.status, 'Approved');
        assert.equal(approved.body.feedback, 'Approved while chain offline.');
        assert.equal(approved.body.tx_hash, null);
      } finally {
        await web3Ctx.close();
      }
    });
  });
});
