function Skeleton({ className }: { className?: string }) {
  return <div className={`bg-muted rounded ${className ?? ""}`} />;
}

export default function ViewingsLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <header className="max-w-3xl space-y-2">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-5 w-72" />
      </header>
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-20 rounded-xl" />
      ))}
    </div>
  );
}
