import { useAnalytics } from '../../../api/queries';
import { formatNumber, formatRelative } from '../../../utils/format';
import { ErrorState } from '../../ui/States';
import { AgePill, AllClear, CopyBlock, Panel, Pill, Row, RowList, StatRow, githubUrl } from '../../dev/DevUi';
import { TabSkeleton } from '../TabSkeleton';

/** Housekeeping: things safe to delete or worth a second look. */
export function CleanupTab({ repoId, repo }) {
  const query = useAnalytics('cleanup', repoId, 30);
  if (query.isPending) return <TabSkeleton />;
  if (query.isError) return <ErrorState className="py-16" message={query.error.message} onRetry={query.refetch} />;

  const { thresholds: t, summary, mergedBranches, deleteCommand, staleBranches, stalePrs, bigPrs, staleIssues } = query.data;
  const prLink = (pr) => (pr ? <Pill tone={pr.state === 'merged' ? 'green' : pr.state === 'open' ? 'amber' : 'slate'}>PR #{pr.number} {pr.state}</Pill> : null);

  return (
    <div className="space-y-6">
      <StatRow
        items={[
          { icon: '🧹', label: 'Merged branches', value: summary.mergedBranches, caption: 'safe to delete' },
          { icon: '🕸️', label: 'Stale branches', value: summary.staleBranches, caption: `unmerged, idle ${t.staleBranchDays}+ days` },
          { icon: '⏳', label: 'Stale pull requests', value: summary.stalePrs, caption: `no activity for ${t.stalePrDays}+ days` },
          { icon: '📦', label: 'Oversized PRs', value: summary.bigPrs, caption: `over ${t.bigPrLines} lines` },
        ]}
      />

      <Panel title="Merged branches — safe to delete" subtitle="Every commit on these branches is already on the default branch" count={mergedBranches.length}>
        {mergedBranches.length === 0 ? (
          <AllClear icon="✨" title="No leftover merged branches" />
        ) : (
          <>
            <RowList>
              {mergedBranches.map((b) => (
                <Row key={b.name} avatar={b.lastCommitAuthor} href={githubUrl.branch(repo.fullName, b.name)} title={b.name} meta={`last commit ${formatRelative(b.lastCommitAt)}${b.lastCommitAuthor ? ` by @${b.lastCommitAuthor}` : ''}`}>
                  {prLink(b.pr)}
                  {b.behind > 0 && <Pill>{b.behind} behind</Pill>}
                </Row>
              ))}
            </RowList>
            <div className="mt-4">
              <p className="mb-2 text-sm text-slate-700">Delete them all from your terminal (check release or protected branches first):</p>
              <CopyBlock text={deleteCommand} label="Copy command" />
            </div>
          </>
        )}
      </Panel>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel title="Stale branches with unmerged work" subtitle={`Commits not on the default branch, untouched for ${t.staleBranchDays}+ days`} count={staleBranches.length}>
          {staleBranches.length === 0 ? (
            <AllClear icon="🌿" title="No abandoned work" />
          ) : (
            <RowList>
              {staleBranches.map((b) => (
                <Row key={b.name} avatar={b.lastCommitAuthor} href={githubUrl.branch(repo.fullName, b.name)} title={b.name} meta={`${b.ahead} ahead · ${b.behind} behind`}>
                  {prLink(b.pr)}
                  <AgePill days={b.idleDays} label="idle" />
                </Row>
              ))}
            </RowList>
          )}
        </Panel>

        <Panel title="Stale pull requests" subtitle={`Open PRs with no activity for ${t.stalePrDays}+ days`} count={stalePrs.length}>
          {stalePrs.length === 0 ? (
            <AllClear title="Every open PR is moving" />
          ) : (
            <RowList>
              {stalePrs.map((pr) => (
                <Row key={pr.number} avatar={pr.authorLogin} href={githubUrl.pr(repo.fullName, pr.number)} title={`#${pr.number} ${pr.title}`} meta={`by @${pr.authorLogin} · opened ${pr.ageDays} days ago`}>
                  {pr.isDraft && <Pill>Draft</Pill>}
                  <AgePill days={pr.idleDays} label="idle" />
                </Row>
              ))}
            </RowList>
          )}
        </Panel>

        <Panel title="Oversized pull requests" subtitle={`Open PRs over ${t.bigPrLines} changed lines — consider splitting them`} count={bigPrs.length}>
          {bigPrs.length === 0 ? (
            <AllClear icon="👌" title="All open PRs are a reviewable size" />
          ) : (
            <RowList>
              {bigPrs.map((pr) => (
                <Row key={pr.number} avatar={pr.authorLogin} href={githubUrl.pr(repo.fullName, pr.number)} title={`#${pr.number} ${pr.title}`} meta={`by @${pr.authorLogin}`}>
                  <Pill tone={pr.size > t.bigPrLines * 2.5 ? 'rose' : 'amber'}>{formatNumber(pr.size)} lines</Pill>
                </Row>
              ))}
            </RowList>
          )}
        </Panel>

        <Panel title="Long-idle issues" subtitle={`Open issues without updates for ${t.staleIssueDays}+ days — close or re-triage`} count={summary.staleIssues}>
          {staleIssues.length === 0 ? (
            <AllClear icon="📭" title="No forgotten issues" />
          ) : (
            <RowList>
              {staleIssues.map((issue) => (
                <Row key={issue.number} avatar={issue.authorLogin} href={githubUrl.issue(repo.fullName, issue.number)} title={`#${issue.number} ${issue.title}`} meta={issue.labels.length ? issue.labels.join(' · ') : 'no labels'}>
                  <AgePill days={issue.idleDays} label="idle" />
                </Row>
              ))}
            </RowList>
          )}
        </Panel>
      </div>

      <p className="text-xs text-slate-600">Branch data covers the 100 most recently updated branches at the last sync.</p>
    </div>
  );
}
