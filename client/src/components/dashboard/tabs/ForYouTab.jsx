import { useAnalytics } from '../../../api/queries';
import { formatNumber } from '../../../utils/format';
import { TabSkeleton } from '../TabSkeleton';
import { ErrorState } from '../../ui/States';
import { AgePill, AllClear, Panel, Pill, Row, RowList, StatRow, githubUrl } from '../../dev/DevUi';

const STATUS = {
  'changes-requested': { label: 'Changes requested', tone: 'rose' },
  approved: { label: 'Approved — ready to merge', tone: 'green' },
  waiting: { label: 'Waiting for review', tone: 'amber' },
  'needs-reviewers': { label: 'No reviewers yet', tone: 'slate' },
  draft: { label: 'Draft', tone: 'slate' },
};

const sizeLabel = (size) => `${formatNumber(size)} lines`;

/** Personal review queue: what needs the signed-in developer right now. */
export function ForYouTab({ repoId, repo }) {
  const query = useAnalytics('review-queue', repoId, 30);
  if (query.isPending) return <TabSkeleton />;
  if (query.isError) return <ErrorState className="py-16" message={query.error.message} onRetry={query.refetch} />;

  const { login, summary, waitingOnYou, yourPrs, needsFirstReview } = query.data;
  return (
    <div className="space-y-6">
      <StatRow
        items={[
          { icon: '👀', label: 'Waiting on your review', value: summary.waitingOnYou, highlight: summary.waitingOnYou > 0 },
          { icon: '📝', label: 'Your open PRs', value: summary.yourOpenPrs },
          { icon: '🔁', label: 'Changes requested', value: summary.changesRequested, highlight: summary.changesRequested > 0 },
          { icon: '✅', label: 'Ready to merge', value: summary.readyToMerge },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel title="Waiting on your review" subtitle={`Open PRs where @${login} is a requested reviewer, oldest first`} count={waitingOnYou.length}>
          {waitingOnYou.length === 0 ? (
            <AllClear title="Review inbox zero" message="Nobody is waiting on you right now." />
          ) : (
            <RowList>
              {waitingOnYou.map((pr) => (
                <Row key={pr.number} avatar={pr.authorLogin} href={githubUrl.pr(repo.fullName, pr.number)} title={`#${pr.number} ${pr.title}`} meta={`by @${pr.authorLogin} · ${sizeLabel(pr.size)}`}>
                  <AgePill days={pr.ageDays} />
                </Row>
              ))}
            </RowList>
          )}
        </Panel>

        <Panel title="Your pull requests" subtitle="What each of your open PRs needs next" count={yourPrs.length}>
          {yourPrs.length === 0 ? (
            <AllClear icon="🌱" title="No open pull requests" message={`@${login} has nothing open in this repository.`} />
          ) : (
            <RowList>
              {yourPrs.map((pr) => {
                const status = STATUS[pr.status];
                const reviewers = [...pr.requestedReviewers.map((r) => `@${r}`), ...pr.requestedTeams.map((t) => `team ${t}`)];
                return (
                  <Row
                    key={pr.number}
                    href={githubUrl.pr(repo.fullName, pr.number)}
                    title={`#${pr.number} ${pr.title}`}
                    meta={`${sizeLabel(pr.size)} · ${pr.approvals} approval${pr.approvals === 1 ? '' : 's'}${reviewers.length ? ` · waiting on ${reviewers.join(', ')}` : ''}`}
                  >
                    <Pill tone={status.tone}>{status.label}</Pill>
                    <AgePill days={pr.idleDays} label="idle" />
                  </Row>
                );
              })}
            </RowList>
          )}
        </Panel>
      </div>

      <Panel title="Waiting longest for a first review" subtitle="Team-wide: open, non-draft PRs nobody has reviewed yet" count={needsFirstReview.length}>
        {needsFirstReview.length === 0 ? (
          <AllClear title="Every open PR has had a review" />
        ) : (
          <RowList>
            {needsFirstReview.map((pr) => (
              <Row
                key={pr.number}
                avatar={pr.authorLogin}
                href={githubUrl.pr(repo.fullName, pr.number)}
                title={`#${pr.number} ${pr.title}`}
                meta={`by @${pr.authorLogin} · ${pr.requestedReviewers.length ? `requested: ${pr.requestedReviewers.map((r) => `@${r}`).join(', ')}` : 'no reviewers requested'}`}
              >
                <Pill>{sizeLabel(pr.size)}</Pill>
                <AgePill days={pr.ageDays} label="waiting" />
              </Row>
            ))}
          </RowList>
        )}
      </Panel>

      <p className="text-xs text-slate-600">Based on the last sync. Click Sync to refresh review requests.</p>
    </div>
  );
}
