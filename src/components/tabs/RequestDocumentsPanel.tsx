import { useRequestDocuments } from '@/hooks/useRequestDocuments';

function formatSize(bytes: number): string {
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** PDFs, spreadsheets and other files the seller attached. Shows nothing when there are none. */
export function RequestDocumentsPanel({ recordId }: { recordId: string }) {
  const { documents, failed } = useRequestDocuments(recordId);

  if (failed) return <p role="alert" className="m-0 mt-4 text-sm text-[var(--muted)]">The seller&apos;s documents could not load. Refresh the page to try again.</p>;
  if (documents.length === 0) return null;

  return (
    <section aria-label="Documents from the seller" className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-3">
      <p className="m-0 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">Documents from the seller</p>
      <ul className="m-0 mt-2 list-none space-y-1.5 p-0">
        {documents.map((document) => (
          <li key={document.url} className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <a href={document.url} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)] underline-offset-2 [overflow-wrap:anywhere] hover:underline">{document.filename}</a>
            <span className="text-xs text-[var(--muted)]">{formatSize(document.bytes)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
