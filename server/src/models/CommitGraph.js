import mongoose from 'mongoose';

// Recent commits across the most active branches, with parent links, for drawing a commit graph.
// Stored as one snapshot document per repo (replaced on every sync).
const graphCommitSchema = new mongoose.Schema(
  {
    oid: { type: String, required: true },
    parents: { type: [String], default: [] },
    message: { type: String, default: '' },
    authorLogin: { type: String, default: null },
    authorName: { type: String, default: null },
    committedAt: { type: Date, required: true },
  },
  { _id: false }
);

const commitGraphSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true, unique: true },
  defaultBranch: { type: String, default: null },
  heads: { type: [{ _id: false, name: String, oid: String }], default: [] },
  commits: { type: [graphCommitSchema], default: [] },
  syncedAt: { type: Date, required: true },
});

export const CommitGraph = mongoose.model('CommitGraph', commitGraphSchema);
