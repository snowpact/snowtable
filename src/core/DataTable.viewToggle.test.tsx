import { ColumnDef } from '@tanstack/react-table';
import { beforeEach, describe, expect, it } from 'vitest';

import { DataTable } from './DataTable';

import { renderWithProviders, screen, userEvent } from '../test/test-utils';

type TestItem = { id: string; name: string };

const mockData: TestItem[] = [
  { id: '1', name: 'Item 1' },
  { id: '2', name: 'Item 2' },
];

const columns: ColumnDef<TestItem>[] = [{ accessorKey: 'name', header: 'Name' }];

const wrapper = () => screen.getByTestId('datatable-table').closest('.snow-table-wrapper') as HTMLElement;
const firstRow = () => screen.getByTestId('datatable-row-0');

describe('DataTable view toggle', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders no button by default', () => {
    renderWithProviders(<DataTable data={mockData} columns={columns} />);

    expect(screen.queryByTestId('datatable-view-toggle')).not.toBeInTheDocument();
    expect(wrapper()).toHaveClass('snow-responsive-container');
  });

  it('switches from the cards to the plain table and back', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DataTable data={mockData} columns={columns} enableViewToggle />);

    expect(wrapper()).toHaveClass('snow-responsive-container');
    expect(firstRow()).toHaveClass('snow-responsive-row');

    await user.click(screen.getByRole('button', { name: 'Show as table' }));

    expect(wrapper()).not.toHaveClass('snow-responsive-container');
    expect(firstRow()).not.toHaveClass('snow-responsive-row');
    expect(firstRow().querySelector('.snow-responsive-cell-label')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Show as cards' }));

    expect(wrapper()).toHaveClass('snow-responsive-container');
    expect(firstRow()).toHaveClass('snow-responsive-row');
  });

  it('remembers the choice for the next table', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<DataTable data={mockData} columns={columns} enableViewToggle />);

    await user.click(screen.getByTestId('datatable-view-toggle'));
    unmount();

    renderWithProviders(<DataTable data={mockData} columns={columns} enableViewToggle />);

    expect(wrapper()).not.toHaveClass('snow-responsive-container');
    expect(screen.getByRole('button', { name: 'Show as cards' })).toBeInTheDocument();
  });

  it('ignores a remembered choice on a table without the option', () => {
    window.localStorage.setItem('snowtable-mobile-view', 'table');

    renderWithProviders(<DataTable data={mockData} columns={columns} />);

    expect(wrapper()).toHaveClass('snow-responsive-container');
  });

  it('has nothing to switch when the table is not responsive', () => {
    renderWithProviders(<DataTable data={mockData} columns={columns} enableViewToggle enableResponsive={false} />);

    expect(screen.queryByTestId('datatable-view-toggle')).not.toBeInTheDocument();
  });

  it('is handed to a custom topbar', () => {
    renderWithProviders(
      <DataTable
        data={mockData}
        columns={columns}
        enableViewToggle
        renderTopbar={({ viewToggle }) => <div data-testid="custom-topbar">{viewToggle}</div>}
      />
    );

    expect(screen.getByTestId('custom-topbar')).toContainElement(screen.getByTestId('datatable-view-toggle'));
  });
});
