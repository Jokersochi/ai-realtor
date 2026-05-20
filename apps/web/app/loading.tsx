export default function LoadingPage() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-64 animate-pulse rounded bg-black/10" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="card">
            <div className="h-3 w-24 animate-pulse rounded bg-black/10" />
            <div className="mt-4 h-8 w-16 animate-pulse rounded bg-black/10" />
            <div className="mt-3 h-3 w-32 animate-pulse rounded bg-black/10" />
          </div>
        ))}
      </div>
      <div className="card">
        <div className="h-64 animate-pulse rounded bg-black/5" />
      </div>
    </div>
  );
}
