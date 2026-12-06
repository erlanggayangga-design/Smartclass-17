interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded bg-[#E2E8F0]/80 ${className}`}
    />
  );
}

export function MetricGridSkeleton({ count = 4 }: { count?: number }) {
  const gridCols =
    count === 6
      ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
      : 'grid-cols-2 lg:grid-cols-4';
  return (
    <div
      aria-label="Memuat ringkasan data"
      className={`grid ${gridCols} divide-x divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] bg-white lg:divide-y-0`}
    >
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="p-4 sm:p-5">
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="mt-3 h-7 w-14" />
          <Skeleton className="mt-2.5 h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

export function TableRowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      aria-label="Memuat daftar data"
      className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] bg-white"
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center justify-between gap-4 px-5 py-3.5">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-48 max-w-full" />
            <Skeleton className="h-3 w-32 max-w-full" />
          </div>
          <Skeleton className="h-4 w-20 shrink-0" />
        </div>
      ))}
    </div>
  );
}
