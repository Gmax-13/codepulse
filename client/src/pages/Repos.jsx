import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useRepos, useSyncRepo } from '../api/queries';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { Alert, EmptyState, ErrorState } from '../components/ui/States';
import { SyncStatusBadge } from '../components/ui/SyncStatusBadge';
import { formatNumber, formatRelative } from '../utils/format';

function RepoCard({ repo, onAnalyze, isSyncing, disabled }) {
  const hasData = Boolean(repo.repoId && repo.lastSyncedAt);
  return (
    <li className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs text-slate-600">{repo.owner}</p>
          <h2 className="truncate font-semibold text-slate-900" title={repo.fullName}>
            {repo.name}
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {repo.isPrivate && (
            <span className="rounded-full border border-slate-300 px-2 py-0.5 text-xs text-slate-700">Private</span>
          )}
          {repo.repoId && <SyncStatusBadge status={isSyncing ? 'syncing' : repo.syncStatus} />}
        </div>
      </div>

      <p className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm text-slate-600">{repo.description || 'No description'}</p>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        {repo.language && <span>{repo.language}</span>}
        <span aria-label={`${repo.stars} stars`}>★ {formatNumber(repo.stars)}</span>
        <span>Pushed {formatRelative(repo.pushedAt)}</span>
      </div>

      <div className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-4">
        <Button size="sm" onClick={() => onAnalyze(repo)} loading={isSyncing} disabled={disabled}>
          {isSyncing ? 'Syncing…' : 'Analyze'}
        </Button>
        {hasData && !isSyncing && (
          <Link
            to={`/repos/${repo.repoId}`}
            className="inline-flex h-8 items-center rounded-lg px-3 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
          >
            View dashboard
          </Link>
        )}
        {repo.lastSyncedAt && !isSyncing && (
          <span className="ml-auto text-xs text-slate-600">Synced {formatRelative(repo.lastSyncedAt)}</span>
        )}
      </div>
    </li>
  );
}

export default function Repos() {
  const reposQuery = useRepos();
  const sync = useSyncRepo();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');

  const repos = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = reposQuery.data ?? [];
    return term ? list.filter((r) => r.fullName.toLowerCase().includes(term)) : list;
  }, [reposQuery.data, search]);

  const analyze = (repo) =>
    sync.mutate(
      { owner: repo.owner, name: repo.name },
      { onSuccess: (data) => navigate(`/repos/${data.repo._id}`) }
    );

  const syncingId = sync.isPending ? sync.variables && `${sync.variables.owner}/${sync.variables.name}` : null;

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Repositories</h1>
          <p className="mt-1 text-slate-600">Pick a repository to analyze its last year of activity.</p>
        </div>
        <label className="relative block sm:w-72">
          <span className="sr-only">Search repositories</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search repositories…"
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm placeholder:text-slate-500 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </label>
      </div>

      <div className="mt-6 space-y-6">
        {sync.isPending && (
          <Alert tone="info">
            Syncing <strong>{syncingId}</strong> from GitHub. A year of history for a busy repository can take several minutes.
          </Alert>
        )}
        {sync.isError && <Alert>{sync.error.message}</Alert>}

        {reposQuery.isPending ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading repositories">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="rounded-xl border border-slate-200 bg-white p-5">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="mt-2 h-5 w-40" />
                <Skeleton className="mt-4 h-10 w-full" />
                <Skeleton className="mt-6 h-8 w-24" />
              </li>
            ))}
          </ul>
        ) : reposQuery.isError ? (
          <ErrorState className="py-16" message={reposQuery.error.message} onRetry={reposQuery.refetch} />
        ) : repos.length === 0 ? (
          <EmptyState
            className="py-16"
            title={search ? 'No matching repositories' : 'No repositories found'}
            message={search ? 'Try a different search term.' : 'Repositories you own or collaborate on will appear here.'}
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {repos.map((repo) => (
              <RepoCard
                key={repo.githubRepoId}
                repo={repo}
                onAnalyze={analyze}
                isSyncing={syncingId === repo.fullName}
                disabled={sync.isPending}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
