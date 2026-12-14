import { Suspense, lazy, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useRepo, useSyncRepo } from '../api/queries';
import { TIME_ZONE, formatRelative } from '../utils/format';
import { RANGES, RangeFilter } from '../components/dashboard/RangeFilter';
import { ExportMenu } from '../components/dashboard/ExportMenu';
import { Tabs } from '../components/dashboard/Tabs';
import { TabSkeleton } from '../components/dashboard/TabSkeleton';

// Each tab is its own chunk, loaded when first opened.
const named = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));
const OverviewTab = named(() => import('../components/dashboard/tabs/OverviewTab'), 'OverviewTab');
const ForYouTab = named(() => import('../components/dashboard/tabs/ForYouTab'), 'ForYouTab');
const PullRequestsTab = named(() => import('../components/dashboard/tabs/PullRequestsTab'), 'PullRequestsTab');
const CiTab = named(() => import('../components/dashboard/tabs/CiTab'), 'CiTab');
const CodeTab = named(() => import('../components/dashboard/tabs/CodeTab'), 'CodeTab');
const StructureTab = named(() => import('../components/dashboard/tabs/StructureTab'), 'StructureTab');
const ArchitectureTab = named(() => import('../components/dashboard/tabs/ArchitectureTab'), 'ArchitectureTab');
const CleanupTab = named(() => import('../components/dashboard/tabs/CleanupTab'), 'CleanupTab');
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { Alert, EmptyState } from '../components/ui/States';

// Each tab only fetches its own charts.
const TABS = [
  { id: 'overview', label: 'Overview', Component: OverviewTab },
  { id: 'for-you', label: 'For you', Component: ForYouTab },
  { id: 'pull-requests', label: 'Pull requests', Component: PullRequestsTab },
  { id: 'ci', label: 'CI & delivery', Component: CiTab },
  { id: 'code', label: 'Code & branches', Component: CodeTab },
  { id: 'structure', label: 'Structure', Component: StructureTab },
  { id: 'architecture', label: 'Architecture', Component: ArchitectureTab },
  { id: 'cleanup', label: 'Cleanup', Component: CleanupTab },
];

export default function Dashboard() {
  const { repoId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const exportRef = useRef(null);

  // Range and tab live in the URL so a view can be bookmarked or shared.
  const rangeParam = Number(searchParams.get('range'));
  const range = RANGES.includes(rangeParam) ? rangeParam : 30;
  const tab = TABS.find((t) => t.id === searchParams.get('tab')) ?? TABS[0];
  const updateParams = (changes) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(changes).forEach(([k, v]) => next.set(k, String(v)));
      return next;
    }, { replace: true });

  const repoQuery = useRepo(repoId);
  const sync = useSyncRepo();
  const repo = repoQuery.data;

  if (repoQuery.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-36" />)}
        </div>
        <Skeleton className="h-80" />
      </div>
    );
  }

  if (repoQuery.isError) {
    return (
      <EmptyState
        className="py-24"
        title={repoQuery.error.status === 404 ? 'Repository not found' : 'Could not load repository'}
        message={repoQuery.error.message}
        action={<Link to="/repos" className="mt-2 text-sm font-medium text-indigo-700 hover:underline">Back to repositories</Link>}
      />
    );
  }

  const isSyncing = sync.isPending || repo.syncStatus === 'syncing';
  const runSync = () => sync.mutate({ owner: repo.owner, name: repo.name });
  const neverSynced = !repo.lastSyncedAt;
  const TabContent = tab.Component;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <Link to="/repos" className="text-sm font-medium text-indigo-700 hover:underline">
            ← Repositories
          </Link>
          <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight text-slate-900">{repo.fullName}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {isSyncing ? 'Syncing now…' : `Last synced ${formatRelative(repo.lastSyncedAt)}`} · Times shown in {TIME_ZONE}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <RangeFilter value={range} onChange={(value) => updateParams({ range: value })} />
          <Button variant="secondary" size="sm" onClick={runSync} loading={isSyncing}>
            {isSyncing ? 'Syncing…' : 'Sync'}
          </Button>
          {!neverSynced && (
            <Link
              to={`/repos/${repoId}/wrapped`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
            >
              <span aria-hidden="true">✨</span> Wrapped {new Date().getFullYear()}
            </Link>
          )}
          {!neverSynced && <ExportMenu targetRef={exportRef} repoName={`${repo.fullName}-${tab.id}`} />}
        </div>
      </div>

      {isSyncing && !neverSynced && (
        <Alert tone="info">Syncing from GitHub. The first sync after an update re-reads a full year of history and can take several minutes.</Alert>
      )}
      {sync.isError && <Alert>{sync.error.message}</Alert>}
      {!sync.isError && repo.syncStatus === 'failed' && (
        <Alert tone="warning">
          The last sync failed{repo.lastSyncError ? `: ${repo.lastSyncError}` : ''}. Showing previously synced data — syncing
          again resumes where it stopped.
        </Alert>
      )}

      {neverSynced ? (
        <EmptyState
          className="rounded-xl border border-dashed border-slate-300 bg-white py-20"
          title={isSyncing ? 'Syncing from GitHub…' : 'No data yet'}
          message={
            isSyncing
              ? 'A year of history can take several minutes for busy repositories.'
              : 'Sync this repository to pull its last year of activity.'
          }
          action={!isSyncing && <Button className="mt-2" onClick={runSync}>Sync now</Button>}
        />
      ) : (
        <>
          <Tabs tabs={TABS} value={tab.id} onChange={(id) => updateParams({ tab: id })} />
          <div ref={exportRef} id={`panel-${tab.id}`} role="tabpanel" aria-labelledby={`tab-${tab.id}`}>
            <Suspense fallback={<TabSkeleton />}>
              <TabContent repoId={repoId} range={range} repo={repo} />
            </Suspense>
          </div>
        </>
      )}
    </div>
  );
}
