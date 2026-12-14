import mongoose from 'mongoose';

// A workflow definition parsed from .github/workflows/*.yml (a snapshot refreshed on every sync).
const jobDefinitionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true }, // key under `jobs:`
    name: { type: String, required: true }, // display name (`name:` or the id)
    needs: { type: [String], default: [] }, // ids of jobs this job waits for
  },
  { _id: false }
);

const workflowSchema = new mongoose.Schema({
  repoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repo', required: true },
  githubWorkflowId: { type: Number, required: true },
  name: { type: String, required: true },
  path: { type: String, required: true },
  state: { type: String, default: 'active' },
  jobs: { type: [jobDefinitionSchema], default: [] },
  parseError: { type: String, default: null },
  syncedAt: { type: Date, required: true },
});

workflowSchema.index({ repoId: 1, githubWorkflowId: 1 }, { unique: true });

export const Workflow = mongoose.model('Workflow', workflowSchema);
