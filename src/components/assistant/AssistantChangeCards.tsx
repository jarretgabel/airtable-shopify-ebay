import { useAssistantStore } from '@/stores/assistantStore';
import { IssueUpdateCard } from '@/components/assistant/IssueUpdateCard';
import { StatusChangeCard } from '@/components/assistant/StatusChangeCard';

/** The confirm cards for changes the assistant proposed; each saves only when the user presses its button. */
export function AssistantChangeCards() {
  const messages = useAssistantStore((state) => state.messages);
  const setMessages = useAssistantStore((state) => state.setMessages);
  const statusChange = useAssistantStore((state) => state.statusChange);
  const setStatusChange = useAssistantStore((state) => state.setStatusChange);
  const issueUpdate = useAssistantStore((state) => state.issueUpdate);
  const setIssueUpdate = useAssistantStore((state) => state.setIssueUpdate);
  const say = (content: string) => setMessages([...messages, { role: 'assistant', content }]);

  return (
    <>
      {statusChange && (
        <StatusChangeCard
          key={`${statusChange.recordId}-${statusChange.to}`}
          change={statusChange}
          onCancel={() => {
            setStatusChange(null);
            say(`Left ${statusChange.itemTitle} in ${statusChange.from ?? 'its current status'}.`);
          }}
          onDone={(content) => {
            setStatusChange(null);
            say(content);
          }}
        />
      )}
      {issueUpdate && (
        <IssueUpdateCard
          key={`${issueUpdate.issueId}-${issueUpdate.status?.to ?? ''}-${issueUpdate.priority?.to ?? ''}`}
          update={issueUpdate}
          onCancel={() => {
            setIssueUpdate(null);
            say(`Left issue #${issueUpdate.issueId} unchanged.`);
          }}
          onDone={(content) => {
            setIssueUpdate(null);
            say(content);
          }}
        />
      )}
    </>
  );
}
