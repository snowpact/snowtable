import { ColumnDef } from '@tanstack/react-table';
import { beforeEach, describe, expect, it } from 'vitest';

import { DataTable } from './DataTable';

import { act, renderWithProviders, screen, userEvent } from '../test/test-utils';

type TestItem = { id: string; name: string };

const mockData: TestItem[] = [
  { id: '1', name: 'Item 1' },
  { id: '2', name: 'Item 2' },
];

const columns: ColumnDef<TestItem>[] = [{ accessorKey: 'name', header: 'Name' }];

const STORAGE_KEY = 'snowtable-mobile-view';

const wrappers = () =>
  screen.getAllByTestId('datatable-table').map(table => table.closest('.snow-table-wrapper') as HTMLElement);
const wrapper = () => wrappers()[0];
const firstRow = () => screen.getAllByTestId('datatable-row-0')[0];

// The choice is cached per page: tell the store that the storage changed, as another tab would.
const setStoredView = (view: string | null) => {
  if (view === null) {
    window.localStorage.removeItem(STORAGE_KEY);
  } else {
    window.localStorage.setItem(STORAGE_KEY, view);
  }
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
  });
};

describe('DataTable view toggle', () => {
  beforeEach(() => {
    setStoredView(null);
  });

  it('starts with the cards by default and offers the table', () => {
    renderWithProviders(<DataTable data={mockData} columns={columns} />);

    expect(wrapper()).toHaveClass('snow-responsive-container');
    expect(firstRow()).toHaveClass('snow-responsive-row');
    expect(screen.getByRole('button', { name: 'Show as cards' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Show as table' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('starts with the table when enableResponsive is false and offers the cards', () => {
    renderWithProviders(<DataTable data={mockData} columns={columns} enableResponsive={false} />);

    expect(wrapper()).not.toHaveClass('snow-responsive-container');
    expect(firstRow()).not.toHaveClass('snow-responsive-row');
    expect(screen.getByRole('button', { name: 'Show as table' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Show as cards' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('switches from the cards to the plain table and back', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DataTable data={mockData} columns={columns} />);

    await user.click(screen.getByRole('button', { name: 'Show as table' }));

    expect(wrapper()).not.toHaveClass('snow-responsive-container');
    expect(firstRow()).not.toHaveClass('snow-responsive-row');
    expect(firstRow().querySelector('.snow-responsive-cell-label')).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('table');

    await user.click(screen.getByRole('button', { name: 'Show as cards' }));

    expect(wrapper()).toHaveClass('snow-responsive-container');
    expect(firstRow()).toHaveClass('snow-responsive-row');
    // Back to this table's default: the choice is forgotten rather than stored as "cards".
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('returns every table to its own default once the choice is undone', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <DataTable data={mockData} columns={columns} />
        <DataTable data={mockData} columns={columns} enableResponsive={false} />
      </>
    );
    const isCards = () => wrappers().map(element => element.classList.contains('snow-responsive-container'));
    expect(isCards()).toEqual([true, false]);

    await user.click(screen.getAllByTestId('datatable-view-table')[0]);
    expect(isCards()).toEqual([false, false]);

    await user.click(screen.getAllByTestId('datatable-view-cards')[0]);
    expect(isCards()).toEqual([true, false]);
  });

  it('keeps the view when the current one is picked again', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DataTable data={mockData} columns={columns} />);

    await user.click(screen.getByRole('button', { name: 'Show as cards' }));

    expect(wrapper()).toHaveClass('snow-responsive-container');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('applies the choice to every table of the page at once', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <DataTable data={mockData} columns={columns} />
        <DataTable data={mockData} columns={columns} />
      </>
    );

    await user.click(screen.getAllByTestId('datatable-view-table')[0]);

    expect(wrappers().map(element => element.classList.contains('snow-responsive-container'))).toEqual([false, false]);
  });

  it('lets a stored choice win over the default of the table', () => {
    setStoredView('table');
    const { unmount } = renderWithProviders(<DataTable data={mockData} columns={columns} />);
    expect(wrapper()).not.toHaveClass('snow-responsive-container');
    unmount();

    setStoredView('cards');
    renderWithProviders(<DataTable data={mockData} columns={columns} enableResponsive={false} />);
    expect(wrapper()).toHaveClass('snow-responsive-container');
  });

  it('ignores an unknown stored value', () => {
    setStoredView('grid');

    renderWithProviders(<DataTable data={mockData} columns={columns} />);

    expect(wrapper()).toHaveClass('snow-responsive-container');
  });

  it('is handed to a custom topbar, which decides whether to show it', () => {
    const { rerender } = renderWithProviders(
      <DataTable
        data={mockData}
        columns={columns}
        renderTopbar={({ viewToggle }) => <div data-testid="custom-topbar">{viewToggle}</div>}
      />
    );
    expect(screen.getByTestId('custom-topbar')).toContainElement(screen.getByTestId('datatable-view-toggle'));

    rerender(<DataTable data={mockData} columns={columns} renderTopbar={({ search }) => <div>{search}</div>} />);
    expect(screen.queryByTestId('datatable-view-toggle')).not.toBeInTheDocument();
  });

  it('adds no top bar to a table that has none', () => {
    renderWithProviders(<DataTable data={mockData} columns={columns} displayTotalNumber={false} />);

    expect(screen.queryByTestId('datatable-view-toggle')).not.toBeInTheDocument();
  });
});
