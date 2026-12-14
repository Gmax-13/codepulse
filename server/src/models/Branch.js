import mongoose from 'mongoose';

// Snapshot of a branch at the last sync, compared with the default branch.
const branchSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true },
  name: { type: String, required: true },
  isDefault: { type: Boolean, default: false },
  headSha: { type: String, required: true },
  lastCommitAt: { type: Date, default: null },
  lastCommitAuthor: { type: String, default: null },
  ahead: { type: Number, default: null }, // commits on this branch that are not on the default branch
  behind: { type: Number, default: null }, // commits on the default branch that are not on this branch
  syncedAt: { type: Date, required: true },
});

branchSchema.index({ repoId: 1, name: 1 }, { unique: true });

export const Branch = mongoose.model('Branch', branchSchema);
