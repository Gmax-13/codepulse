import mongoose from 'mongoose';

// Snapshot of the default branch's file tree (paths + sizes), refreshed on every sync.
// One document per repo; capped at MAX_TREE_FILES entries (GitHub itself truncates very large trees).
const treeFileSchema = new mongoose.Schema(
  {
    path: { type: String, required: true },
    size: { type: Number, default: 0 }, // bytes
  },
  { _id: false }
);

const repoTreeSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true, unique: true },
  ref: { type: String, required: true },
  sha: { type: String, default: null },
  truncated: { type: Boolean, default: false },
  files: { type: [treeFileSchema], default: [] },
  syncedAt: { type: Date, required: true },
});

export const RepoTree = mongoose.model('RepoTree', repoTreeSchema);
