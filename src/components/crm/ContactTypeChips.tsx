import type { ContactType } from './contactDirectory';

const TYPE_LABELS: Record<ContactType, string> = { seller: 'Seller', buyer: 'Buyer', contact: 'Contact' };
const TYPE_CLASSES: Record<ContactType, string> = {
  seller: 'bg-[var(--accent-soft-bg)] text-[var(--accent)]',
  buyer: 'bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]',
  contact: 'bg-[var(--line)] text-[var(--muted)]',
};

export function ContactTypeChips({ types }: { types: ContactType[] }) {
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {types.map((type) => (
        <span key={type} className={`inline-flex rounded-full px-2 py-0.5 text-[0.7rem] font-semibold ${TYPE_CLASSES[type]}`}>{TYPE_LABELS[type]}</span>
      ))}
    </span>
  );
}
