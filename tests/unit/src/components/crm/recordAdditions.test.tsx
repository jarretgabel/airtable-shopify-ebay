import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddPhotosDrawer } from '@/components/crm/AddPhotosDrawer';
import { ConversationColumn } from '@/components/crm/ConversationColumn';
import { EmailsCard } from '@/components/crm/EmailsCard';
import { emptyLead, handLeadSources, validateLead } from '@/components/crm/leadDraft';
import { LeadFormDrawer } from '@/components/crm/LeadForm';
import { PhotosCard } from '@/components/crm/leadParts';
import type { CrmLead } from '@/components/crm/leads';
import { mentionable, personName, sortNotes, validateNote } from '@/components/crm/noteDraft';
import { addPhotos, MAX_PHOTO_MB, MAX_PHOTOS } from '@/components/crm/recordPhotosDraft';
import { TeamNoteDrawer, TeamNotesCard } from '@/components/crm/TeamNotes';
import type { CrmEmailThread, CrmRecordInteraction } from '@/services/app-api/crm';
import { useAuthStore } from '@/stores/auth/authStore';
import type { AppUser } from '@/stores/auth/authTypes';

const user = (id: string, name: string, role: AppUser['role']): AppUser => ({ id, name, email: `${id}@example.com`, role, allowedPages: [], notificationPreferences: {} as AppUser['notificationPreferences'] });
const users = [user('me', 'Me', 'admin'), user('sam', 'Sam Owner', 'owner'), user('ana', 'Ana Admin', 'admin'), user('pho', 'Photo Person', 'photographer')];
const note = (id: string, day: string, extra: Partial<CrmRecordInteraction> = {}): CrmRecordInteraction => ({ id, kind: 'note', occurredAt: `2026-12-${day}T12:00:00Z`, summary: `Note ${id}`, createdBy: 'sam@example.com', important: false, mentions: [], ...extra });
const file = (name: string, type = 'image/jpeg', size = 10): File => {
  const made = new File(['x'], name, { type, lastModified: 1 });
  Object.defineProperty(made, 'size', { value: size });
  return made;
};
const thread = (id: string, extra: Partial<CrmEmailThread> = {}): CrmEmailThread => ({
  id, mailboxId: 'm1', subject: `Subject ${id}`, snippet: 'Hello', personName: 'Pat Lee', personEmail: null, contactId: null, dealId: null, dealTitle: null, unread: false,
  lastMessageAt: '2026-12-20T12:00:00Z', lastDirection: 'in', archivedAt: null, ...extra,
});

beforeEach(() => { useAuthStore.setState({ users, currentUserId: 'me' }); });
afterEach(() => { cleanup(); useAuthStore.setState({ users: [], currentUserId: null }); vi.unstubAllGlobals(); });

describe('emails on a lead or deal', () => {
  it('says why there are none', () => {
    const { rerender } = render(<EmailsCard threads={[]} state={undefined} onOpen={vi.fn()} />);
    expect(screen.getByText('Loading emails…')).toBeInTheDocument();
    rerender(<EmailsCard threads={[]} state="off" onOpen={vi.fn()} />);
    expect(screen.getByText(/No mailbox is connected yet/)).toBeInTheDocument();
    rerender(<EmailsCard threads={[]} state="failed" onOpen={vi.fn()} />);
    expect(screen.getByText(/could not load/)).toBeInTheDocument();
    rerender(<EmailsCard threads={[]} state="ready" onOpen={vi.fn()} />);
    expect(screen.getByText('No emails with this person.')).toBeInTheDocument();
  });

  it('shows five, then the rest, and opens one', () => {
    const onOpen = vi.fn();
    render(<EmailsCard threads={['1', '2', '3', '4', '5', '6'].map((id) => thread(id))} state="ready" onOpen={onOpen} />);
    expect(screen.getByText('Needs a reply')).toBeInTheDocument();
    expect(screen.queryByText('Subject 6')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 6' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open email: Subject 6' }));
    expect(onOpen).toHaveBeenCalledWith('6');
  });
});

describe('add a lead', () => {
  it('needs a name, a way to reach them, what they have and a source', () => {
    expect(Object.keys(validateLead(emptyLead())).sort()).toEqual(['name', 'phone', 'source', 'title']);
    const good = { ...emptyLead(), name: 'Pat', email: 'pat@example.com', title: 'Amp', source: 'Phone' };
    expect(validateLead(good)).toEqual({});
    expect(validateLead({ ...good, email: 'pat@' }).email).toBeTruthy();
    expect(validateLead({ ...good, phone: '555' }).phone).toBeTruthy();
    expect(validateLead({ ...good, zip: '1234' }).zip).toBeTruthy();
  });

  it('points to the lead this person already has, and saves nothing until it is filled in', () => {
    const onSave = vi.fn();
    const onOpenLead = vi.fn();
    const lead: CrmLead = { id: 'l1', open: true, sellerName: 'Pat Lee', email: 'pat@example.com', phone: null, location: null, zip: null, source: null, heard: null, note: null, submittedAt: '2026-12-20T12:00:00Z', gear: [], title: 'Marantz 2270' };
    render(<LeadFormDrawer leads={[lead]} onSave={onSave} onOpenLead={onOpenLead} onClose={vi.fn()} />);
    expect(screen.queryByText(/already has an open lead/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'PAT@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open Pat Lee: Marantz 2270' }));
    expect(onOpenLead).toHaveBeenCalledWith('l1');
    expect(screen.queryByRole('option', { name: 'Quote form' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save lead' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Add their name.')).toBeInTheDocument();
  });

  it('edits a hand-added lead without calling it a repeat of itself', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const lead: CrmLead = { id: 'l1', open: true, byHand: true, sellerName: 'Pat Lee', email: 'pat@example.com', phone: null, location: null, zip: null, source: 'Trade show', heard: null, note: null, submittedAt: '2026-12-20T12:00:00Z', gear: [], title: 'Marantz 2270' };
    render(<LeadFormDrawer leads={[lead]} editing={lead} onSave={onSave} onOpenLead={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByText(/already has an open lead/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '(555) 010-2000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save lead' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ title: 'Marantz 2270', personName: 'Pat Lee', email: 'pat@example.com', phone: '(555) 010-2000', zipCode: null, source: 'Trade show' }));
    expect(handLeadSources(['Quote form', 'Phone'], 'Trade show')).toEqual(['Trade show', 'Phone']);
  });
});

describe('team notes', () => {
  it('puts important notes first and leaves calls out', () => {
    expect(sortNotes([note('a', '20'), note('b', '10', { important: true }), note('c', '22'), note('d', '23', { kind: 'call' })]).map((item) => item.id)).toEqual(['b', 'c', 'a']);
    expect(validateNote({ text: ' ', important: false, mentions: [] }).text).toBeTruthy();
    expect(validateNote({ text: 'x'.repeat(2001), important: false, mentions: [] }).text).toBeTruthy();
  });

  it('offers only teammates who can open the page, and not the writer', () => {
    expect(mentionable(users, 'me').map((person) => person.name)).toEqual(['Ana Admin', 'Sam Owner']);
    expect(personName(users, 'SAM@example.com')).toBe('Sam Owner');
    expect(personName(users, 'gone@example.com')).toBe('gone@example.com');
  });

  it('shows who wrote a note and who it is for', () => {
    const onAdd = vi.fn();
    render(<TeamNotesCard notes={{ ready: true, rows: [note('a', '20', { important: true, mentions: ['ana@example.com'] })] }} onAdd={onAdd} />);
    expect(screen.getByText('Important')).toBeInTheDocument();
    expect(screen.getByText(/Sam Owner · .* · For Ana Admin/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '+ Add note' }));
    expect(onAdd).toHaveBeenCalled();
  });

  it('picks people and saves, but stays off for deals', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(<TeamNoteDrawer name="Pat Lee" onSave={onSave} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^Note/), { target: { value: 'Check the serial number' } });
    fireEvent.click(screen.getByRole('button', { name: '@Ana Admin' }));
    expect(screen.getByRole('button', { name: '@Ana Admin' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Ready to save/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ summary: 'Check the serial number', important: false, mentions: ['ana@example.com'] }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save note' })).toBeEnabled());
    rerender(<TeamNoteDrawer name="A deal" onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Save note' })).toBeDisabled();
  });
});

describe('add photos', () => {
  it('skips repeats and says why a file was left out', () => {
    expect(addPhotos([file('a.jpg')], [file('a.jpg'), file('b.png', 'image/png')]).files).toHaveLength(2);
    expect(addPhotos([], [file('a.pdf', 'application/pdf'), file('b.jpg')])).toMatchObject({ files: [{ name: 'b.jpg' }], problem: expect.stringContaining('a.pdf') });
    expect(addPhotos([], [file('big.jpg', 'image/jpeg', (MAX_PHOTO_MB + 1) * 1024 * 1024)]).problem).toMatch(/larger than/);
    const many = addPhotos([], Array.from({ length: MAX_PHOTOS + 2 }, (_, index) => file(`${index}.jpg`)));
    expect(many.files).toHaveLength(MAX_PHOTOS);
    expect(many.problem).toMatch(/at a time/);
  });

  it('keeps only the photos that did not save, so trying again sends the rest', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (made: File) => `blob:${made.name}`, revokeObjectURL: vi.fn() }));
    const onSave = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<AddPhotosDrawer name="Pat Lee" onSave={onSave} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText(/Choose photos/), { target: { files: [file('front.jpg'), file('back.jpg')] } });
    fireEvent.click(screen.getByRole('button', { name: 'Save 2 photos' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    expect(screen.queryByAltText('front.jpg')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save photo' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSave.mock.calls.map(([sent]) => sent.name)).toEqual(['front.jpg', 'back.jpg', 'back.jpg']);
  });

  it('previews what was picked, frees it on close, and stays off for deals', () => {
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (made: File) => `blob:${made.name}`, revokeObjectURL: revoke }));
    const { unmount } = render(<AddPhotosDrawer name="Pat Lee" onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Choose photos/), { target: { files: [file('front.jpg'), file('back.jpg')] } });
    expect(screen.getByAltText('front.jpg')).toHaveAttribute('src', 'blob:front.jpg');
    fireEvent.click(screen.getByRole('button', { name: 'Remove front.jpg' }));
    expect(screen.queryByAltText('front.jpg')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save photo' })).toBeDisabled();
    unmount();
    expect(revoke).toHaveBeenCalledWith('blob:back.jpg');
  });
});

describe('what comes before the reply', () => {
  const order = (notes: CrmRecordInteraction[], threads: CrmEmailThread[]) => {
    const { container, unmount } = render(
      <ConversationColumn threads={threads} emailState="ready" notes={{ ready: true, rows: notes }} reply={<h3>Reply</h3>} activity={<h3>Activity</h3>} onOpenEmail={vi.fn()} onAddNote={vi.fn()} />,
    );
    const titles = [...container.querySelectorAll('h3')].map((heading) => heading.textContent);
    unmount();
    return titles;
  };

  it('puts important notes and real emails above it', () => {
    expect(order([], [])).toEqual(['Reply', 'Team notes', 'Emails', 'Activity']);
    expect(order([note('a', '20', { important: true })], [thread('1')])).toEqual(['Team notes (1)', 'Emails (1)', 'Reply', 'Activity']);
  });

  it('keeps the team’s photos when the seller’s could not load', () => {
    const image = { id: 'i1', url: 'https://example.com/1.jpg', filename: null, uploadedBy: null, createdAt: '2026-12-20T12:00:00Z' };
    render(<PhotosCard photos={[]} failed added={{ ready: true, rows: [image] }} onAdd={vi.fn()} />);
    expect(screen.getByAltText(/Added by the team/)).toBeInTheDocument();
    expect(screen.getByText(/seller’s photos could not load/)).toBeInTheDocument();
  });
});
