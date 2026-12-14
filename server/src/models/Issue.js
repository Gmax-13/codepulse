import mongoose from 'mongoose';

// Only true issues are stored — pull requests (which GitHub's issues API also returns) are filtered out during sync.
const issueSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true },
  number: { type: Number, required: true },
  title: { type: String, default: '' },
  authorLogin: { type: String, default: null },
  state: { type: String, enum: ['open', 'closed'], required: true },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
  closedAt: { type: Date, default: null },
  labels: { type: [String], default: [] },
});

issueSchema.index({ repoId: 1, number: 1 }, { unique: true });
issueSchema.index({ repoId: 1, createdAt: 1 });
issueSchema.index({ repoId: 1, closedAt: 1 });

export const Issue = mongoose.model('Issue', issueSchema);
