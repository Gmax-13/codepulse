import { Octokit } from '@octokit/rest';
import { throttling } from '@octokit/plugin-throttling';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/*
 * The only module that talks to GitHub. It returns plain, normalized objects
 * so the sync and analytics layers never depend on GitHub's response shapes.
 */

const ThrottledOctokit = Octokit.plugin(throttling);
const MAX_RETRY_WAIT_SECONDS = 60;

export function createClient(token) {
  return new ThrottledOctokit({
    auth: token,
    userAgent: 'CodePulse',
    throttle: {
      // Primary rate limit: retry twice if the reset is close; otherwise fail with a clear error.
      onRateLimit: (retryAfter, options, octokit, retryCount) => {
        octokit.log.warn(`Rate limit hit for ${options.method} ${options.url}`);
        return retryCount < 2 && retryAfter <= MAX_RETRY_WAIT_SECONDS;
      },
      // Secondary (abuse) rate limit: back off and retry twice.
      onSecondaryRateLimit: (retryAfter, options, octokit, retryCount) => {
        octokit.log.warn(`Secondary rate limit hit for ${options.method} ${options.url}`);
        return retryCount < 2 && retryAfter <= MAX_RETRY_WAIT_SECONDS;
      },
    },
  });
}

const toDate = (value) => (value ? new Date(value) : null);

// ---------- OAuth ----------

export function buildAuthorizeUrl(state) {
  const params = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: env.GITHUB_CALLBACK_URL,
    scope: 'repo read:user',
    state,
    allow_signup: 'false',
  });
  return `https://github.com/login/oauth/authorize?${params}`;
}

export async function exchangeCodeForToken(code) {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: env.GITHUB_CALLBACK_URL,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || !data.access_token) {
    throw new AppError(401, 'GitHub sign-in failed. Please try again.', 'OAUTH_EXCHANGE_FAILED');
  }
  return data.access_token;
}

export async function getAuthenticatedUser(token) {
  const { data } = await createClient(token).rest.users.getAuthenticated();
  return { githubId: data.id, username: data.login, name: data.name ?? null, avatar: data.avatar_url ?? null };
}

// ---------- Repositories ----------

const mapRepo = (r) => ({
  githubRepoId: r.id,
  fullName: r.full_name,
  owner: r.owner.login,
  name: r.name,
  description: r.description ?? null,
  language: r.language ?? null,
  stars: r.stargazers_count ?? 0,
  isPrivate: Boolean(r.private),
  pushedAt: toDate(r.pushed_at),
  defaultBranch: r.default_branch ?? null,
});

export async function listUserRepos(token) {
  const client = createClient(token);
  const repos = await client.paginate(client.rest.repos.listForAuthenticatedUser, {
    per_page: 100,
    sort: 'pushed',
  });
  return repos.map(mapRepo);
}

export async function getRepository(token, owner, name) {
  const { data } = await createClient(token).rest.repos.get({ owner, repo: name });
  return mapRepo(data);
}

// ---------- Commits ----------

/** Commits on the default branch authored since `since` (no line stats — the list endpoint omits them). */
export async function fetchCommitList(client, owner, repo, since) {
  try {
    const commits = await client.paginate(client.rest.repos.listCommits, {
      owner,
      repo,
      since: since.toISOString(),
      per_page: 100,
    });
    return commits.map((c) => ({
      sha: c.sha,
      authorLogin: c.author?.login ?? null,
      authorName: c.commit?.author?.name ?? null,
      date: toDate(c.commit?.author?.date ?? c.commit?.committer?.date),
    }));
  } catch (err) {
    if (err.status === 409) return []; // GitHub returns 409 for an empty repository
    throw err;
  }
}

/** Line stats and the files touched by one commit (GitHub lists at most 300 files on the first page). */
export async function fetchCommitDetails(client, owner, repo, sha) {
  const { data } = await client.rest.repos.getCommit({ owner, repo, ref: sha, per_page: 300 });
  return {
    additions: data.stats?.additions ?? 0,
    deletions: data.stats?.deletions ?? 0,
    files: (data.files ?? []).map((f) => ({ path: f.filename, additions: f.additions ?? 0, deletions: f.deletions ?? 0 })),
  };
}

// ---------- Pull requests ----------

/** Numbers of PRs updated at or after `since`, newest first. Stops paginating once older PRs appear. */
export async function fetchUpdatedPullNumbers(client, owner, repo, since) {
  return client.paginate(
    client.rest.pulls.list,
    { owner, repo, state: 'all', sort: 'updated', direction: 'desc', per_page: 100 },
    (response, done) => {
      const recent = response.data.filter((pr) => new Date(pr.updated_at) >= since);
      if (recent.length < response.data.length) done();
      return recent.map((pr) => pr.number);
    }
  );
}

/** Full PR details (incl. line counts) plus its submitted reviews. */
export async function fetchPullWithReviews(client, owner, repo, number) {
  const [{ data: pr }, reviews] = await Promise.all([
    client.rest.pulls.get({ owner, repo, pull_number: number }),
    client.paginate(client.rest.pulls.listReviews, { owner, repo, pull_number: number, per_page: 100 }),
  ]);

  return {
    pullRequest: {
      number: pr.number,
      title: pr.title ?? '',
      authorLogin: pr.user?.login ?? null,
      state: pr.merged_at ? 'merged' : pr.state, // 'open' | 'closed' | 'merged'
      createdAt: toDate(pr.created_at),
      updatedAt: toDate(pr.updated_at),
      mergedAt: toDate(pr.merged_at),
      closedAt: toDate(pr.closed_at),
      additions: pr.additions ?? 0,
      deletions: pr.deletions ?? 0,
      isDraft: Boolean(pr.draft),
      requestedReviewers: (pr.requested_reviewers ?? []).map((u) => u.login).filter(Boolean),
      requestedTeams: (pr.requested_teams ?? []).map((t) => t.slug).filter(Boolean),
      headRef: pr.head?.ref ?? null,
      baseRef: pr.base?.ref ?? null,
    },
    reviews: reviews
      .filter((r) => r.submitted_at) // pending (unsubmitted) reviews have no timestamp
      .map((r) => ({
        githubReviewId: r.id,
        prNumber: pr.number,
        reviewerLogin: r.user?.login ?? null,
        state: r.state,
        submittedAt: toDate(r.submitted_at),
      })),
  };
}

// ---------- Issues ----------

/** Issues updated since `since`. GitHub's issues API also returns PRs — those are excluded here. */
export async function fetchIssues(client, owner, repo, since) {
  const items = await client.paginate(client.rest.issues.listForRepo, {
    owner,
    repo,
    state: 'all',
    since: since.toISOString(),
    per_page: 100,
  });
  return items
    .filter((item) => !item.pull_request)
    .map((issue) => ({
      number: issue.number,
      title: issue.title ?? '',
      authorLogin: issue.user?.login ?? null,
      state: issue.state,
      createdAt: toDate(issue.created_at),
      updatedAt: toDate(issue.updated_at),
      closedAt: toDate(issue.closed_at),
      labels: (issue.labels ?? []).map((l) => (typeof l === 'string' ? l : l.name)).filter(Boolean),
    }));
}

// ---------- GitHub Actions ----------

/** Actions endpoints return 404 when Actions is unavailable for a repo; treat that as "no data". */
async function emptyOn404(promise) {
  try {
    return await promise;
  } catch (err) {
    if (err.status === 404) return [];
    throw err;
  }
}

/** Workflow definitions with their raw YAML (null when the file can't be read, e.g. GitHub-managed workflows). */
export async function fetchWorkflows(client, owner, repo) {
  const workflows = await emptyOn404(
    client.paginate(client.rest.actions.listRepoWorkflows, { owner, repo, per_page: 100 })
  );
  const result = [];
  for (const wf of workflows) {
    let yamlText = null;
    if (wf.path?.startsWith('.github/workflows/')) {
      try {
        const { data } = await client.rest.repos.getContent({ owner, repo, path: wf.path });
        if (data.encoding === 'base64' && data.content) yamlText = Buffer.from(data.content, 'base64').toString('utf8');
      } catch (err) {
        if (err.status !== 404) throw err;
      }
    }
    result.push({ githubWorkflowId: wf.id, name: wf.name, path: wf.path, state: wf.state, yamlText });
  }
  return result;
}

/** Workflow runs created on or after `since` (GitHub caps filtered results at 1,000 runs). */
export async function fetchWorkflowRuns(client, owner, repo, since) {
  const runs = await emptyOn404(
    client.paginate(client.rest.actions.listWorkflowRunsForRepo, {
      owner,
      repo,
      created: `>=${since.toISOString().slice(0, 10)}`,
      per_page: 100,
    })
  );
  return runs.map((run) => {
    const startedAt = toDate(run.run_started_at ?? run.created_at);
    const updatedAt = toDate(run.updated_at);
    const completed = run.status === 'completed';
    return {
      githubRunId: run.id,
      workflowId: run.workflow_id,
      workflowName: run.name ?? '',
      event: run.event ?? null,
      branch: run.head_branch ?? null,
      status: run.status,
      conclusion: run.conclusion ?? null,
      createdAt: toDate(run.created_at),
      updatedAt,
      runStartedAt: startedAt,
      durationSec: completed && startedAt && updatedAt ? Math.max(0, Math.round((updatedAt - startedAt) / 1000)) : null,
      headSha: run.head_sha ?? null,
      runAttempt: run.run_attempt ?? 1,
    };
  });
}

/** Jobs of one run, from every attempt (re-runs included, so flaky jobs can be detected). */
export async function fetchRunJobs(client, owner, repo, runId) {
  const jobs = await client.paginate(client.rest.actions.listJobsForWorkflowRun, {
    owner,
    repo,
    run_id: runId,
    filter: 'all',
    per_page: 100,
  });
  return jobs.map((job) => {
    const startedAt = toDate(job.started_at);
    const completedAt = toDate(job.completed_at);
    return {
      githubJobId: job.id,
      runId,
      name: job.name,
      conclusion: job.conclusion ?? null,
      startedAt,
      completedAt,
      durationSec: startedAt && completedAt ? Math.max(0, Math.round((completedAt - startedAt) / 1000)) : null,
      runAttempt: job.run_attempt ?? 1,
      headSha: job.head_sha ?? null,
    };
  });
}

// ---------- Repository file tree ----------

export const MAX_TREE_FILES = 25_000;

/** All files on a branch (recursive tree), or null for an empty repository. */
export async function fetchRepoTree(client, owner, repo, ref) {
  try {
    const { data } = await client.rest.git.getTree({ owner, repo, tree_sha: ref, recursive: 'true' });
    const blobs = data.tree.filter((entry) => entry.type === 'blob');
    return {
      sha: data.sha,
      truncated: Boolean(data.truncated) || blobs.length > MAX_TREE_FILES,
      files: blobs.slice(0, MAX_TREE_FILES).map((entry) => ({ path: entry.path, size: entry.size ?? 0 })),
    };
  } catch (err) {
    if (err.status === 404 || err.status === 409) return null;
    throw err;
  }
}

// ---------- Releases ----------

/** Published releases created since `since`, newest first (drafts excluded). */
export async function fetchReleases(client, owner, repo, since) {
  const releases = await client.paginate(
    client.rest.repos.listReleases,
    { owner, repo, per_page: 100 },
    (response, done) => {
      const recent = response.data.filter((r) => new Date(r.created_at) >= since);
      if (recent.length < response.data.length) done();
      return recent;
    }
  );
  return releases
    .filter((r) => !r.draft && r.published_at)
    .map((r) => ({
      githubReleaseId: r.id,
      tagName: r.tag_name,
      name: r.name || null,
      isPrerelease: Boolean(r.prerelease),
      publishedAt: toDate(r.published_at),
    }));
}

// ---------- Branches & commit graph (GraphQL: a few requests instead of one per branch) ----------

const MAX_BRANCHES = 100; // branches kept (most recent first)
const MAX_BRANCH_PAGES = 5; // scan at most 500 branches to find the most recent ones

/**
 * The 100 most recently updated branches, with ahead/behind counts versus the default branch.
 *
 * Step 1 pages through branch names + head commit dates (GitHub can only date-sort *tags*,
 * so we sort branches ourselves). Step 2 fetches comparisons for the kept branches only.
 *
 * GraphQL `Ref.compare(headRef)` uses the ref as the base, so for base = branch, head = default:
 *   aheadBy  = commits on default not on branch  → the branch is *behind*
 *   behindBy = commits on branch not on default  → the branch is *ahead*
 */
export async function fetchBranches(client, owner, repo) {
  const refs = [];
  let defaultBranch = null;
  let after = null;

  for (let page = 0; page < MAX_BRANCH_PAGES; page++) {
    const { repository } = await client.graphql(
      `query($owner: String!, $name: String!, $after: String) {
        repository(owner: $owner, name: $name) {
          defaultBranchRef { name }
          refs(refPrefix: "refs/heads/", first: 100, after: $after, orderBy: { field: ALPHABETICAL, direction: ASC }) {
            pageInfo { hasNextPage endCursor }
            nodes { name target { ... on Commit { oid committedDate author { name user { login } } } } }
          }
        }
      }`,
      { owner, name: repo, after }
    );
    defaultBranch = repository.defaultBranchRef?.name ?? null;
    refs.push(...repository.refs.nodes);
    if (!repository.refs.pageInfo.hasNextPage) break;
    after = repository.refs.pageInfo.endCursor;
  }
  if (!defaultBranch) return { defaultBranch: null, branches: [] }; // empty repository

  const recent = refs
    .map((ref) => ({
      name: ref.name,
      isDefault: ref.name === defaultBranch,
      headSha: ref.target?.oid ?? '',
      lastCommitAt: toDate(ref.target?.committedDate),
      lastCommitAuthor: ref.target?.author?.user?.login ?? ref.target?.author?.name ?? null,
    }))
    // Default branch first, then newest commit first.
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || (b.lastCommitAt ?? 0) - (a.lastCommitAt ?? 0))
    .slice(0, MAX_BRANCHES);

  const others = recent.filter((b) => !b.isDefault);
  const comparisons = new Map();
  if (others.length > 0) {
    const vars = Object.fromEntries(others.map((b, i) => [`r${i}`, `refs/heads/${b.name}`]));
    const declarations = others.map((_, i) => `$r${i}: String!`).join(', ');
    const fields = others
      .map((_, i) => `r${i}: ref(qualifiedName: $r${i}) { compare(headRef: $default) { aheadBy behindBy } }`)
      .join('\n');
    const { repository } = await client.graphql(
      `query($owner: String!, $name: String!, $default: String!, ${declarations}) {
        repository(owner: $owner, name: $name) { ${fields} }
      }`,
      { owner, name: repo, default: defaultBranch, ...vars }
    );
    others.forEach((b, i) => comparisons.set(b.name, repository[`r${i}`]?.compare ?? null));
  }

  const branches = recent.map((b) => {
    const cmp = comparisons.get(b.name);
    return {
      ...b,
      ahead: b.isDefault ? 0 : (cmp?.behindBy ?? null),
      behind: b.isDefault ? 0 : (cmp?.aheadBy ?? null),
    };
  });
  return { defaultBranch, branches };
}

/** Recent history of the given branches with parent links, in one aliased GraphQL query. */
export async function fetchBranchHistories(client, owner, repo, branchSpecs) {
  if (branchSpecs.length === 0) return [];
  const vars = Object.fromEntries(branchSpecs.map((b, i) => [`r${i}`, `refs/heads/${b.name}`]));
  const declarations = branchSpecs.map((_, i) => `$r${i}: String!`).join(', ');
  const fields = branchSpecs
    .map(
      (b, i) => `r${i}: ref(qualifiedName: $r${i}) {
        name
        target { ... on Commit { history(first: ${Number(b.depth)}) { nodes {
          oid messageHeadline committedDate
          parents(first: 5) { nodes { oid } }
          author { name user { login } }
        } } } }
      }`
    )
    .join('\n');

  const { repository } = await client.graphql(
    `query($owner: String!, $name: String!, ${declarations}) { repository(owner: $owner, name: $name) { ${fields} } }`,
    { owner, name: repo, ...vars }
  );

  return branchSpecs.map((b, i) => {
    const ref = repository[`r${i}`];
    const nodes = ref?.target?.history?.nodes ?? [];
    return {
      name: b.name,
      commits: nodes.map((c) => ({
        oid: c.oid,
        parents: c.parents.nodes.map((p) => p.oid),
        message: c.messageHeadline ?? '',
        authorLogin: c.author?.user?.login ?? null,
        authorName: c.author?.name ?? null,
        committedAt: toDate(c.committedDate),
      })),
    };
  });
}

// ---------- Source code (architecture diagram) ----------

/** The whole repository at `ref` as a .tar.gz buffer (one request). */
export async function fetchRepoArchive(client, owner, repo, ref) {
  const { data } = await client.rest.repos.downloadTarballArchive({ owner, repo, ref });
  return Buffer.from(data);
}

/** Text content of one file, or null if missing/binary. */
export async function fetchFileText(client, owner, repo, path, ref) {
  try {
    const { data } = await client.rest.repos.getContent({ owner, repo, path, ref });
    if (Array.isArray(data) || data.encoding !== 'base64' || !data.content) return null;
    return Buffer.from(data.content, 'base64').toString('utf8');
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}
