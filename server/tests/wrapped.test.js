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
import { Review } from '../src/models/Review.js';
import { Issue } from '../src/models/Issue.js';
import { WorkflowRun } from '../src/models/WorkflowRun.js';
import { Release } from '../src/models/Release.js';
import { languageOf, longestStreak, personalityOf, wrapped } from '../src/services/wrappedService.js';
import { startOfYearInTz, yearInTz } from '../src/utils/dateRange.js';

const NOW = new Date('2026-06-15T12:00:00Z');
const d = (iso) => new Date(iso);

describe('year boundaries', () => {
  it('finds the start of the year in a time zone', () => {
    expect(startOfYearInTz(2026, 'UTC')).toEqual(d('2026-01-01T00:00:00Z'));
    expect(startOfYearInTz(2026, 'Asia/Kolkata')).toEqual(d('2025-12-31T18:30:00Z'));
    expect(startOfYearInTz(2026, 'America/New_York')).toEqual(d('2026-01-01T05:00:00Z'));
    expect(yearInTz(d('2025-12-31T20:00:00Z'), 'Asia/Kolkata')).toBe(2026);
    expect(yearInTz(d('2025-12-31T20:00:00Z'), 'UTC')).toBe(2025);
  });
});

describe('helpers', () => {
  it('longestStreak finds the longest run of consecutive days', () => {
    expect(longestStreak(['2026-01-04', '2026-01-01', '2026-01-02', '2026-01-02'])).toEqual({ days: 2, start: '2026-01-01', end: '2026-01-02' });
    expect(longestStreak(['2026-01-31', '2026-02-01', '2026-02-02'])).toEqual({ days: 3, start: '2026-01-31', end: '2026-02-02' });
    expect(longestStreak(['2026-03-01'])).toEqual({ days: 1, start: '2026-03-01', end: '2026-03-01' });
    expect(longestStreak([])).toBeNull();
  });

  it('personalityOf applies the rules in order', () => {
    const hours = (spec) => {
      const counts = Array(24).fill(0);
      for (const [h, n] of Object.entries(spec)) counts[h] = n;
      return counts;
    };
    const weekdays = (weekend) => [10, 0, 0, 0, 0, weekend, 0];
    expect(personalityOf(hours({ 23: 5, 1: 5, 10: 10 }), weekdays(0)).type).toBe('night-owl');
    expect(personalityOf(hours({ 6: 5, 7: 5, 10: 10 }), weekdays(0)).type).toBe('early-bird');
    expect(personalityOf(hours({ 10: 10, 14: 10 }), weekdays(0)).type).toBe('nine-to-five');
    expect(personalityOf(hours({ 10: 10, 23: 10 }), weekdays(10)).type).toBe('weekend-warrior');
    expect(personalityOf(hours({ 10: 6, 19: 6, 20: 8 }), weekdays(0)).type).toBe('steady');
    expect(personalityOf(hours({ 10: 6, 19: 6, 20: 8 }), weekdays(0)).peakHour).toBe(20);
    expect(personalityOf(hours({ 10: 3 }), weekdays(0))).toBeNull(); // too few commits
  });

  it('languageOf maps extensions and well-known file names', () => {
    expect(languageOf('src/App.tsx')).toBe('TypeScript');
    expect(languageOf('api/main.py')).toBe('Python');
    expect(languageOf('Dockerfile')).toBe('Docker');
    expect(languageOf('LICENSE')).toBeNull();
    expect(languageOf('.eslintrc')).toBeNull();
  });
});

describe('wrapped', () => {
  let user;
  let repo;

  beforeAll(async () => {
    await startTestDB();
    user = await User.create({ githubId: 1, username: 'alice', accessToken: encrypt('t') });
    repo = await Repo.create({ userId: user._id, githubRepoId: 1, fullName: 'acme/web', owner: 'acme', name: 'web' });
    const repoId = repo._id;

    const commit = (sha, authorLogin, iso, files) => ({ repoId, sha, authorLogin, date: d(iso), additions: 10, deletions: 2, files });
    await Commit.insertMany([
      commit('c1', 'alice', '2026-01-05T23:30:00Z', [{ path: 'src/app.ts' }, { path: 'package-lock.json' }]),
      commit('c2', 'alice', '2026-01-06T23:10:00Z', [{ path: 'src/app.ts' }, { path: 'src/util.py' }]),
      commit('c3', 'alice', '2026-01-07T22:15:00Z', [{ path: 'src/app.ts' }]),
      commit('c4', 'bob', '2026-03-10T10:00:00Z', [{ path: 'README.md' }]),
      commit('c5', 'bob', '2026-03-10T11:00:00Z'),
      commit('c6', 'alice', '2025-12-31T10:00:00Z', [{ path: 'src/app.ts' }]), // last year
    ]);

    const pr = (number, authorLogin, fields) => ({ repoId, number, title: `PR ${number}`, authorLogin, state: 'merged', updatedAt: fields.createdAt, ...fields });
    await PullRequest.insertMany([
      pr(1, 'alice', { createdAt: d('2026-01-05T00:00:00Z'), mergedAt: d('2026-01-05T10:00:00Z'), size: 40 }),
      pr(2, 'bob', { createdAt: d('2026-03-01T00:00:00Z'), mergedAt: d('2026-03-03T00:00:00Z'), size: 500 }),
      pr(3, 'alice', { state: 'open', createdAt: d('2026-04-01T00:00:00Z'), size: 5 }),
      pr(4, 'alice', { createdAt: d('2025-12-20T00:00:00Z'), mergedAt: d('2026-01-02T00:00:00Z'), size: 10 }), // opened last year, merged this year
    ]);

    const review = (id, prNumber, reviewerLogin, iso) => ({ repoId, githubReviewId: id, prNumber, reviewerLogin, state: 'COMMENTED', submittedAt: d(iso) });
    await Review.insertMany([
      review(1, 1, 'bob', '2026-01-05T02:00:00Z'),
      review(2, 1, 'carol', '2026-01-05T05:00:00Z'),
      review(3, 1, 'alice', '2026-01-05T06:00:00Z'), // author replying on own PR: not a review
      review(4, 2, 'alice', '2026-03-02T00:00:00Z'),
      review(5, 2, 'bob', '2026-03-02T01:00:00Z'), // author replying on own PR
      review(6, 2, 'carol', '2026-03-02T02:00:00Z'),
    ]);

    await Issue.insertMany([
      { repoId, number: 1, authorLogin: 'alice', state: 'closed', createdAt: d('2026-02-01T00:00:00Z'), updatedAt: d('2026-02-05T00:00:00Z'), closedAt: d('2026-02-05T00:00:00Z') },
      { repoId, number: 2, authorLogin: 'bob', state: 'open', createdAt: d('2026-03-01T00:00:00Z'), updatedAt: d('2026-03-01T00:00:00Z') },
      { repoId, number: 3, authorLogin: 'bob', state: 'closed', createdAt: d('2025-11-01T00:00:00Z'), updatedAt: d('2026-01-10T00:00:00Z'), closedAt: d('2026-01-10T00:00:00Z') },
    ]);

    const run = (id, conclusion, iso, durationSec) => ({
      repoId, githubRunId: id, workflowId: 1, workflowName: 'CI', status: 'completed', conclusion,
      createdAt: d(iso), updatedAt: d(iso), runStartedAt: d(iso), durationSec,
    });
    await WorkflowRun.insertMany([
      run(1, 'success', '2026-02-01T00:00:00Z', 600),
      run(2, 'failure', '2026-02-02T00:00:00Z', 1200),
      run(3, 'cancelled', '2026-02-03T00:00:00Z', 60),
      run(4, 'success', '2025-12-01T00:00:00Z', 9999), // last year
    ]);

    await Release.insertMany([
      { repoId, githubReleaseId: 1, tagName: 'v1.0.0', publishedAt: d('2026-02-01T00:00:00Z') },
      { repoId, githubReleaseId: 2, tagName: 'v1.1.0', publishedAt: d('2026-05-01T00:00:00Z') },
      { repoId, githubReleaseId: 3, tagName: 'v0.9.0', publishedAt: d('2025-12-01T00:00:00Z') },
    ]);
  });

  afterAll(stopTestDB);

  it('summarises the whole repo for the year to date', async () => {
    const w = await wrapped({ repoId: repo._id, tz: 'UTC', now: NOW });

    expect(w.year).toBe(2026);
    expect(w.scope).toBe('repo');
    expect(w.commits).toEqual({ total: 5, additions: 50, deletions: 10, activeDays: 4, perWorkingDay: 0 }); // 5 / 118 weekdays
    expect(w.busiestDay).toEqual({ date: '2026-03-10', count: 2 });
    expect(w.streak).toEqual({ days: 3, start: '2026-01-05', end: '2026-01-07' });
    expect(w.months.map((m) => m.commits)).toEqual([3, 0, 2, 0, 0, 0]); // Jan–Jun
    expect(w.busiestMonth).toEqual({ month: '2026-01', commits: 3 });
    expect(w.personality).toBeNull(); // fewer than 10 commits

    expect(w.topFiles).toEqual([
      { path: 'src/app.ts', commits: 3 },
      { path: 'README.md', commits: 1 },
      { path: 'src/util.py', commits: 1 },
    ]);
    expect(w.languages[0]).toEqual({ name: 'TypeScript', pct: 60 });
    expect(w.languages.slice(1)).toEqual(expect.arrayContaining([{ name: 'Python', pct: 20 }, { name: 'Markdown', pct: 20 }]));

    expect(w.pullRequests).toEqual({
      opened: 3,
      merged: 3,
      avgCycleHours: 123.3, // (10 + 48 + 312) / 3
      fastest: { number: 1, title: 'PR 1', hours: 10 },
      biggest: { number: 2, title: 'PR 2', size: 500 },
    });
    expect(w.reviews).toEqual({
      given: 4,
      received: null,
      topReviewers: [
        { login: 'carol', count: 2 },
        { login: 'alice', count: 1 },
        { login: 'bob', count: 1 },
      ],
    });
    expect(w.collaborators).toEqual({
      kind: 'most-active',
      people: [
        { login: 'alice', count: 5 }, // 3 commits + 2 merged PRs
        { login: 'bob', count: 3 },
      ],
    });
    expect(w.issues).toEqual({ opened: 2, closed: 2 });
    expect(w.ci).toEqual({ runs: 3, passRate: 50, totalHours: 0.5 });
    expect(w.releases).toEqual({ count: 2, first: 'v1.0.0', latest: 'v1.1.0' });
  });

  it('filters everything to one person for "just me"', async () => {
    const w = await wrapped({ repoId: repo._id, tz: 'UTC', login: 'alice', now: NOW });

    expect(w.scope).toBe('me');
    expect(w.commits.total).toBe(3);
    expect(w.streak.days).toBe(3);
    expect(w.pullRequests).toMatchObject({ opened: 2, merged: 2, avgCycleHours: 161, biggest: { number: 1, size: 40 } });
    expect(w.reviews).toEqual({ given: 1, received: 2, topReviewers: [] });
    expect(w.collaborators).toEqual({
      kind: 'reviewers-of-you',
      people: [
        { login: 'bob', count: 1 },
        { login: 'carol', count: 1 },
      ],
    });
    expect(w.issues).toEqual({ opened: 1, closed: 1 });
    expect(w.ci).toBeNull(); // CI runs aren't attributed to people
    expect(w.releases).toBeNull();
  });

  it('buckets days in the viewer time zone', async () => {
    // In IST (UTC+5:30) the three late-evening January commits fall on Jan 6, 7 and 8.
    const w = await wrapped({ repoId: repo._id, tz: 'Asia/Kolkata', now: NOW });
    expect(w.streak).toEqual({ days: 3, start: '2026-01-06', end: '2026-01-08' });
  });

  it('is served over HTTP with scope validation', async () => {
    const app = createApp();
    const cookie = `cp_session=${signSession(user.id)}`;
    const me = await request(app).get(`/api/analytics/wrapped?repoId=${repo.id}&scope=me&tz=UTC`).set('Cookie', cookie).expect(200);
    expect(me.body).toMatchObject({ scope: 'me', login: 'alice' });
    await request(app).get(`/api/analytics/wrapped?repoId=${repo.id}`).set('Cookie', cookie).expect(200);
    await request(app).get(`/api/analytics/wrapped?repoId=${repo.id}&scope=everyone`).set('Cookie', cookie).expect(400);
  });
});
