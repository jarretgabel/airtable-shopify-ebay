import { useAuthStore } from '@/stores/auth/authStore';
import { fieldClass } from './formParts';
import { mentionable, personName } from './noteDraft';

/** Pick a teammate by name; the value is their email. A saved owner who isn't on the list stays as an option. */
export function OwnerSelect({ id, value, disabled, onChange }: { id: string; value: string; disabled?: boolean; onChange: (owner: string) => void }) {
  const users = useAuthStore((state) => state.users);
  const team = mentionable(users, null);
  return (
    <select id={id} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className={`${fieldClass} border-[var(--line)] disabled:opacity-60`}>
      <option value="">No one yet</option>
      {value && !team.some((person) => person.email === value) ? <option value={value}>{personName(users, value)}</option> : null}
      {team.map((person) => <option key={person.email} value={person.email}>{person.name}</option>)}
    </select>
  );
}
