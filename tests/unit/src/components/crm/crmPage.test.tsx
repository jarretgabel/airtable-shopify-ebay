import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { CrmPage } from '@/components/crm/CrmPage';

vi.mock('@/components/crm/LeadsPage', () => ({ LeadsPage: () => <p>Leads page</p> }));

it('opens Leads at /crm', () => {
  render(<MemoryRouter initialEntries={['/crm']}><CrmPage currentUserRole="developer" /></MemoryRouter>);
  expect(screen.getByText('Leads page')).toBeInTheDocument();
});
