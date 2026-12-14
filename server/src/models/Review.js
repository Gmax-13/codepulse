import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true },
  githubReviewId: { type: Number, required: true },
  prNumber: { type: Number, required: true },
  reviewerLogin: { type: String, default: null },
  state: { type: String, required: true }, // APPROVED | CHANGES_REQUESTED | COMMENTED | DISMISSED
  submittedAt: { type: Date, required: true },
});

reviewSchema.index({ repoId: 1, githubReviewId: 1 }, { unique: true });
reviewSchema.index({ repoId: 1, prNumber: 1 });
reviewSchema.index({ repoId: 1, submittedAt: 1 });

export const Review = mongoose.model('Review', reviewSchema);
