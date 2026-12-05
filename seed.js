const { createDatabase } = require('./db');

const DEMO_SUBMISSIONS = [
  {
    title: 'Cloud Cost Analytics Service',
    repo_url: 'https://github.com/acme-engineering/cloud-cost-analytics',
    summary:
      'Automated daily cloud spend ingestion pipeline with per-service budget alerts and CSV export endpoints.',
    status: 'Approved',
    feedback:
      'Clean architecture, thorough edge-case validation, and clear setup instructions. Ready for release.',
    reviewed_at: '2026-12-01 10:30:00',
  },
  {
    title: 'Real-Time Webhook Dispatcher',
    repo_url: 'https://github.com/acme-engineering/webhook-dispatcher',
    summary:
      'Reliable outbound webhook delivery worker supporting exponential backoff retries, HMAC signing, and dead-letter logging.',
    status: 'Changes Requested',
    feedback:
      'Please add retry timeout configuration to the README and include unit tests for invalid HMAC signature verification.',
    reviewed_at: '2026-12-03 14:15:00',
  },
  {
    title: 'Customer Onboarding Portal API',
    repo_url: 'https://github.com/acme-engineering/onboarding-portal-api',
    summary:
      'REST API service managing workspace provisioning, role-based invite links, and step-by-step onboarding checklist progress.',
    status: 'Pending',
    feedback: null,
    reviewed_at: null,
  },
];

/**
 * Populate the submissions table with three realistic sample records
 * only when the table is currently empty.
 *
 * @param {ReturnType<typeof createDatabase>} database
 * @returns {{ seeded: boolean, count: number }}
 */
function seedDatabase(database) {
  const existingCount = database.countSubmissions();
  if (existingCount > 0) {
    return { seeded: false, count: existingCount };
  }

  for (const item of DEMO_SUBMISSIONS) {
    database.insertSeedSubmission(item);
  }

  return { seeded: true, count: database.countSubmissions() };
}

if (require.main === module) {
  const database = createDatabase();
  try {
    const result = seedDatabase(database);
    if (result.seeded) {
      console.log(`Seeded ${result.count} demo submissions into data.sqlite.`);
    } else {
      console.log(
        `Database already contains ${result.count} submission(s). Skipping seed to prevent duplicates.`
      );
    }
  } finally {
    database.close();
  }
}

module.exports = {
  DEMO_SUBMISSIONS,
  seedDatabase,
};
