import mongoose from 'mongoose';

// Note: createdAt/updatedAt here are GitHub's timestamps, so Mongoose `timestamps` is off.
const pullRequestSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true },
  number: { type: Number, required: true },
  title: { type: String, default: '' },
  authorLogin: { type: String, default: null },
  state: { type: String, enum: ['open', 'merged', 'closed'], required: true },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
  mergedAt: { type: Date, default: null },
  closedAt: { type: Date, default: null },
  firstReviewAt: { type: Date, default: null }, // first submitted review by someone other than the author
  reviewCount: { type: Number, default: 0 },
  additions: { type: Number, default: 0 },
  deletions: { type: Number, default: 0 },
  size: { type: Number, default: 0 }, // additions + deletions
  isDraft: { type: Boolean, default: false },
  requestedReviewers: { type: [String], default: [] }, // logins still asked to review (GitHub removes them once they review)
  requestedTeams: { type: [String], default: [] }, // team slugs asked to review
  headRef: { type: String, default: null }, // source branch
  baseRef: { type: String, default: null }, // target branch
});

pullRequestSchema.index({ repoId: 1, number: 1 }, { unique: true });
pullRequestSchema.index({ repoId: 1, createdAt: 1 });
pullRequestSchema.index({ repoId: 1, mergedAt: 1 });
pullRequestSchema.index({ repoId: 1, firstReviewAt: 1 });
pullRequestSchema.index({ repoId: 1, state: 1 });

export const PullRequest = mongoose.model('PullRequest', pullRequestSchema);
