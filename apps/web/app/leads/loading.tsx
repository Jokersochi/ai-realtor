function Skeleton({ className }: { className?: string }) {
  return <div className={`bg-muted rounded ${className ?? ""}`} />;
}

export default function LeadsLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <header className="max-w-3xl space-y-2">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-5 w-64" />
      </header>
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-24 rounded-xl" />
      ))}
    </div>
  );
}
