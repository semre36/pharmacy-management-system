/**
 * Skeleton loader components.
 * Usage:
 *   <Skeleton />                     — single line, full width
 *   <Skeleton w="w-1/2" h="h-4" />  — custom size
 *   <SkeletonCard />                 — a full summary card placeholder
 *   <SkeletonTable rows={5} cols={6} /> — a table placeholder
 *   <SkeletonPage />                 — full-page loading state
 */

/** Base shimmer line */
export function Skeleton({ w = 'w-full', h = 'h-3', className = '', rounded = 'rounded-lg' }) {
  return (
    <div
      className={`${w} ${h} ${rounded} ${className}
        bg-gradient-to-r from-slate-200 via-slate-100 to-slate-200
        bg-[length:200%_100%] animate-shimmer`}
    />
  );
}

/** Summary / KPI card skeleton */
export function SkeletonCard() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
      <div className="flex items-center justify-between">
        <Skeleton w="w-24" h="h-3" />
        <div className="w-10 h-10 rounded-xl bg-slate-100 animate-pulse" />
      </div>
      <Skeleton w="w-32" h="h-7" rounded="rounded-xl" />
      <Skeleton w="w-40" h="h-2.5" />
    </div>
  );
}

/** Table skeleton — rows × cols shimmer cells */
export function SkeletonTable({ rows = 5, cols = 5 }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="bg-slate-50 px-4 py-3 flex gap-4 border-b border-slate-200">
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={i} w="flex-1" h="h-3" />
        ))}
      </div>
      {/* Rows */}
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          className="px-4 py-3 flex gap-4 border-b border-slate-100 last:border-0"
        >
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton
              key={c}
              w={c === 0 ? 'w-20' : c === cols - 1 ? 'w-16' : 'flex-1'}
              h="h-3"
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Page-level skeleton: several cards + a table */
export function SkeletonPage({ cards = 4, tableRows = 6, tableCols = 5 }) {
  return (
    <div className="space-y-6 animate-pulse-once">
      {/* Page title */}
      <div className="space-y-2">
        <Skeleton w="w-48" h="h-6" rounded="rounded-xl" />
        <Skeleton w="w-80" h="h-3" />
      </div>

      {/* KPI cards row */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-${Math.min(cards, 5)} gap-4`}>
        {Array.from({ length: cards }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>

      {/* Table */}
      <SkeletonTable rows={tableRows} cols={tableCols} />
    </div>
  );
}
