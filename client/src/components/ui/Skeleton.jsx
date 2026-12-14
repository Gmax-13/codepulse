export function Skeleton({ className = '', ...props }) {
  return <div className={`animate-pulse rounded-md bg-slate-200/70 ${className}`} aria-hidden="true" {...props} />;
}
