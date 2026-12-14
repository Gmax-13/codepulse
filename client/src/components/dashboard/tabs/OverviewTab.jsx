import { useAnalytics } from '../../../api/queries';
import { colors } from '../../../theme/palette';
import { formatHours, formatNumber } from '../../../utils/format';
import { CommitsChart } from '../../charts/CommitsChart';
import { CommitHeatmap } from '../../charts/CommitHeatmap';
import { PrStatusChart } from '../../charts/PrStatusChart';
import { IssuesChart } from '../../charts/IssuesChart';
import { ContributorsChart } from '../../charts/ContributorsChart';
import { ErrorState } from '../../ui/States';
import { KpiCard } from '../KpiCard';
import { rangeLabel } from '../RangeFilter';

function KpiRow({ query, range }) {
  const totals = query.data?.totals;
  const shared = { isLoading: query.isPending, isDimmed: query.isPlaceholderData, series: query.data?.series ?? [] };
  const period = range === 365 ? 'Last year' : `Last ${range} days`;

  if (query.isError) {
    return <ErrorState className="rounded-xl border border-slate-200 bg-white py-8" message={query.error.message} onRetry={query.refetch} />;
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label={`Key numbers, ${rangeLabel(range)}`}>
      <KpiCard {...shared} label="Commits" value={formatNumber(totals?.commits)} caption={period} seriesKey="commits" seriesName="Commits" color={colors.primary} />
      <KpiCard {...shared} label="PRs merged" value={formatNumber(totals?.prsMerged)} caption={period} seriesKey="prsMerged" seriesName="Merged" color={colors.primary} />
      <KpiCard
        {...shared}
        label="Avg PR cycle time"
        value={formatHours(totals?.avgCycleTimeHours)}
        caption="Opened → merged"
        seriesKey="avgCycleTimeHours"
        seriesName="Avg cycle time"
        color={colors.primary}
        valueFormatter={formatHours}
      />
      <KpiCard {...shared} label="Open issues" value={formatNumber(totals?.openIssues)} caption="Right now · trend: opened per week" seriesKey="issuesOpened" seriesName="Opened" color={colors.accent} />
    </div>
  );
}

export function OverviewTab({ repoId, range }) {
  const summary = useAnalytics('summary', repoId, range);
  const commits = useAnalytics('commits-over-time', repoId, range);
  const heatmap = useAnalytics('commit-heatmap', repoId, range);
  const status = useAnalytics('pr-status', repoId, range);
  const issues = useAnalytics('issue-resolution', repoId, range);
  const people = useAnalytics('contributors', repoId, range);

  return (
    <div className="space-y-6">
      <KpiRow query={summary} range={range} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <CommitsChart query={commits} className="lg:col-span-8" />
        <PrStatusChart query={status} className="lg:col-span-4" />
        <CommitHeatmap query={heatmap} className="lg:col-span-12" />
        <IssuesChart query={issues} className="lg:col-span-7" />
        <ContributorsChart query={people} className="lg:col-span-5" />
      </div>
    </div>
  );
}
