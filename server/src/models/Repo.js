import mongoose from 'mongoose';

export const SYNC_STATUSES = ['idle', 'syncing', 'completed', 'failed'];

const repoSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    githubRepoId: { type: Number, required: true }, // stable across renames
    fullName: { type: String, required: true }, // "owner/name"
    owner: { type: String, required: true },
    name: { type: String, required: true },
    isPrivate: { type: Boolean, default: false },
    syncStatus: { type: String, enum: SYNC_STATUSES, default: 'idle' },
    syncStartedAt: { type: Date, default: null },
    lastSyncedAt: { type: Date, default: null }, // last *successful* sync
    syncWindowDays: { type: Number, default: null }, // history window of that sync (a larger window forces a full sync)
    lastSyncError: { type: String, default: null },
  },
  { timestamps: true }
);

// One record per GitHub repository per user.
repoSchema.index({ userId: 1, githubRepoId: 1 }, { unique: true });

repoSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

export const Repo = mongoose.model('Repo', repoSchema);
