export function ErrorState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-950">
      <div className="font-semibold">{title}</div>
      <p className="mt-2 leading-6">{description}</p>
    </div>
  );
}
