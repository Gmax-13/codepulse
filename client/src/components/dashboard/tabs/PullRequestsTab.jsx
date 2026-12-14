import { useAnalytics } from '../../../api/queries';
import { PrFlowChart } from '../../charts/PrFlowChart';
import { CycleTimeChart } from '../../charts/CycleTimeChart';
import { PrSizeChart } from '../../charts/PrSizeChart';
import { SizeVsCycleChart } from '../../charts/SizeVsCycleChart';

export function PullRequestsTab({ repoId, range }) {
  const flow = useAnalytics('pr-flow', repoId, range);
  const cycle = useAnalytics('pr-cycle-time', repoId, range);
  const review = useAnalytics('review-turnaround', repoId, range);
  const sizes = useAnalytics('pr-size-distribution', repoId, range);
  const scatter = useAnalytics('pr-size-vs-cycle', repoId, range);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <PrFlowChart query={flow} className="lg:col-span-12" />
      <CycleTimeChart cycleQuery={cycle} reviewQuery={review} className="lg:col-span-8" />
      <PrSizeChart query={sizes} className="lg:col-span-4" />
      <SizeVsCycleChart query={scatter} className="lg:col-span-12" />
    </div>
  );
}
