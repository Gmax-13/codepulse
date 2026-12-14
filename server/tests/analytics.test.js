import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDB, stopTestDB } from './helpers/db.js';
import { createApp } from '../src/app.js';
import { signSession } from '../src/middleware/auth.js';
import { encrypt } from '../src/services/cryptoService.js';
import { User } from '../src/models/User.js';
import { Repo } from '../src/models/Repo.js';
import { Commit } from '../src/models/Commit.js';
import { PullRequest } from '../src/models/PullRequest.js';
import { Issue } from '../src/models/Issue.js';
import * as analytics from '../src/services/analyticsService.js';

// Monday. A 30-day range therefore starts 2026-05-16T12:00Z.
const NOW = new Date('2026-06-15T12:00:00Z');
const d = (iso) => new Date(iso);

let user;
let otherUser;
let repo;
let otherRepo;
let params;

const prDoc = (number, fields) => {
  const additions = fields.size ?? 0;
  return {
    repoId: repo._id,
    number,
    authorLogin: 'alice',
    state: 'open',
    updatedAt: fields.createdAt,
    additions,
    deletions: 0,
    size: additions,
    ...fields,
  };
};

beforeAll(async () => {
  await startTestDB();
  user = await User.create({ githubId: 1, username: 'alice', accessToken: encrypt('t1') });
  otherUser = await User.create({ githubId: 2, username: 'mallory', accessToken: encrypt('t2') });
  repo = await Repo.create({ userId: user._id, githubRepoId: 10, fullName: 'acme/web', owner: 'acme', name: 'web' });
  otherRepo = await Repo.create({ userId: otherUser._id, githubRepoId: 11, fullName: 'evil/x', owner: 'evil', name: 'x' });
  params = { repoId: repo._id, range: 30, tz: 'UTC', now: NOW };

  await Commit.insertMany([
    { repoId: repo._id, sha: 'c1', authorLogin: 'alice', date: d('2026-06-01T09:30:00Z') }, // Mon 09h
    { repoId: repo._id, sha: 'c2', authorLogin: 'alice', date: d('2026-06-01T09:45:00Z') }, // Mon 09h
    { repoId: repo._id, sha: 'c3', authorLogin: 'bob', date: d('2026-06-03T22:00:00Z') }, // Wed 22h
    { repoId: repo._id, sha: 'c4', authorLogin: 'alice', date: d('2026-04-01T10:00:00Z') }, // outside 30d, inside 90d
    { repoId: otherRepo._id, sha: 'x1', authorLogin: 'mallory', date: d('2026-06-01T09:00:00Z') }, // other repo
  ]);

  await PullRequest.insertMany([
    // merged 10h after open, reviewed after 2h, size 30 (small)
    prDoc(1, { createdAt: d('2026-06-01T00:00:00Z'), mergedAt: d('2026-06-01T10:00:00Z'), closedAt: d('2026-06-01T10:00:00Z'), state: 'merged', firstReviewAt: d('2026-06-01T02:00:00Z'), size: 30 }),
    // merged after 24h, reviewed after 4h, size 120 (medium)
    prDoc(2, { authorLogin: 'bob', createdAt: d('2026-06-02T00:00:00Z'), mergedAt: d('2026-06-03T00:00:00Z'), closedAt: d('2026-06-03T00:00:00Z'), state: 'merged', firstReviewAt: d('2026-06-02T04:00:00Z'), size: 120 }),
    // merged after 20h, never reviewed, size 50 (small upper edge)
    prDoc(3, { createdAt: d('2026-06-05T00:00:00Z'), mergedAt: d('2026-06-05T20:00:00Z'), closedAt: d('2026-06-05T20:00:00Z'), state: 'merged', size: 50 }),
    // open, size 51 (medium lower edge)
    prDoc(4, { authorLogin: 'carol', createdAt: d('2026-06-06T00:00:00Z'), size: 51 }),
    // closed without merge, reviewed after 6h, size 201 (large lower edge)
    prDoc(5, { authorLogin: 'dave', createdAt: d('2026-06-07T00:00:00Z'), closedAt: d('2026-06-08T00:00:00Z'), state: 'closed', firstReviewAt: d('2026-06-07T06:00:00Z'), size: 201 }),
    // open, size 200 (medium upper edge)
    prDoc(6, { createdAt: d('2026-06-08T00:00:00Z'), size: 200 }),
    // old PR merged outside the range, size 0
    prDoc(7, { createdAt: d('2026-03-20T00:00:00Z'), mergedAt: d('2026-04-10T00:00:00Z'), state: 'merged', size: 0 }),
  ]);

  await Issue.insertMany([
    { repoId: repo._id, number: 101, state: 'closed', createdAt: d('2026-06-01T00:00:00Z'), updatedAt: d('2026-06-03T00:00:00Z'), closedAt: d('2026-06-03T00:00:00Z') }, // 48h
    { repoId: repo._id, number: 102, state: 'open', createdAt: d('2026-06-02T00:00:00Z'), updatedAt: d('2026-06-02T00:00:00Z') },
    { repoId: repo._id, number: 103, state: 'closed', createdAt: d('2026-05-01T00:00:00Z'), updatedAt: d('2026-06-10T00:00:00Z'), closedAt: d('2026-06-10T00:00:00Z') }, // 960h
    { repoId: repo._id, number: 104, state: 'open', createdAt: d('2026-04-01T00:00:00Z'), updatedAt: d('2026-04-01T00:00:00Z') },
  ]);
});

afterAll(stopTestDB);

describe('commits', () => {
  it('commits-over-time returns a zero-filled daily series for the range', async () => {
    const { data, total } = await analytics.commitsOverTime(params);
    expect(total).toBe(3);
    expect(data).toHaveLength(31); // 2026-05-16 … 2026-06-15
    expect(data[0].date).toBe('2026-05-16');
    expect(data.at(-1).date).toBe('2026-06-15');
    expect(data.find((x) => x.date === '2026-06-01').commits).toBe(2);
    expect(data.find((x) => x.date === '2026-06-03').commits).toBe(1);
    expect(data.find((x) => x.date === '2026-06-02').commits).toBe(0);
  });

  it('range=90 includes older commits', async () => {
    expect((await analytics.commitsOverTime({ ...params, range: 90 })).total).toBe(4);
  });

  it('commit-heatmap buckets by weekday (Mon=0) and hour', async () => {
    const { data, max } = await analytics.commitHeatmap(params);
    expect(data).toHaveLength(168);
    expect(max).toBe(2);
    expect(data.find((c) => c.day === 0 && c.hour === 9).count).toBe(2);
    expect(data.find((c) => c.day === 2 && c.hour === 22).count).toBe(1);
  });

  it('respects the display time zone', async () => {
    const { data } = await analytics.commitHeatmap({ ...params, tz: 'Asia/Kolkata' });
    // 2026-06-03T22:00Z is Thursday 03:30 in IST (UTC+5:30)
    expect(data.find((c) => c.day === 3 && c.hour === 3).count).toBe(1);
    const daily = await analytics.commitsOverTime({ ...params, tz: 'Asia/Kolkata' });
    expect(daily.data.find((x) => x.date === '2026-06-04').commits).toBe(1);
  });
});

describe('pull requests', () => {
  it('pr-cycle-time averages merged PRs only', async () => {
    const { summary, trend } = await analytics.prCycleTime(params);
    expect(summary.count).toBe(3); // #1, #2, #3 — unmerged and out-of-range PRs excluded
    expect(summary.avgHours).toBe(18); // (10 + 24 + 20) / 3
    expect(summary.p90Hours).toBe(24);
    expect(trend.map((w) => w.week)).toEqual(['2026-05-11', '2026-05-18', '2026-05-25', '2026-06-01', '2026-06-08', '2026-06-15']);
    expect(trend.find((w) => w.week === '2026-06-01')).toMatchObject({ count: 3, avgHours: 18 });
    expect(trend.find((w) => w.week === '2026-06-08')).toMatchObject({ count: 0, avgHours: null, p90Hours: null });
  });

  it('review-turnaround excludes PRs without reviews', async () => {
    const { summary } = await analytics.reviewTurnaround(params);
    expect(summary.count).toBe(3); // #1, #2, #5
    expect(summary.avgHours).toBe(4); // (2 + 4 + 6) / 3
    expect(summary.p90Hours).toBe(6);
  });

  it('pr-size-distribution uses 1–50 / 51–200 / 201+ buckets', async () => {
    const { data, total } = await analytics.prSizeDistribution(params);
    expect(data.map((b) => [b.label, b.count])).toEqual([
      ['Small', 2],
      ['Medium', 3],
      ['Large', 1],
    ]);
    expect(total).toBe(6);
  });

  it('pr-status counts PRs opened in range by state', async () => {
    const { data, total } = await analytics.prStatus(params);
    expect(data).toEqual([
      { status: 'merged', count: 3 },
      { status: 'open', count: 2 },
      { status: 'closed', count: 1 },
    ]);
    expect(total).toBe(6);
  });
});

describe('issues', () => {
  it('issue-resolution reports close time and weekly opened vs closed', async () => {
    const { summary, trend } = await analytics.issueResolution(params);
    expect(summary.count).toBe(2);
    expect(summary.avgHours).toBe(504); // (48 + 960) / 2
    expect(trend.find((w) => w.week === '2026-06-01')).toEqual({ week: '2026-06-01', opened: 2, closed: 1 });
    expect(trend.find((w) => w.week === '2026-06-08')).toEqual({ week: '2026-06-08', opened: 0, closed: 1 });
  });
});

describe('contributors and summary', () => {
  it('contributors combines commits and PRs per login', async () => {
    const { data } = await analytics.contributors(params);
    expect(data).toEqual([
      { login: 'alice', commits: 2, prs: 3, total: 5 },
      { login: 'bob', commits: 1, prs: 1, total: 2 },
      { login: 'carol', commits: 0, prs: 1, total: 1 },
      { login: 'dave', commits: 0, prs: 1, total: 1 },
    ]);
  });

  it('summary KPIs match the detailed endpoints', async () => {
    const { totals, series } = await analytics.summary(params);
    expect(totals).toEqual({ commits: 3, prsMerged: 3, avgCycleTimeHours: 18, openIssues: 2 });
    expect(series).toHaveLength(6);
    expect(series.find((w) => w.week === '2026-06-01')).toEqual({
      week: '2026-06-01',
      commits: 3,
      prsMerged: 3,
      avgCycleTimeHours: 18,
      issuesOpened: 2,
    });
  });
});

describe('analytics HTTP layer', () => {
  const app = createApp();
  const cookie = () => `cp_session=${signSession(user.id)}`;

  it('serves every endpoint for the repo owner', async () => {
    const endpoints = ['commits-over-time', 'commit-heatmap', 'pr-cycle-time', 'review-turnaround', 'pr-size-distribution', 'pr-status', 'issue-resolution', 'contributors', 'summary'];
    for (const name of endpoints) {
      await request(app).get(`/api/analytics/${name}?repoId=${repo.id}&range=90&tz=UTC`).set('Cookie', cookie()).expect(200);
    }
  });

  it('defaults range to 30', async () => {
    const res = await request(app).get(`/api/analytics/commits-over-time?repoId=${repo.id}`).set('Cookie', cookie()).expect(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(31);
    expect(res.body.data.length).toBeLessThanOrEqual(32);
  });

  it('rejects an invalid range', async () => {
    const res = await request(app).get(`/api/analytics/summary?repoId=${repo.id}&range=45`).set('Cookie', cookie()).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects an invalid time zone', async () => {
    await request(app).get(`/api/analytics/summary?repoId=${repo.id}&tz=Mars/Base`).set('Cookie', cookie()).expect(400);
  });

  it('rejects a malformed repoId', async () => {
    await request(app).get('/api/analytics/summary?repoId=123').set('Cookie', cookie()).expect(400);
  });

  it("returns 404 for another user's repository", async () => {
    const res = await request(app).get(`/api/analytics/summary?repoId=${otherRepo.id}`).set('Cookie', cookie()).expect(404);
    expect(res.body.error.code).toBe('REPO_NOT_FOUND');
    await request(app).get(`/api/repos/${otherRepo.id}`).set('Cookie', cookie()).expect(404);
  });
});
