import { useOlderRequests } from '@/hooks/useOlderRequests';
import type { OlderRequest, OlderRequestGear } from '@/services/app-api/crmOlderRequests';
import { formatDay } from './contactDirectory';
import { OlderQuotesCard } from './OlderQuotesCard';

const linkClass = 'text-sm font-semibold text-[var(--accent)] underline-offset-2 [overflow-wrap:anywhere] hover:underline';

function Gear({ gear }: { gear: OlderRequestGear }) {
  const photos = gear.files.filter((file) => file.isPhoto);
  const documents = gear.files.filter((file) => !file.isPhoto);
  return (
    <li className="space-y-1.5">
      <p className="m-0 text-sm font-medium text-[var(--ink)]">{gear.name}{gear.condition ? <span className="font-normal text-[var(--muted)]"> · {gear.condition}</span> : null}</p>
      {gear.notes ? <p className="m-0 whitespace-pre-line text-sm text-[var(--muted)]">{gear.notes}</p> : null}
      {photos.length > 0 ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {photos.map((photo, index) => (
            <a key={photo.url} href={photo.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-[var(--line)]">
              <img src={photo.url} alt={`${gear.name}, photo ${index + 1}`} loading="lazy" className="aspect-square w-full bg-[var(--panel-soft)] object-cover" />
            </a>
          ))}
        </div>
      ) : null}
      {documents.map((file) => <a key={file.url} href={file.url} target="_blank" rel="noreferrer" className={`block ${linkClass}`}>{file.filename}</a>)}
    </li>
  );
}

function fileCount(request: OlderRequest): string {
  const count = request.gear.reduce((sum, gear) => sum + gear.files.length, 0);
  return count === 0 ? 'No files' : `${count} file${count === 1 ? '' : 's'}`;
}

/** What this person sent and was offered before the app, with the files. Shows nothing when there is none. */
export function OlderRequestsCard({ contactId }: { contactId: string }) {
  const { requests, quotes, failed } = useOlderRequests(contactId);

  if (failed) return <p role="alert" className="m-0 text-sm text-[var(--muted)]">Older quote requests could not load. Refresh the page to try again.</p>;
  return (
    <>
      {requests.length > 0 ? <Requests requests={requests} /> : null}
      {quotes.length > 0 ? <OlderQuotesCard quotes={quotes} /> : null}
    </>
  );
}

function Requests({ requests }: { requests: OlderRequest[] }) {
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
      <h3 data-own-color className="m-0 border-b border-[var(--line)] px-5 py-3.5 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">Older quote requests ({requests.length})</h3>
      <div className="divide-y divide-[var(--line)]">
        {requests.map((request) => (
          <details key={request.id} className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 transition hover:bg-[var(--panel-soft)]">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-[var(--ink)]">{request.gear.map((gear) => gear.name).join(', ') || 'No gear named'}</span>
                <span className="block text-xs text-[var(--muted)]">{formatDay(request.sentAt)} · {fileCount(request)}</span>
              </span>
              <span aria-hidden="true" className="shrink-0 text-[var(--muted)] transition-transform group-open:rotate-90">›</span>
            </summary>
            <div className="space-y-4 px-5 pb-5 pt-1">
              {request.notes ? <p className="m-0 whitespace-pre-line text-sm text-[var(--muted)]">{request.notes}</p> : null}
              <ul className="m-0 list-none space-y-4 p-0">
                {request.gear.map((gear, index) => <Gear key={`${gear.name}-${index}`} gear={gear} />)}
              </ul>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
