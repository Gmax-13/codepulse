import mongoose from 'mongoose';

const releaseSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true },
  githubReleaseId: { type: Number, required: true },
  tagName: { type: String, required: true },
  name: { type: String, default: null },
  isPrerelease: { type: Boolean, default: false },
  publishedAt: { type: Date, required: true },
});

releaseSchema.index({ repoId: 1, githubReleaseId: 1 }, { unique: true });
releaseSchema.index({ repoId: 1, publishedAt: 1 });

export const Release = mongoose.model('Release', releaseSchema);
