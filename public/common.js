(function () {
  'use strict';

  const GITHUB_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;

  /**
   * Create a DOM element safely using textContent (never raw HTML interpolation).
   */
  function createEl(tag, options = {}) {
    const el = document.createElement(tag);
    if (options.className) el.className = options.className;
    if (options.text !== undefined && options.text !== null) {
      el.textContent = String(options.text);
    }
    if (options.attrs) {
      for (const [key, value] of Object.entries(options.attrs)) {
        if (value !== undefined && value !== null) {
          el.setAttribute(key, String(value));
        }
      }
    }
    return el;
  }

  /**
   * Client-side mirror of the server's strict GitHub HTTPS URL check.
   * Used both for instant form feedback and defense-in-depth before rendering links.
   */
  function isValidGitHubRepoUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return false;
    const trimmed = rawUrl.trim();
    if (!trimmed) return false;

    if (
      trimmed.includes('?') ||
      trimmed.includes('#') ||
      trimmed.includes('\\') ||
      /^https?:\/\/[^/]*@/i.test(trimmed) ||
      /^https?:\/\/[^/]+:/i.test(trimmed)
    ) {
      return false;
    }

    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return false;
    }

    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 'github.com' ||
      parsed.username !== '' ||
      parsed.password !== '' ||
      parsed.port !== '' ||
      parsed.search !== '' ||
      parsed.hash !== ''
    ) {
      return false;
    }

    const rawPath = trimmed.replace(/^https:\/\/github\.com/i, '');
    if (rawPath !== parsed.pathname) {
      return false;
    }

    let pathname = parsed.pathname;
    if (pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }

    const segments = pathname.slice(1).split('/');
    if (segments.length !== 2 || !segments[0] || !segments[1]) {
      return false;
    }

    const [owner, rawRepo] = segments;
    const repo = rawRepo.endsWith('.git') ? rawRepo.slice(0, -4) : rawRepo;
    if (!repo || owner === '.' || owner === '..' || repo === '.' || repo === '..') {
      return false;
    }

    return GITHUB_SEGMENT_PATTERN.test(owner) && GITHUB_SEGMENT_PATTERN.test(repo);
  }

  /**
   * Client-side submission validation for responsive UX.
   * Server-side validation remains authoritative.
   */
  function validateSubmissionForm({ title, repo_url, summary }) {
    const errors = {};
    const cleanTitle = (title || '').trim();
    const cleanSummary = (summary || '').trim();

    if (cleanTitle.length < 3 || cleanTitle.length > 100) {
      errors.title = 'Project title must be between 3 and 100 characters.';
    }

    if (!isValidGitHubRepoUrl(repo_url)) {
      errors.repo_url =
        'Please provide a valid GitHub repository URL (e.g., https://github.com/owner/repo).';
    }

    if (cleanSummary.length < 10 || cleanSummary.length > 500) {
      errors.summary = 'Summary must be between 10 and 500 characters.';
    }

    return {
      valid: Object.keys(errors).length === 0,
      errors,
    };
  }

  /**
   * Format SQLite UTC timestamp ("YYYY-MM-DD HH:MM:SS") into a readable local date/time.
   */
  function formatTimestamp(rawTimestamp) {
    if (!rawTimestamp) return '';
    const normalized = rawTimestamp.includes('T')
      ? rawTimestamp
      : rawTimestamp.replace(' ', 'T') + 'Z';
    const date = new Date(normalized);
    if (Number.isNaN(date.getTime())) {
      return rawTimestamp;
    }
    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  /**
   * Build a styled status badge element using safe textContent.
   */
  function createStatusBadge(status) {
    let variant = 'status-pending';
    if (status === 'Approved') {
      variant = 'status-approved';
    } else if (status === 'Changes Requested') {
      variant = 'status-changes';
    }
    return createEl('span', {
      className: `status-badge ${variant}`,
      text: status,
    });
  }

  /**
   * Build a safe external GitHub repository link with rel="noopener noreferrer".
   * Falls back to plain text if the URL ever fails the strict HTTPS GitHub check.
   */
  function createRepoLink(repoUrl) {
    if (!isValidGitHubRepoUrl(repoUrl)) {
      return createEl('span', {
        className: 'repo-link',
        text: repoUrl || 'Invalid URL',
      });
    }

    const link = createEl('a', {
      className: 'repo-link',
      text: repoUrl,
      attrs: {
        href: repoUrl,
        target: '_blank',
        rel: 'noopener noreferrer',
      },
    });

    return link;
  }

  /**
   * Build a read-only reviewer feedback box for a submission card.
   */
  function createFeedbackBox(submission) {
    const box = createEl('div', { className: 'feedback-box' });
    if (submission.status === 'Approved') {
      box.classList.add('status-approved-box');
    } else if (submission.status === 'Changes Requested') {
      box.classList.add('status-changes-box');
    }

    box.appendChild(
      createEl('p', {
        className: 'feedback-label',
        text: 'Reviewer Feedback',
      })
    );
    box.appendChild(
      createEl('p', {
        className: 'feedback-text',
        text: submission.feedback,
      })
    );

    return box;
  }

  /**
   * Build a read-only on-chain transaction hash box for Approved cards.
   */
  function createTxHashBox(txHash) {
    const box = createEl('div', { className: 'tx-hash-box' });
    box.appendChild(
      createEl('span', {
        className: 'tx-hash-label',
        text: 'On-Chain Verification (Tx Hash)',
      })
    );
    box.appendChild(
      createEl('code', {
        className: 'tx-hash-value',
        text: txHash,
      })
    );
    return box;
  }

  /**
   * Helper to parse JSON safely even if an error response is non-JSON.
   */
  async function parseJsonSafe(response) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  async function fetchSubmissions() {
    const response = await fetch('/api/submissions', {
      headers: { Accept: 'application/json' },
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
      throw new Error((data && data.error) || 'Failed to load submissions.');
    }
    return Array.isArray(data) ? data : [];
  }

  async function createSubmission(payload) {
    const response = await fetch('/api/submissions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(response);
    return { ok: response.ok, status: response.status, data };
  }

  async function reviewSubmission(id, payload) {
    const response = await fetch(`/api/submissions/${encodeURIComponent(id)}/review`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(response);
    return { ok: response.ok, status: response.status, data };
  }

  window.TrackerCommon = {
    createEl,
    isValidGitHubRepoUrl,
    validateSubmissionForm,
    formatTimestamp,
    createStatusBadge,
    createRepoLink,
    createFeedbackBox,
    createTxHashBox,
    fetchSubmissions,
    createSubmission,
    reviewSubmission,
  };
})();
