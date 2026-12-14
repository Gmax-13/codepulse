const styles = {
  idle: { label: 'Not synced', className: 'bg-slate-100 text-slate-700' },
  syncing: { label: 'Syncing', className: 'bg-indigo-50 text-indigo-700' },
  completed: { label: 'Synced', className: 'bg-green-50 text-green-800' },
  failed: { label: 'Sync failed', className: 'bg-rose-50 text-rose-700' },
};

export function SyncStatusBadge({ status = 'idle' }) {
  const { label, className } = styles[status] ?? styles.idle;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {label}
    </span>
  );
}
