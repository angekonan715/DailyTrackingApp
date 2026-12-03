export default function EmptyState({
  title,
  hint,
}: {
  title: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl bg-card px-6 py-8 text-center ring-1 ring-[#eadfce] dark:ring-[#3a322b]">
      <p className="reading text-xl font-normal">{title}</p>
      {hint && <p className="text-sm text-muted mt-1">{hint}</p>}
    </div>
  );
}
