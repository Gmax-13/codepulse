import mongoose from 'mongoose';

// One GitHub Actions workflow run.
const workflowRunSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true },
  githubRunId: { type: Number, required: true },
  workflowId: { type: Number, required: true },
  workflowName: { type: String, default: '' },
  event: { type: String, default: null }, // push, pull_request, schedule, …
  branch: { type: String, default: null },
  status: { type: String, required: true }, // queued | in_progress | completed
  conclusion: { type: String, default: null }, // success | failure | cancelled | skipped | timed_out | …
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
  runStartedAt: { type: Date, default: null },
  durationSec: { type: Number, default: null }, // completed runs only
  headSha: { type: String, default: null }, // commit the run tested
  runAttempt: { type: Number, default: 1 }, // re-runs of the same run increase this
  jobsSynced: { type: Boolean, default: false },
  jobsVersion: { type: Number, default: 0 }, // how the jobs were fetched (2 = every attempt, needed for flaky detection)
  jobsAttempt: { type: Number, default: null }, // runAttempt when jobs were last fetched
});

workflowRunSchema.index({ repoId: 1, githubRunId: 1 }, { unique: true });
workflowRunSchema.index({ repoId: 1, createdAt: 1 });
workflowRunSchema.index({ repoId: 1, workflowId: 1, createdAt: -1 });

export const WorkflowRun = mongoose.model('WorkflowRun', workflowRunSchema);
