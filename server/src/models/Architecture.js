import mongoose from 'mongoose';

// Generated architecture diagram for a repository (one per repo, replaced when regenerated).
// The nested shapes are produced by architectureService.analyzeArchitecture.
const architectureSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true, unique: true },
  version: { type: Number, required: true },
  ref: { type: String, default: null }, // branch analyzed
  sha: { type: String, default: null }, // tree sha analyzed
  generatedAt: { type: Date, required: true },
  note: { type: String, default: null }, // e.g. why import arrows are missing
  apps: { type: Array, default: [] },
  modules: { type: Array, default: [] },
  externals: { type: Array, default: [] },
  edges: { type: Array, default: [] },
  delivery: { type: Object, default: () => ({ ci: [], deploy: [] }) },
  stats: { type: Object, default: () => ({}) },
});

export const Architecture = mongoose.model('Architecture', architectureSchema);
