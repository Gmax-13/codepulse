# CodePulse

**GitHub engineering analytics, visualized.** Sign in with GitHub, pick a repository, click **Analyze**, and see a year of engineering activity (commits, pull-request flow, reviews, issues, CI, releases and branches) presented almost entirely as charts.

It goes beyond what GitHub shows by itself: **where PR time is spent**, whether bigger PRs take longer, how healthy CI is per workflow and job, which files change most, and how far branches have drifted from the default branch.

Built with the **MERN** stack: MongoDB, Express, React, Node.js.

---

## Screenshots

| Dashboard | Repository selection |
| --- | --- |
| ![Dashboard: KPI cards, commits over time and PR status](docs/screenshots/dashboard.png) | ![Repository list with sync status](docs/screenshots/repos.png) |
| **CI & delivery** | **Code & branches** |
| ![CI runs by outcome with pass rate](docs/screenshots/ci.png) | ![File hotspots treemap and files that change together](docs/screenshots/code.png) |
| **Architecture** | **Wrapped** |
| ![Auto-generated architecture diagram](docs/screenshots/architecture.png) | ![Year-in-code Wrapped story slide](docs/screenshots/wrapped.png) |
| **Login** | |
| ![GitHub sign-in page](docs/screenshots/login.png) | |

---

## Features

- **GitHub OAuth login** (Authorization Code flow with `state` validation) and a JWT session in an `httpOnly` cookie
- **One-click sync** of a repository's last year via the GitHub REST and GraphQL APIs (Octokit), with:
  - pagination for every list endpoint
  - bulk upserts (`bulkWrite`), so re-syncing never creates duplicates
  - incremental sync: only PRs/issues/CI runs updated since the last successful sync are re-fetched, and commit details are fetched once per commit
  - progress saved in batches, so a sync cut off by the rate limit resumes where it stopped
  - rate-limit and secondary-rate-limit handling (`@octokit/plugin-throttling`)
  - a per-repository lock: two syncs of the same repo cannot run at once
  - sync status tracking (`idle → syncing → completed | failed`); a failed sync never deletes data
- **17 analytics endpoints**, built on MongoDB aggregation pipelines (including `$percentile` for p90 and `$lookup` for approvals)
- **Visual-first dashboard** in eight tabs:
  - **Overview**: KPI cards with sparklines, commits over time, weekday × hour heatmap, PR status donut, issues opened vs closed, contributor activity
  - **Pull requests**: where PR time goes (waiting for review / in review / waiting to merge), cycle time and review turnaround trends, PR size, PR size vs time-to-merge scatter
  - **CI & delivery**: GitHub Actions runs by outcome with pass rate, a **job dependency graph** per workflow (from the workflow YAML's `needs:`) with pass rate and duration per job, release timeline
  - **Code & branches**: file **hotspots** treemap, **files that change together** (hidden coupling), **branch health** (commits ahead/behind the default branch, stale branches flagged), and a **commit graph** across branches with merges
  - **For you**: a personal **review queue** — PRs waiting on your review, what each of your PRs needs next (changes requested / approved / waiting / no reviewers), and the team's PRs waiting longest for a first review
  - **Structure**: a clickable **project explorer** (treemap of folders and files, sized by files or bytes, colored by activity or owner), **who knows this code** per folder, single-owner (bus factor 1) risks, tests per folder, largest and untouched files, and a generated **CODEOWNERS draft**
  - **Architecture**: an **auto-generated architecture diagram** — apps, modules, databases and external services, connected by real import statements (rule-based, no AI); export as SVG or Mermaid
  - **Cleanup**: merged branches that are safe to delete (with a ready-to-copy `git push origin --delete …`), stale branches and PRs, oversized PRs, long-idle issues
  - CI & delivery also shows **flaky jobs** (failed and passed on the same commit), the slowest jobs, and where CI minutes go
- **Wrapped**: a year-in-code recap told as full-screen story slides (busiest day and month, longest streak, coding personality, top languages, files on repeat, PR highlights, reviews, collaborators, CI time, releases), for the whole repo or **just you**, ending in a downloadable summary card
- 30 / 60 / 90 / 180-day and 1-year range filter, all times shown in the viewer's time zone
- Loading skeletons, empty states, error states with retry, and tooltips on every chart
- Light theme built to WCAG AA contrast, responsive from phone to desktop
- Export the dashboard as **PNG** or **PDF**

## Tech stack

| Layer | Tech |
| --- | --- |
| Frontend | React 19 (Vite), React Router, TanStack React Query, Axios, Recharts, Tailwind CSS 4 |
| Backend | Node.js, Express 5, Mongoose 9, Octokit, JSON Web Tokens, Zod (validation) |
| Database | MongoDB Atlas (7.0+) |
| Testing | Vitest, Supertest, mongodb-memory-server |

---

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI["React SPA<br/>(React Query + Recharts)"]
    end

    subgraph Server["Express API"]
        R["Routes<br/>auth · repos · analytics"]
        M["Middleware<br/>auth (JWT) · validate (Zod)<br/>repo ownership · rate limit · errors"]
        C[Controllers]
        GS["githubService<br/>(Octokit only)"]
        SS["syncService<br/>(lock · incremental · bulkWrite)"]
        AS["analyticsService<br/>(aggregation pipelines)"]
    end

    DB[("MongoDB Atlas<br/>users · repos · commits<br/>pullrequests · reviews · issues")]
    GH["GitHub<br/>OAuth + REST API"]

    UI -- "/api (httpOnly cookie)" --> R --> M --> C
    C --> SS --> GS --> GH
    SS -- bulk upsert --> DB
    C --> AS -- aggregate --> DB
    C -- OAuth code exchange --> GS
```

**Request flow:**
1. **Login:** `/api/auth/github` stores a random `state` in a short-lived cookie and redirects to GitHub. The callback checks `state`, exchanges the code, **encrypts the access token with AES-256-GCM**, upserts the user, and sets the JWT cookie.
2. **Sync:** `POST /api/repos/:owner/:repo/sync` confirms access on GitHub, takes an atomic lock on the repo, fetches the data, and bulk-upserts it.
3. **Analytics:** each dashboard chart calls one `/api/analytics/*` endpoint. Every endpoint checks repo ownership, then runs a single aggregation pipeline over MongoDB. GitHub is never called while viewing.

Each layer has one job: `githubService` is the only code that talks to GitHub, and `analyticsService` is the only code that computes metrics.

### Folder structure

```
.
├── client/                     React + Vite frontend
│   └── src/
│       ├── api/                axios.js (single instance, 401 handling) · queries.js (React Query hooks)
│       ├── context/            AuthContext
│       ├── components/
│       │   ├── charts/         ChartCard (loading/empty/error) + one component per chart
│       │   ├── dashboard/      KpiCard, Sparkline, RangeFilter, Tabs, ExportMenu
│       │   │   └── tabs/       OverviewTab, PullRequestsTab, CiTab, CodeTab
│       │   ├── wrapped/        StoryPlayer, slides, SummaryCard, CountUp, themes
│       │   ├── layout/         AppShell, ProtectedRoute, Logo
│       │   └── ui/             Button, Skeleton, Spinner, States, SyncStatusBadge
│       ├── pages/              Login, Repos, Dashboard, Wrapped
│       ├── theme/palette.js    single source of chart colors
│       └── utils/              format · dagLayout (job graph) · commitGraphLayout (branch lanes) · archLayout (diagram + Mermaid) + tests
└── server/                     Express API
    ├── server.js               entry point (connect DB, listen)
    ├── src/
    │   ├── app.js              Express app (no listener, so it can be tested)
    │   ├── config/             env validation (Zod), DB connection
    │   ├── routes/             auth · repos · analytics
    │   ├── controllers/        thin HTTP adapters
    │   ├── middleware/         auth, validate, requireRepoOwner, rateLimiter, errorHandler
    │   ├── models/             User, Repo, Commit, PullRequest, Review, Issue, Workflow, WorkflowRun,
    │   │                       WorkflowJob, Release, Branch, CommitGraph, RepoTree, Architecture
    │   ├── services/           githubService · syncService · cryptoService
    │   │                       analyticsService (commits, PRs, issues) · ciAnalyticsService · codeAnalyticsService · wrappedService
    │   │                       devService (review queue, cleanup) · structureService · architectureService
    │   └── utils/              AppError, asyncHandler, dateRange, concurrency, workflowParser, tarReader
    └── tests/                  auth · sync · analytics · insights · wrapped · devtools · architecture
```

---

## Getting started

### Prerequisites
- Node.js 20+
- A MongoDB Atlas cluster (the free M0 tier works; MongoDB 7.0+ is needed for `$percentile`)
- A GitHub account

### 1. Create a GitHub OAuth App
GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App** (an *OAuth App*, not a *GitHub App*):

| Field | Value |
| --- | --- |
| Application name | `CodePulse (dev)` |
| Homepage URL | `http://localhost:5173` |
| Authorization callback URL | `http://localhost:5000/api/auth/github/callback` |

Register it, copy the **Client ID**, then **Generate a new client secret** and copy that too.

### 2. Create a MongoDB Atlas database
1. Create a free **M0** cluster.
2. **Database Access:** add a database user with a password.
3. **Network Access:** add your current IP address.
4. **Connect → Drivers:** copy the connection string, put in your password, and add `/codepulse` before the `?`.

### 3. Configure environment variables
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env   # optional, the default is fine for local dev
```
Fill in `server/.env`. To generate the two secrets:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # JWT_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # TOKEN_ENC_KEY
```
The server checks every variable at startup and refuses to start if one is missing or invalid.

### 4. Install and run
```bash
# terminal 1: API on http://localhost:5000
cd server && npm install && npm run dev

# terminal 2: web app on http://localhost:5173
cd client && npm install && npm run dev
```
Open **http://localhost:5173**, sign in with GitHub, and click **Analyze** on a repository.

In development, Vite proxies `/api` to the server, so the browser sees a single origin and the session cookie works without cross-site settings.

### Run the tests
```bash
cd server && npm test    # 90 tests
cd client && npm test    # 8 tests (graph and diagram layout)
```
The server tests cover OAuth state validation, token encryption, sessions, sync (idempotency, incremental windows, locking, failure handling, PR filtering), every metric with hand-computed fixtures (p90, bucket edges, exclusions, time zones), PR flow phases, CI pass rates, job-graph matching for matrix jobs, hotspots, branch snapshots, workflow YAML parsing, Wrapped stats (year start per time zone, streaks, personality rules, "just me" filtering), review queue states, cleanup rules, folder ownership and CODEOWNERS, change coupling, flaky-job detection, the architecture generator (tar reading, manifest parsing, import resolution for JS/Python, ORM-to-database attribution), input validation, and repository ownership. They run against an in-memory MongoDB, which is downloaded on the first run.

---

## API

All endpoints except the OAuth redirects return JSON. Errors always have the shape `{ "error": { "message", "code" } }`.

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/auth/github` | Start OAuth (redirects to GitHub) |
| GET | `/api/auth/github/callback` | OAuth callback (validates `state`, sets the session cookie) |
| GET | `/api/auth/me` | Current user (never includes the token) |
| POST | `/api/auth/logout` | Clear the session |
| GET | `/api/repos` | The user's GitHub repositories, merged with local sync status |
| GET | `/api/repos/:repoId` | One tracked repository (ownership checked) |
| POST | `/api/repos/:owner/:repo/sync` | Sync the last year (`409` if already syncing) |
| GET | `/api/analytics/<metric>?repoId=&range=30\|60\|90\|180\|365&tz=` | See below |

`<metric>` is one of:
- **Overview / PRs:** `summary`, `commits-over-time`, `commit-heatmap`, `pr-status`, `issue-resolution`, `contributors`, `pr-flow`, `pr-cycle-time`, `review-turnaround`, `pr-size-distribution`, `pr-size-vs-cycle`
- **CI & delivery:** `ci-health`, `workflow-graphs`, `releases`
- **Code:** `hotspots`, `branches`, `commit-graph` (the last two are snapshots from the last sync and ignore `range`)
- **Wrapped:** `wrapped?repoId=&scope=repo|me&tz=` (calendar year to date; takes `scope` instead of `range`)
- **Developer views:** `review-queue` (for the signed-in user), `cleanup`, `structure?path=`, `structure-insights`, `ci-jobs`, `change-coupling`, `architecture`

| POST | `/api/repos/:repoId/architecture` | Generate (or regenerate) the architecture diagram — run on demand, stored until regenerated |

 `tz` is an IANA time zone (default `UTC`); the frontend sends the browser's zone.

> The sync route takes `:owner/:repo` instead of a single `:name`, because GitHub repository names contain a slash (`owner/repo`).

## Metric definitions

| Metric | Definition |
| --- | --- |
| **PR cycle time** | `mergedAt − createdAt`. Merged PRs only; grouped by merge date. |
| **Review turnaround** | `firstReviewAt − createdAt`, where the first review is the first *submitted* review by someone other than the PR author. PRs with no review are excluded. Grouped by first-review date. |
| **p90** | 90th percentile, computed in MongoDB with `$percentile` (approximate method). |
| **PR size** | `additions + deletions`. **Small** 1–50, **Medium** 51–200, **Large** 201+. |
| **PR status** | PRs opened in the range, split into merged / open / closed (closed without merging). |
| **Issue resolution** | `closedAt − createdAt` for issues closed in the range. Pull requests are always excluded from issue metrics. |
| **Commits** | Commits on the default branch, by author date. |
| **Contributors** | Commits plus PRs opened per GitHub login (or git author name if the commit isn't linked to an account), top 8. Shown as *activity*, not a performance ranking. |
| **Open issues (KPI)** | Issues open right now. The sparkline shows issues opened per week. |
| **PR flow phases** | For merged PRs, three phases that add up to the cycle time: *waiting for review* (opened → first review, or → merge if never reviewed), *in review* (first review → first approval, or → merge if never approved), *waiting to merge* (first approval → merge). Reviews or approvals after the merge are ignored. |
| **CI pass rate** | `success ÷ (success + failure + timed_out + startup_failure)`. Cancelled, skipped and neutral runs count as neither. |
| **Run / job duration** | Run start → last update for completed runs; job start → completion. Job stats use each workflow's 30 most recent completed runs. Matrix jobs (`test (18.x)`) are combined under their job. |
| **Releases** | Published, non-draft GitHub releases; average gap = time between first and last release ÷ (count − 1). |
| **Hotspots** | Files touched by the most commits in the range (lockfiles, `dist/`, `build/`, `vendor/` and minified files excluded). Up to 300 files per commit, as returned by GitHub. |
| **Branch health** | For the 100 most recently updated branches: commits *ahead* of the default branch (on the branch only) and *behind* it (on the default branch only). Stale = no commit for 30+ days. |
| **Wrapped** | Calendar year to date (Jan 1 → today) in the viewer's time zone. *Just me* filters commits, PRs, reviews and issues to your GitHub login; CI and releases are repo-only. Streak = most consecutive days with a commit. Personality, from commit times (first match wins, needs 10+ commits): Weekend Warrior (≥ 30% on weekends), Night Owl (≥ 30% 10pm–4am), Early Bird (≥ 25% 5–9am), Nine-to-Fiver (≥ 70% 9am–6pm), otherwise Steady Shipper. Languages come from changed-file extensions. Reviews exclude authors replying on their own PRs. |
| **Review status** | Per open PR, each reviewer's latest decision counts (comments don't change it; a dismissal clears it): any *changes requested* → changes requested; else any approval → approved; else reviewers requested → waiting; else no reviewers. Drafts are shown as drafts. "Waiting on you" = open, non-draft PRs where you are a requested reviewer. |
| **Cleanup** | Merged branch = no commits that aren't on the default branch. Stale branch = unmerged commits and no commit for 30+ days. Stale PR = no update for 14+ days. Oversized PR = 400+ changed lines. Long-idle issue = open with no update for 90+ days. |
| **Ownership** | A person's share of a folder's changes (commits touching its files) in the selected range. Single-owner risk = 10+ changes with one person at 80%+. CODEOWNERS lists people with 20%+ of a top-level folder's changes (GitHub logins only). |
| **Change coupling** | Pairs of files changed in the same commit 3+ times (commits touching more than 25 files are ignored). Confidence = co-changes ÷ changes of the less-changed file. |
| **Flaky job** | A job that both failed and passed on the same commit (re-runs included). Flake rate = flaky commits ÷ commits the job ran on. |
| **Architecture** | Apps = folders with a manifest (package.json, requirements.txt, pyproject.toml, go.mod, …). Modules = top-level folders inside each app (`src/` skipped; a folder holding 80%+ of the code is expanded one level). Arrows = resolved import statements in JS/TS, Python and Go; databases/services come from imported packages, docker-compose images and Prisma schemas; frontend → backend HTTP links are inferred (dashed) when the frontend makes network calls. Very large repositories skip the code download and show declared dependencies only. |
| **Commit graph** | The last 40 commits on the default branch plus the last 15 on each of the 9 most active branches, de-duplicated, drawn with merges. |

All timestamps are stored in UTC. Daily and weekly buckets (weeks start Monday) use the time zone shown on the dashboard.

## Security

- OAuth `state` is random, kept in an `httpOnly` cookie, and compared in constant time
- GitHub tokens are encrypted at rest with **AES-256-GCM** (random IV, authenticated), excluded from queries by default (`select: false`), and never sent to the client
- JWT session: `httpOnly`, `SameSite=Lax`, `Secure` in production, with a configurable expiry
- Every repo-scoped endpoint checks ownership (other users' repos return `404`)
- Zod validation on all params and queries; JSON body size limit
- Rate limiting: general API, OAuth endpoints, and a stricter budget for sync
- `helmet` security headers; CORS restricted to `CLIENT_URL`

## Deployment

**API on Render** (or any Node host)
- Root directory `server`, build command `npm install`, start command `npm start`
- Environment: all variables from `.env.example`, plus `NODE_ENV=production`
- `CLIENT_URL=https://<your-app>.vercel.app`, `GITHUB_CALLBACK_URL=https://<your-app>.vercel.app/api/auth/github/callback`, `TRUST_PROXY=2`

**Frontend on Vercel**
- Root directory `client`, framework preset Vite
- In `client/vercel.json`, replace `YOUR-API.onrender.com` with your API host. The rewrite serves `/api/*` from the frontend's own domain, so the session cookie is first-party and `SameSite=Lax` works.

Update the GitHub OAuth App's callback URL to the production URL (or create a separate production OAuth App).

## Design decisions and limitations

- **Sync runs inside the request.** That keeps the architecture simple. A first sync of a busy repository makes one API call per commit (for line counts and changed files) over a full year, so it can take several minutes and may hit GitHub's 5,000 requests/hour limit. Progress is saved in batches, and syncing again resumes. A job queue would be the next step at larger scale.
- **Branch and commit-graph data use GitHub's GraphQL API**, which returns all branches with ahead/behind counts in a couple of requests instead of one per branch.
- **GitHub caps filtered workflow-run listings at 1,000 runs**, so very busy CI histories are truncated to the most recent 1,000 runs per sync.
- **Commits come from the default branch only**, which is what GitHub's commit list endpoint returns.
- **One repository per sync operation**, matching the project scope.
- No Redis, queues or microservices, on purpose.

## Taking screenshots

Run the app, sync a repository, and capture the dashboard, repository list and login pages. Save them to `docs/screenshots/` with the file names used at the top of this README.
