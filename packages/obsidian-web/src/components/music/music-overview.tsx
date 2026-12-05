export function MusicOverview({ label, text }: { label: string; text?: string | null }) {
  if (!text) return null;

  return (
    <details className="max-w-2xl text-sm">
      <summary className="w-fit cursor-pointer rounded-sm py-1 font-medium text-text-secondary hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        {label}
      </summary>
      <p className="mt-2 whitespace-pre-line [overflow-wrap:anywhere] text-text-muted">{text}</p>
    </details>
  );
}
