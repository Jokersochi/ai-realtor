type ErrorAction = { label: string; onClick: () => void };

export function ErrorState({ title, description, action }: { title: string; description: string; action?: ErrorAction }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-950">
      <div className="font-semibold">{title}</div>
      <p className="mt-2 leading-6">{description}</p>
      {action && (
        <button
          onClick={action.onClick}
          className="mt-3 rounded-md bg-red-100 px-3 py-1.5 text-xs font-medium hover:bg-red-200"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
