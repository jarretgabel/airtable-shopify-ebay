import type { ReactNode } from 'react';
import type { CrmEmailThread, CrmRecordInteraction } from '@/services/app-api/crm';
import { EmailsCard } from './EmailsCard';
import { TeamNotesCard } from './TeamNotes';
import type { Extra } from './useRecordExtras';
import type { EmailState } from './waiting';

/**
 * The middle of a lead or deal page: emails, the reply, team notes and activity. Important notes and real emails go above
 * the reply, so nobody writes back without seeing them; with neither, the reply stays at the top.
 */
export function ConversationColumn({ threads, emailState, notes, reply, activity, onOpenEmail, onAddNote }: {
  threads: CrmEmailThread[]; emailState: EmailState | undefined; notes: Extra<CrmRecordInteraction>; reply: ReactNode; activity: ReactNode;
  onOpenEmail: (id: string) => void; onAddNote: () => void;
}) {
  const important = Boolean(notes?.rows.some((note) => note.kind === 'note' && note.important));
  const emails = <EmailsCard threads={threads} state={emailState} onOpen={onOpenEmail} />;
  const team = <TeamNotesCard notes={notes} onAdd={onAddNote} />;
  return (
    <div className="min-w-0 space-y-5">
      {important ? team : null}
      {threads.length ? emails : null}
      {reply}
      {important ? null : team}
      {threads.length ? null : emails}
      {activity}
    </div>
  );
}
