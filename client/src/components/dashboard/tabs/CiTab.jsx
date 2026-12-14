import { useAnalytics } from '../../../api/queries';
import { colors } from '../../../theme/palette';
import { formatDuration, formatNumber, formatPercent } from '../../../utils/format';
import { CiHealthChart } from '../../charts/CiHealthChart';
import { WorkflowGraphCard } from '../../charts/WorkflowGraphCard';
import { ReleasesChart } from '../../charts/ReleasesChart';
import { CiJobsCard } from '../../charts/CiJobsCard';
import { KpiCard } from '../KpiCard';

export function CiTab({ repoId, range }) {
  const health = useAnalytics('ci-health', repoId, range);
  const graphs = useAnalytics('workflow-graphs', repoId, range);
  const releases = useAnalytics('releases', repoId, range);
  const jobs = useAnalytics('ci-jobs', repoId, range);

  const summary = health.data?.summary;
  const trend = (health.data?.trend ?? []).map((w) => ({ ...w, runs: w.passed + w.failed + w.other }));
  const shared = { isLoading: health.isPending, isDimmed: health.isPlaceholderData };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard {...shared} label="CI runs" value={formatNumber(summary?.runs)} caption="Completed workflow runs" series={trend} seriesKey="runs" seriesName="Runs" color={colors.primary} />
        <KpiCard
          {...shared}
          label="Pass rate"
          value={formatPercent(summary?.passRate)}
          caption="Passed ÷ (passed + failed)"
          series={trend}
          seriesKey="passRate"
          seriesName="Pass rate"
          color={colors.positive}
          valueFormatter={formatPercent}
        />
        <KpiCard {...shared} label="Avg run time" value={formatDuration(summary?.avgDurationSec)} caption={`p90 ${formatDuration(summary?.p90DurationSec)}`} />
        <KpiCard
          isLoading={releases.isPending}
          isDimmed={releases.isPlaceholderData}
          label="Releases"
          value={formatNumber(releases.data?.summary.count)}
          caption={
            releases.data?.summary.avgDaysBetween != null
              ? `Every ${releases.data.summary.avgDaysBetween} days on average`
              : 'Published GitHub releases'
          }
        />
      </div>
      <div className="grid grid-cols-1 gap-6">
        <CiHealthChart query={health} />
        <CiJobsCard query={jobs} />
        <WorkflowGraphCard graphQuery={graphs} healthQuery={health} />
        <ReleasesChart query={releases} range={range} />
      </div>
    </div>
  );
}
