import mongoose from 'mongoose';

const fileChangeSchema = new mongoose.Schema(
  {
    path: { type: String, required: true },
    additions: { type: Number, default: 0 },
    deletions: { type: Number, default: 0 },
  },
  { _id: false }
);

const commitSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true },
  sha: { type: String, required: true },
  authorLogin: { type: String, default: null }, // GitHub login (null if email isn't linked to an account)
  authorName: { type: String, default: null }, // git author display name
  date: { type: Date, required: true }, // author date, UTC
  additions: { type: Number, default: 0 },
  deletions: { type: Number, default: 0 },
  // Files touched (GitHub returns at most 300 per commit). No default: a missing field
  // marks commits synced before file tracking existed, so the next sync backfills them.
  files: { type: [fileChangeSchema], default: undefined },
});

commitSchema.index({ repoId: 1, sha: 1 }, { unique: true });
commitSchema.index({ repoId: 1, date: 1 });

export const Commit = mongoose.model('Commit', commitSchema);
