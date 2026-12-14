import { useAnalytics } from '../../../api/queries';
import { HotspotsChart } from '../../charts/HotspotsChart';
import { BranchesChart } from '../../charts/BranchesChart';
import { CommitGraphCard } from '../../charts/CommitGraphCard';
import { CouplingCard } from '../../charts/CouplingCard';

export function CodeTab({ repoId, range }) {
  const hotspots = useAnalytics('hotspots', repoId, range);
  const coupling = useAnalytics('change-coupling', repoId, range);
  // Branches and the commit graph are snapshots from the last sync; the range doesn't apply.
  const branches = useAnalytics('branches', repoId, 30);
  const graph = useAnalytics('commit-graph', repoId, 30);

  return (
    <div className="grid grid-cols-1 gap-6">
      <HotspotsChart query={hotspots} />
      <CouplingCard query={coupling} />
      <BranchesChart query={branches} />
      <CommitGraphCard query={graph} />
    </div>
  );
}
