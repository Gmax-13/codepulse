import { parse } from 'yaml';

/**
 * Extracts the job graph from a GitHub Actions workflow file.
 * Returns { jobs: [{ id, name, needs: [] }], parseError }.
 * Display names containing expressions (`${{ … }}`) fall back to the job id.
 */
export function parseWorkflowJobs(yamlText) {
  if (!yamlText) return { jobs: [], parseError: 'Workflow file could not be read' };

  let doc;
  try {
    doc = parse(yamlText);
  } catch (err) {
    return { jobs: [], parseError: `Invalid YAML: ${err.message.split('\n')[0]}` };
  }

  const jobsNode = doc?.jobs;
  if (!jobsNode || typeof jobsNode !== 'object') return { jobs: [], parseError: 'No jobs found' };

  const ids = new Set(Object.keys(jobsNode));
  const jobs = Object.entries(jobsNode).map(([id, def]) => {
    const rawName = typeof def?.name === 'string' ? def.name.trim() : '';
    const rawNeeds = def?.needs == null ? [] : Array.isArray(def.needs) ? def.needs : [def.needs];
    return {
      id,
      name: rawName && !rawName.includes('${{') ? rawName : id,
      needs: rawNeeds.map(String).filter((n) => ids.has(n)), // ignore references to unknown jobs
    };
  });
  return { jobs, parseError: null };
}

/**
 * Does a job name reported by the Actions API belong to this job definition?
 * Matrix jobs are reported as "name (a, b)", and reusable-workflow jobs as "name / inner".
 */
export function jobNameMatches(reportedName, job) {
  return [job.name, job.id].some(
    (base) => reportedName === base || reportedName.startsWith(`${base} (`) || reportedName.startsWith(`${base} / `)
  );
}
