/** Neutral placeholders share the dashboard's card geometry without showing invented figures. */
export function DashboardSkeleton() {
  return (
    <div aria-busy="true" data-skeleton="dashboard">
      <p role="status" className="text-small text-ink-muted mb-4">
        Loading dashboard data…
      </p>
      <div aria-hidden="true" className="motion-safe:animate-pulse">
        <div className="border-ink bg-paper-raised rounded-card shadow-brutal-md border-2 p-6">
          <div className="bg-paper-sunken h-7 w-40 rounded" />
          <div className="bg-paper-sunken mt-5 h-4 w-full rounded" />
          <div className="bg-paper-sunken mt-3 h-4 w-3/4 rounded" />
          <div className="bg-paper-sunken mt-6 h-12 w-36 rounded" />
        </div>
        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="border-ink bg-paper-sunken rounded-card border-2 p-4">
              <div className="bg-paper-raised h-4 w-3/4 rounded" />
              <div className="bg-paper-raised mt-3 h-9 w-1/2 rounded" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function OperationalSkeleton() {
  return (
    <div aria-busy="true" className="mt-8">
      <p role="status" className="text-small text-ink-muted">
        Loading operational status…
      </p>
    </div>
  );
}
