import mongoose from 'mongoose';
import { PullRequest } from '../models/PullRequest.js';
import { Review } from '../models/Review.js';
import { Branch } from '../models/Branch.js';
import { Issue } from '../models/Issue.js';
import { DAY_MS, HOUR_MS } from '../utils/dateRange.js';

/*
 * Developer to-do views, built from the last sync:
 *  - Review queue: what needs *your* attention right now.
 *  - Cleanup: merged/stale branches, stale and oversized PRs, long-idle issues.
 */

export const STALE_PR_DAYS = 14;
export const STALE_BRANCH_DAYS = 30;
export const STALE_ISSUE_DAYS = 90;
export const BIG_PR_LINES = 400;
const LIST_LIMIT = 25;

// Order used to sort "your PRs": things that need you first.
const STATUS_ORDER = ['changes-requested', 'approved', 'waiting', 'needs-reviewers', 'draft'];

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const days = (ms) => Math.floor(ms / DAY_MS);

/**
 * Review status of an open PR from its reviews (oldest first):
 * each reviewer's latest decisive review counts (COMMENTED doesn't change a decision; DISMISSED clears it).
 */
export function reviewStatus(pr, reviews) {
  if (pr.isDraft) return { status: 'draft', approvals: 0 };
  const decisions = new Map();
  for (const r of reviews) {
    if (r.reviewerLogin === pr.authorLogin) continue;
    if (r.state === 'APPROVED' || r.state === 'CHANGES_REQUESTED') decisions.set(r.reviewerLogin, r.state);
    else if (r.state === 'DISMISSED') decisions.delete(r.reviewerLogin);
  }
  const states = [...decisions.values()];
  const approvals = states.filter((s) => s === 'APPROVED').length;
  if (states.includes('CHANGES_REQUESTED')) return { status: 'changes-requested', approvals };
  if (approvals > 0) return { status: 'approved', approvals };
  if (pr.requestedReviewers.length > 0 || pr.requestedTeams.length > 0) return { status: 'waiting', approvals };
  return { status: 'needs-reviewers', approvals };
}

async function openPullRequestsWithStatus(repoId, now) {
  const open = await PullRequest.find({ repoId, state: 'open' }).lean();
  const reviews = await Review.find({ repoId, prNumber: { $in: open.map((p) => p.number) } })
    .sort({ submittedAt: 1 })
    .lean();
  const byPr = new Map();
  for (const r of reviews) byPr.set(r.prNumber, [...(byPr.get(r.prNumber) ?? []), r]);

  return open.map((pr) => {
    const prReviews = byPr.get(pr.number) ?? [];
    const { status, approvals } = reviewStatus(
      { ...pr, requestedReviewers: pr.requestedReviewers ?? [], requestedTeams: pr.requestedTeams ?? [] },
      prReviews
    );
    const externalReviews = prReviews.filter((r) => r.reviewerLogin !== pr.authorLogin).length;
    return {
      number: pr.number,
      title: pr.title,
      authorLogin: pr.authorLogin,
      isDraft: Boolean(pr.isDraft),
      status,
      approvals,
      reviewCount: externalReviews,
      requestedReviewers: pr.requestedReviewers ?? [],
      requestedTeams: pr.requestedTeams ?? [],
      size: pr.size,
      headRef: pr.headRef ?? null,
      createdAt: pr.createdAt,
      updatedAt: pr.updatedAt,
      ageDays: days(now - pr.createdAt),
      idleDays: days(now - pr.updatedAt),
      waitingHours: Math.round((now - pr.createdAt) / HOUR_MS),
    };
  });
}

/** What needs the signed-in developer's attention (`login` = their GitHub username). */
export async function reviewQueue({ repoId, login, now = new Date() }) {
  const prs = await openPullRequestsWithStatus(oid(repoId), now);
  const byAge = (a, b) => a.createdAt - b.createdAt;

  const waitingOnYou = prs
    .filter((p) => !p.isDraft && p.authorLogin !== login && p.requestedReviewers.includes(login))
    .sort(byAge);
  const yourPrs = prs
    .filter((p) => p.authorLogin === login)
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || byAge(a, b));
  const needsFirstReview = prs.filter((p) => !p.isDraft && p.reviewCount === 0).sort(byAge);

  return {
    login,
    summary: {
      waitingOnYou: waitingOnYou.length,
      yourOpenPrs: yourPrs.length,
      changesRequested: yourPrs.filter((p) => p.status === 'changes-requested').length,
      readyToMerge: yourPrs.filter((p) => p.status === 'approved').length,
      openPrs: prs.length,
    },
    waitingOnYou,
    yourPrs,
    needsFirstReview: needsFirstReview.slice(0, 10),
  };
}

/** Housekeeping: things that are safe to delete or worth a second look. */
export async function cleanup({ repoId: rawRepoId, now = new Date() }) {
  const repoId = oid(rawRepoId);
  const [branches, openPrs, prsByBranch, staleIssueCount, staleIssues] = await Promise.all([
    Branch.find({ repoId, isDefault: false }).lean(),
    PullRequest.find({ repoId, state: 'open' }, { number: 1, title: 1, authorLogin: 1, isDraft: 1, size: 1, createdAt: 1, updatedAt: 1, headRef: 1 }).lean(),
    // Latest PR per source branch, to show where each branch's work went.
    PullRequest.aggregate([
      { $match: { repoId, headRef: { $ne: null } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$headRef', number: { $first: '$number' }, state: { $first: '$state' } } },
    ]),
    Issue.countDocuments({ repoId, state: 'open', updatedAt: { $lt: new Date(now - STALE_ISSUE_DAYS * DAY_MS) } }),
    Issue.find(
      { repoId, state: 'open', updatedAt: { $lt: new Date(now - STALE_ISSUE_DAYS * DAY_MS) } },
      { number: 1, title: 1, authorLogin: 1, labels: 1, createdAt: 1, updatedAt: 1 }
    )
      .sort({ updatedAt: 1 })
      .limit(LIST_LIMIT)
      .lean(),
  ]);

  const prForBranch = new Map(prsByBranch.map((p) => [p._id, { number: p.number, state: p.state }]));
  const branchInfo = (b) => ({
    name: b.name,
    lastCommitAt: b.lastCommitAt,
    lastCommitAuthor: b.lastCommitAuthor,
    idleDays: b.lastCommitAt ? days(now - b.lastCommitAt) : null,
    ahead: b.ahead,
    behind: b.behind,
    pr: prForBranch.get(b.name) ?? null,
  });
  const oldestFirst = (a, b) => (a.lastCommitAt ?? 0) - (b.lastCommitAt ?? 0);

  // Fully merged = no commits that aren't already on the default branch.
  const mergedBranches = branches.filter((b) => b.ahead === 0).sort(oldestFirst).map(branchInfo);
  const staleBranches = branches
    .filter((b) => b.ahead > 0 && b.lastCommitAt && now - b.lastCommitAt > STALE_BRANCH_DAYS * DAY_MS)
    .sort(oldestFirst)
    .map(branchInfo);

  const prInfo = (p) => ({
    number: p.number,
    title: p.title,
    authorLogin: p.authorLogin,
    isDraft: Boolean(p.isDraft),
    size: p.size,
    ageDays: days(now - p.createdAt),
    idleDays: days(now - p.updatedAt),
  });
  const stalePrs = openPrs
    .filter((p) => now - p.updatedAt > STALE_PR_DAYS * DAY_MS)
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .map(prInfo);
  const bigPrs = openPrs
    .filter((p) => p.size > BIG_PR_LINES)
    .sort((a, b) => b.size - a.size)
    .map(prInfo);

  return {
    thresholds: { stalePrDays: STALE_PR_DAYS, staleBranchDays: STALE_BRANCH_DAYS, staleIssueDays: STALE_ISSUE_DAYS, bigPrLines: BIG_PR_LINES },
    summary: {
      mergedBranches: mergedBranches.length,
      staleBranches: staleBranches.length,
      stalePrs: stalePrs.length,
      bigPrs: bigPrs.length,
      staleIssues: staleIssueCount,
    },
    mergedBranches,
    deleteCommand: mergedBranches.length ? `git push origin --delete ${mergedBranches.map((b) => b.name).join(' ')}` : null,
    staleBranches,
    stalePrs,
    bigPrs,
    staleIssues: staleIssues.map((i) => ({
      number: i.number,
      title: i.title,
      authorLogin: i.authorLogin,
      labels: i.labels,
      ageDays: days(now - i.createdAt),
      idleDays: days(now - i.updatedAt),
    })),
  };
}
