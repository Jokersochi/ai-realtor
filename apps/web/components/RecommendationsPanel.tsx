export function RecommendationsPanel({ title, items }: { title: string; items: string[] }) {
  return (
    <section className="card">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-4 space-y-3">
        {items.map((item) => (
          <div key={item} className="flex gap-3 text-sm leading-6">
            <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" />
            <span>{item}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
