import { Skeleton } from '../ui/Skeleton';
import { EmptyState, ErrorState } from '../ui/States';

/**
 * Reusable dashboard card that owns the loading / error / empty states for one chart.
 * `query` is a React Query result (or a combined one, see combineQueries);
 * `children` is a render function receiving the loaded data.
 */
export function ChartCard({
  title,
  subtitle,
  query,
  isEmpty = () => false,
  emptyMessage = 'No activity in this period. Try a longer date range.',
  height = 280,
  className = '',
  children,
}) {
  let body;
  if (query.isPending) {
    body = <Skeleton className="w-full" style={{ height }} />;
  } else if (query.isError) {
    body = (
      <ErrorState
        message={query.error?.message ?? 'Could not load this chart.'}
        onRetry={query.refetch}
        className="h-full"
      />
    );
  } else if (isEmpty(query.data)) {
    body = <EmptyState message={emptyMessage} className="h-full" />;
  } else {
    body = children(query.data);
  }

  return (
    <section className={`flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>
      <header className="mb-4">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-slate-600">{subtitle}</p>}
      </header>
      <div
        className={`flex-1 transition-opacity ${query.isPlaceholderData ? 'opacity-60' : ''}`}
        style={{ minHeight: height }}
        aria-busy={query.isPending || query.isPlaceholderData || undefined}
      >
        {body}
      </div>
    </section>
  );
}

/** Merges several React Query results into one query-like object for ChartCard. */
export function combineQueries(queries) {
  return {
    isPending: queries.some((q) => q.isPending),
    isError: queries.some((q) => q.isError),
    error: queries.find((q) => q.error)?.error ?? null,
    isPlaceholderData: queries.some((q) => q.isPlaceholderData),
    refetch: () => Promise.all(queries.map((q) => q.refetch())),
    data: queries.map((q) => q.data),
  };
}
