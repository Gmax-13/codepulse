import mongoose from 'mongoose';

// One job inside a workflow run (matrix jobs appear once per matrix entry, e.g. "test (18.x)").
const workflowJobSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true },
  githubJobId: { type: Number, required: true },
  runId: { type: Number, required: true },
  workflowId: { type: Number, required: true },
  name: { type: String, required: true },
  conclusion: { type: String, default: null },
  startedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  durationSec: { type: Number, default: null },
  runAttempt: { type: Number, default: 1 },
  headSha: { type: String, default: null },
});

workflowJobSchema.index({ repoId: 1, githubJobId: 1 }, { unique: true });
workflowJobSchema.index({ repoId: 1, workflowId: 1, startedAt: 1 });
workflowJobSchema.index({ repoId: 1, headSha: 1 });

export const WorkflowJob = mongoose.model('WorkflowJob', workflowJobSchema);
