const ALLOWED_REVIEW_STATUSES = ['Approved', 'Changes Requested'];
const GITHUB_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;

/**
 * Validate whether a string is a strict HTTPS GitHub repository URL:
 * https://github.com/<owner>/<repo>[.git][/]
 *
 * @param {unknown} rawUrl
 * @returns {{ valid: boolean, value?: string, error?: string }}
 */
function validateGitHubRepoUrl(rawUrl) {
  const errorMessage = 'Please provide a valid GitHub repository URL (e.g., https://github.com/owner/repo).';

  if (typeof rawUrl !== 'string') {
    return { valid: false, error: errorMessage };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: errorMessage };
  }

  // Reject bare '?' or '#' suffixes that URL parser treats as empty search/hash,
  // as well as empty-credential '@' tricks or any explicit ':' port specifier (including ':443' or empty ':').
  if (
    trimmed.includes('?') ||
    trimmed.includes('#') ||
    trimmed.includes('\\') ||
    /^https?:\/\/[^/]*@/i.test(trimmed) ||
    /^https?:\/\/[^/]+:/i.test(trimmed)
  ) {
    return { valid: false, error: errorMessage };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: errorMessage };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: errorMessage };
  }

  if (parsed.hostname !== 'github.com') {
    return { valid: false, error: errorMessage };
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return { valid: false, error: errorMessage };
  }

  if (parsed.port !== '') {
    return { valid: false, error: errorMessage };
  }

  if (parsed.search !== '' || parsed.hash !== '') {
    return { valid: false, error: errorMessage };
  }

  // Reject dot-segment path traversal or other URL normalization discrepancies
  const rawPath = trimmed.replace(/^https:\/\/github\.com/i, '');
  if (rawPath !== parsed.pathname) {
    return { valid: false, error: errorMessage };
  }

  // Normalize at most one optional trailing slash; reject double trailing slashes
  let pathname = parsed.pathname;
  if (pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }

  // Pathname must start with '/' and have exactly two non-empty segments: /owner/repo
  if (!pathname.startsWith('/')) {
    return { valid: false, error: errorMessage };
  }

  const segments = pathname.slice(1).split('/');
  if (segments.length !== 2) {
    return { valid: false, error: errorMessage };
  }

  const [owner, rawRepo] = segments;
  if (!owner || !rawRepo) {
    return { valid: false, error: errorMessage };
  }

  const repoName = rawRepo.endsWith('.git') ? rawRepo.slice(0, -4) : rawRepo;
  if (!repoName || owner === '.' || owner === '..' || repoName === '.' || repoName === '..') {
    return { valid: false, error: errorMessage };
  }

  if (!GITHUB_SEGMENT_PATTERN.test(owner) || !GITHUB_SEGMENT_PATTERN.test(repoName)) {
    return { valid: false, error: errorMessage };
  }

  return { valid: true, value: trimmed };
}

/**
 * Validate developer submission payload (POST /api/submissions).
 *
 * @param {unknown} payload
 * @returns {{ valid: boolean, errors?: Record<string, string>, value?: { title: string, repo_url: string, summary: string } }}
 */
function validateSubmission(payload) {
  const data = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const errors = {};

  // Project Title: string, trimmed, 3..100 characters
  let cleanTitle = '';
  if (typeof data.title !== 'string') {
    errors.title = 'Project title must be between 3 and 100 characters.';
  } else {
    cleanTitle = data.title.trim();
    if (cleanTitle.length < 3 || cleanTitle.length > 100) {
      errors.title = 'Project title must be between 3 and 100 characters.';
    }
  }

  // GitHub Repository URL
  const urlResult = validateGitHubRepoUrl(data.repo_url);
  if (!urlResult.valid) {
    errors.repo_url = urlResult.error;
  }

  // Project Summary: string, trimmed, 10..500 characters
  let cleanSummary = '';
  if (typeof data.summary !== 'string') {
    errors.summary = 'Summary must be between 10 and 500 characters.';
  } else {
    cleanSummary = data.summary.trim();
    if (cleanSummary.length < 10 || cleanSummary.length > 500) {
      errors.summary = 'Summary must be between 10 and 500 characters.';
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    value: {
      title: cleanTitle,
      repo_url: urlResult.value,
      summary: cleanSummary,
    },
  };
}

/**
 * Validate reviewer decision payload (PATCH /api/submissions/:id/review).
 *
 * @param {unknown} payload
 * @returns {{ valid: boolean, errors?: Record<string, string>, value?: { status: string, feedback: string | null } }}
 */
function validateReview(payload) {
  const data = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const errors = {};

  const status = typeof data.status === 'string' ? data.status.trim() : '';
  if (!ALLOWED_REVIEW_STATUSES.includes(status)) {
    errors.status = 'Status must be either "Approved" or "Changes Requested".';
  }

  let cleanFeedback = null;
  if (data.feedback !== undefined && data.feedback !== null) {
    if (typeof data.feedback !== 'string') {
      errors.feedback = 'Feedback must be a text string.';
    } else {
      const trimmed = data.feedback.trim();
      cleanFeedback = trimmed.length > 0 ? trimmed : null;
    }
  }

  if (status === 'Changes Requested' && !errors.feedback && !cleanFeedback) {
    errors.feedback = 'Feedback is required when requesting changes.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    value: {
      status,
      feedback: cleanFeedback,
    },
  };
}

/**
 * Validate a route parameter submission ID (positive integer).
 *
 * @param {unknown} rawId
 * @returns {{ valid: boolean, value?: number, error?: string }}
 */
function validateSubmissionId(rawId) {
  if (typeof rawId !== 'string' || !/^[1-9]\d*$/.test(rawId)) {
    return { valid: false, error: 'Submission ID must be a positive integer.' };
  }

  const numericId = Number(rawId);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) {
    return { valid: false, error: 'Submission ID must be a positive integer.' };
  }

  return { valid: true, value: numericId };
}

module.exports = {
  ALLOWED_REVIEW_STATUSES,
  validateGitHubRepoUrl,
  validateSubmission,
  validateReview,
  validateSubmissionId,
};
