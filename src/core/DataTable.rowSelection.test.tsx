import { ColumnDef } from '@tanstack/react-table';
import { describe, expect, it, vi } from 'vitest';

import { DataTable } from './DataTable';
import type { BulkAction } from '../types';

import { act, renderWithProviders, screen, userEvent, waitFor, within } from '../test/test-utils';

type TestItem = { id: string; name: string };

const mockData: TestItem[] = [
  { id: 'a', name: 'Alpha' },
  { id: 'b', name: 'Bravo' },
  { id: 'c', name: 'Charlie' },
  { id: 'd', name: 'Delta' },
  { id: 'e', name: 'Echo' },
];

const columns: ColumnDef<TestItem>[] = [{ accessorKey: 'name', header: 'Name' }];

const Icon = () => <svg data-testid="icon" />;

const clickAction = (onClick = vi.fn()): BulkAction<TestItem> => ({ type: 'click', icon: Icon, label: 'Export', onClick });

const rowBox = (id: string) => screen.getByTestId(`datatable-select-row-${id}`) as HTMLInputElement;
const headerBox = () => screen.getByTestId('datatable-select-all') as HTMLInputElement;
const count = () => screen.queryByTestId('datatable-bulk-count')?.textContent;
const checkedIds = () =>
  screen
    .getAllByRole('checkbox', { name: 'Select row' })
    .filter(box => (box as HTMLInputElement).checked)
    .map(box => box.getAttribute('data-testid')?.replace('datatable-select-row-', ''));

describe('DataTable row selection', () => {
  describe('without bulkActions', () => {
    it('renders no checkbox and keeps index-based row ids', () => {
      renderWithProviders(<DataTable data={mockData} columns={columns} />);

      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
      expect(screen.queryByTestId('datatable-bulk-status')).not.toBeInTheDocument();
      expect(screen.getByTestId('datatable-row-0')).toBeInTheDocument();
    });

    it('treats an empty bulkActions list as off', () => {
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[]} />);

      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    });
  });

  describe('checkboxes', () => {
    it('renders a header checkbox and one checkbox per row, with no bar until a row is selected', () => {
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[clickAction()]} />);

      expect(screen.getByRole('checkbox', { name: 'Select all' })).not.toBeChecked();
      expect(screen.getAllByRole('checkbox', { name: 'Select row' })).toHaveLength(5);
      expect(screen.queryByTestId('datatable-bulk-bar')).not.toBeInTheDocument();
      expect(screen.getByTestId('datatable-bulk-status')).toBeEmptyDOMElement();
    });

    it('selects a row, shows the count and puts the header checkbox in the partial state', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[clickAction()]} />);

      await user.click(rowBox('b'));

      expect(rowBox('b')).toBeChecked();
      expect(count()).toBe('1 selected');
      expect(screen.getByTestId('datatable-bulk-status')).toHaveTextContent('1 selected');
      expect(headerBox().indeterminate).toBe(true);
      expect(headerBox()).not.toBeChecked();
      expect(screen.getByTestId('datatable-row-b')).toHaveClass('snow-table-row-selected');
      expect(screen.getByTestId('datatable-row-a')).not.toHaveClass('snow-table-row-selected');
    });

    it('does not open the row when the checkbox or its cell is clicked', async () => {
      const user = userEvent.setup();
      const onRowClick = vi.fn();
      renderWithProviders(
        <DataTable data={mockData} columns={columns} bulkActions={[clickAction()]} onRowClick={onRowClick} />
      );

      await user.click(rowBox('a'));
      await user.click(rowBox('a').closest('td') as HTMLElement);
      expect(onRowClick).not.toHaveBeenCalled();

      await user.click(screen.getByText('Alpha'));
      expect(onRowClick).toHaveBeenCalledWith(mockData[0]);
    });

    it('toggles with the keyboard', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[clickAction()]} />);

      rowBox('c').focus();
      await user.keyboard(' ');
      expect(rowBox('c')).toBeChecked();
      await user.keyboard(' ');
      expect(rowBox('c')).not.toBeChecked();
    });

    it('keeps the keyboard focus on the checkbox after the columns were rebuilt', async () => {
      const user = userEvent.setup();
      const actions = [clickAction()];
      const { rerender } = renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={actions} />);

      // An inline `columnConfig` gives new column definitions on every parent render.
      rerender(<DataTable data={mockData} columns={columns.map(column => ({ ...column }))} bulkActions={actions} />);

      rowBox('c').focus();
      await user.keyboard(' ');

      expect(rowBox('c')).toBeChecked();
      expect(rowBox('c')).toHaveFocus();
    });

    it('header checkbox selects the rows of the current page only, then clears them', async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[clickAction()]}
          pagination={{ pageIndex: 0, pageSize: 2 }}
          onPaginationChange={() => {}}
        />
      );

      await user.click(headerBox());
      expect(checkedIds()).toEqual(['a', 'b']);
      expect(count()).toBe('2 selected');
      expect(headerBox()).toBeChecked();
      expect(headerBox().indeterminate).toBe(false);

      await user.click(headerBox());
      expect(checkedIds()).toEqual([]);
      expect(screen.queryByTestId('datatable-bulk-bar')).not.toBeInTheDocument();
    });

    it('names the header checkbox after the page when the list has other pages', () => {
      renderWithProviders(
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[clickAction()]}
          pagination={{ pageIndex: 0, pageSize: 2 }}
          onPaginationChange={() => {}}
        />
      );

      expect(screen.getByRole('checkbox', { name: 'Select all on this page' })).toBeInTheDocument();
    });

    it('header checkbox completes a partial selection', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[clickAction()]} />);

      await user.click(rowBox('d'));
      await user.click(headerBox());

      expect(checkedIds()).toEqual(['a', 'b', 'c', 'd', 'e']);
    });

    it('shift-click selects the range since the previous toggle', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[clickAction()]} />);

      await user.click(rowBox('b'));
      await user.keyboard('{Shift>}');
      await user.click(rowBox('d'));
      await user.keyboard('{/Shift}');
      expect(checkedIds()).toEqual(['b', 'c', 'd']);

      // A plain click afterwards toggles one row only.
      await user.click(rowBox('c'));
      expect(checkedIds()).toEqual(['b', 'd']);
    });

    it('clears the selection from the bar', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[clickAction()]} />);

      await user.click(headerBox());
      await user.click(screen.getByRole('button', { name: 'Clear selection' }));

      expect(checkedIds()).toEqual([]);
      expect(screen.queryByTestId('datatable-bulk-bar')).not.toBeInTheDocument();
    });

    it('moves the keyboard focus to the header checkbox when the bar goes away', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[clickAction()]} />);

      await user.click(rowBox('a'));
      screen.getByRole('button', { name: 'Clear selection' }).focus();
      await user.keyboard('{Enter}');

      expect(headerBox()).toHaveFocus();
    });

    it('does not extend a range from a Shift press that was not part of the toggle', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[clickAction()]} />);

      await user.click(rowBox('a'));
      rowBox('d').focus();
      await user.keyboard('{Shift>}{Tab}{/Shift}');
      // Activation without pointer or key events, as assistive technology does.
      act(() => rowBox('d').click());

      expect(checkedIds()).toEqual(['a', 'd']);
    });

    it('disables the header checkbox while loading or when there is no row', () => {
      const { rerender } = renderWithProviders(
        <DataTable data={[]} columns={columns} bulkActions={[clickAction()]} isLoading />
      );
      expect(headerBox()).toBeDisabled();

      rerender(<DataTable data={[]} columns={columns} bulkActions={[clickAction()]} />);
      expect(headerBox()).toBeDisabled();
    });
  });

  describe('selection across pages, search and sort', () => {
    const paged = (pageIndex: number, onClick = vi.fn()) => (
      <DataTable
        data={mockData}
        columns={columns}
        bulkActions={[clickAction(onClick)]}
        pagination={{ pageIndex, pageSize: 2 }}
        onPaginationChange={() => {}}
      />
    );

    it('keeps the selection on a page change and says how much of it is on screen', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      const { rerender } = renderWithProviders(paged(0, onClick));

      await user.click(rowBox('a'));
      expect(count()).toBe('1 selected');

      rerender(paged(1, onClick));
      expect(count()).toBe('1 selected, 0 on this page');
      expect(screen.getByTestId('datatable-bulk-status')).toHaveTextContent('1 selected, 0 on this page');
      expect(headerBox()).not.toBeChecked();
      expect(headerBox().indeterminate).toBe(false);

      await user.click(rowBox('d'));
      expect(count()).toBe('2 selected, 1 on this page');
      expect(headerBox().indeterminate).toBe(true);

      // Actions get every selected row, including the one on the other page.
      await user.click(screen.getByRole('button', { name: 'Export' }));
      expect(onClick).toHaveBeenCalledWith([mockData[0], mockData[3]], expect.anything());

      rerender(paged(0, onClick));
      expect(rowBox('a')).toBeChecked();
    });

    it('header checkbox only touches the rows of the page', async () => {
      const user = userEvent.setup();
      const { rerender } = renderWithProviders(paged(0));

      await user.click(rowBox('a'));
      rerender(paged(1));

      await user.click(headerBox());
      expect(count()).toBe('3 selected, 2 on this page');
      expect(headerBox()).toBeChecked();

      await user.click(headerBox());
      expect(count()).toBe('1 selected, 0 on this page');
    });

    it('clears rows of every page from the bar', async () => {
      const user = userEvent.setup();
      const { rerender } = renderWithProviders(paged(0));

      await user.click(rowBox('a'));
      rerender(paged(1));
      await user.click(screen.getByRole('button', { name: 'Clear selection' }));
      rerender(paged(0));

      expect(rowBox('a')).not.toBeChecked();
      expect(screen.queryByTestId('datatable-bulk-bar')).not.toBeInTheDocument();
    });

    it('keeps a selected row that a search hides', async () => {
      const user = userEvent.setup();
      const searched = (globalFilter: string) => (
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[clickAction()]}
          enableGlobalSearch
          searchMode="contains"
          globalFilter={globalFilter}
          onGlobalFilterChange={() => {}}
        />
      );
      const { rerender } = renderWithProviders(searched(''));

      await user.click(rowBox('a'));
      await user.click(rowBox('b'));
      expect(count()).toBe('2 selected');

      rerender(searched('alp'));
      expect(count()).toBe('2 selected, 1 on this page');
      expect(rowBox('a')).toBeChecked();

      rerender(searched(''));
      expect(count()).toBe('2 selected');
      expect(rowBox('b')).toBeChecked();
    });

    it('keeps the selection through a sort', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[clickAction()]} />);

      await user.click(rowBox('a'));
      await user.click(screen.getByRole('columnheader', { name: 'Name' }));
      expect(screen.getAllByRole('checkbox', { name: 'Select row' })[0]).toBe(rowBox('a'));
      await user.click(screen.getByRole('columnheader', { name: 'Name' }));
      expect(screen.getAllByRole('checkbox', { name: 'Select row' })[0]).toBe(rowBox('e'));

      expect(rowBox('a')).toBeChecked();
      expect(count()).toBe('1 selected');
    });

    it('hands the refetched version of a selected row to the actions', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      const { rerender } = renderWithProviders(
        <DataTable data={mockData} columns={columns} bulkActions={[clickAction(onClick)]} />
      );

      await user.click(rowBox('a'));
      const renamed = { id: 'a', name: 'Alpha v2' };
      rerender(<DataTable data={[renamed, ...mockData.slice(1)]} columns={columns} bulkActions={[clickAction(onClick)]} />);

      await user.click(screen.getByRole('button', { name: 'Export' }));
      expect(onClick).toHaveBeenCalledWith([renamed], expect.anything());
    });

    it('limits rows without an id to the screen, by object identity', async () => {
      type Bare = { name: string };
      const bareColumns: ColumnDef<Bare>[] = [{ accessorKey: 'name', header: 'Name' }];
      const first: Bare[] = [{ name: 'One' }, { name: 'Two' }];
      const action: BulkAction<Bare> = { type: 'click', icon: Icon, label: 'Export', onClick: vi.fn() };
      const user = userEvent.setup();
      const { rerender } = renderWithProviders(<DataTable data={first} columns={bareColumns} bulkActions={[action]} />);

      await user.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]);
      expect(count()).toBe('1 selected');

      // Same objects in a new array (react-query structural sharing): still selected.
      rerender(<DataTable data={[...first]} columns={bareColumns} bulkActions={[action]} />);
      expect(count()).toBe('1 selected');

      // New objects: nothing proves the first row is the same record, so it is dropped.
      rerender(<DataTable data={first.map(item => ({ ...item }))} columns={bareColumns} bulkActions={[action]} />);
      await waitFor(() => expect(screen.queryByTestId('datatable-bulk-bar')).not.toBeInTheDocument());
    });
  });

  describe('bulk actions', () => {
    it('hands the selected items, in selection order, to a click action', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[clickAction(onClick)]} />);

      await user.click(rowBox('c'));
      await user.click(rowBox('a'));
      await user.click(screen.getByRole('button', { name: 'Export' }));

      expect(onClick).toHaveBeenCalledWith([mockData[2], mockData[0]], { clearSelection: expect.any(Function) });
      // A click action owns its flow: the selection stays until it asks otherwise.
      expect(count()).toBe('2 selected');

      act(() => onClick.mock.calls[0][1].clearSelection());
      expect(screen.queryByTestId('datatable-bulk-bar')).not.toBeInTheDocument();
    });

    it('does not call the endpoint when the confirmation is refused', async () => {
      const user = userEvent.setup();
      const endpoint = vi.fn().mockResolvedValue('ok');
      const withConfirm = vi.fn().mockResolvedValue(false);
      renderWithProviders(
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[{ type: 'endpoint', icon: Icon, label: 'Delete', endpoint, withConfirm }]}
        />
      );

      await user.click(rowBox('a'));
      await user.click(screen.getByRole('button', { name: 'Delete' }));

      expect(withConfirm).toHaveBeenCalledWith([mockData[0]]);
      expect(endpoint).not.toHaveBeenCalled();
      expect(count()).toBe('1 selected');
    });

    it('shows a loading state, then clears the selection and calls onSuccess', async () => {
      const user = userEvent.setup();
      let resolve: (value: string) => void = () => {};
      const endpoint = vi.fn(() => new Promise<string>(done => (resolve = done)));
      const onSuccess = vi.fn();
      renderWithProviders(
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[
            { type: 'endpoint', icon: Icon, label: 'Delete', endpoint, withConfirm: () => true, onSuccess },
            clickAction(),
          ]}
        />
      );

      await user.click(rowBox('a'));
      await user.click(rowBox('b'));
      await user.click(screen.getByRole('button', { name: 'Delete' }));

      const pending = await screen.findByRole('button', { name: 'Delete', busy: true });
      expect(pending).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Clear selection' })).toBeDisabled();
      expect(endpoint).toHaveBeenCalledWith([mockData[0], mockData[1]]);

      await act(async () => resolve('done'));

      expect(onSuccess).toHaveBeenCalledWith('done', [mockData[0], mockData[1]]);
      expect(screen.queryByTestId('datatable-bulk-bar')).not.toBeInTheDocument();
      expect(checkedIds()).toEqual([]);
    });

    it('runs the endpoint once when the action is clicked again during an async confirmation', async () => {
      const user = userEvent.setup();
      let confirm: (value: boolean) => void = () => {};
      const withConfirm = vi.fn(() => new Promise<boolean>(done => (confirm = done)));
      const endpoint = vi.fn().mockResolvedValue('ok');
      renderWithProviders(
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[{ type: 'endpoint', icon: Icon, label: 'Delete', endpoint, withConfirm }]}
        />
      );

      await user.click(rowBox('a'));
      await user.click(screen.getByRole('button', { name: 'Delete' }));
      expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: 'Delete' }));

      await act(async () => confirm(true));

      expect(withConfirm).toHaveBeenCalledTimes(1);
      expect(endpoint).toHaveBeenCalledTimes(1);
    });

    it('only deselects the rows that were sent to the endpoint', async () => {
      const user = userEvent.setup();
      let resolve: (value: string) => void = () => {};
      const endpoint = vi.fn(() => new Promise<string>(done => (resolve = done)));
      renderWithProviders(
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[{ type: 'endpoint', icon: Icon, label: 'Delete', endpoint }]}
        />
      );

      await user.click(rowBox('a'));
      await user.click(screen.getByRole('button', { name: 'Delete' }));
      await user.click(rowBox('c'));

      await act(async () => resolve('done'));

      expect(endpoint).toHaveBeenCalledWith([mockData[0]]);
      expect(checkedIds()).toEqual(['c']);
      expect(count()).toBe('1 selected');
    });

    it('treats a failing confirmation as an error and unlocks the bar', async () => {
      const user = userEvent.setup();
      const error = { message: 'dialog crashed', status: 0 };
      const endpoint = vi.fn();
      const onError = vi.fn();
      renderWithProviders(
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[
            { type: 'endpoint', icon: Icon, label: 'Delete', endpoint, withConfirm: () => Promise.reject(error), onError },
          ]}
        />
      );

      await user.click(rowBox('a'));
      await user.click(screen.getByRole('button', { name: 'Delete' }));

      await waitFor(() => expect(onError).toHaveBeenCalledWith(error, [mockData[0]]));
      expect(endpoint).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
    });

    it('keeps the selection and calls onError when the endpoint fails', async () => {
      const user = userEvent.setup();
      const error = { message: 'nope', status: 500 };
      const onError = vi.fn();
      renderWithProviders(
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[
            { type: 'endpoint', icon: Icon, label: 'Delete', endpoint: () => Promise.reject(error), onError },
          ]}
        />
      );

      await user.click(rowBox('a'));
      await user.click(screen.getByRole('button', { name: 'Delete' }));

      await waitFor(() => expect(onError).toHaveBeenCalledWith(error, [mockData[0]]));
      expect(count()).toBe('1 selected');
      expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
    });

    it('resolves a function action against the selection (hidden, disabled)', async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[
            items => ({
              type: 'click',
              icon: Icon,
              label: 'Merge',
              disabled: items.length < 2,
              onClick: vi.fn(),
            }),
            items => ({
              type: 'click',
              icon: Icon,
              label: 'Rename',
              hidden: items.length !== 1,
              onClick: vi.fn(),
            }),
          ]}
        />
      );

      await user.click(rowBox('a'));
      expect(screen.getByRole('button', { name: 'Merge' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument();

      await user.click(rowBox('b'));
      expect(screen.getByRole('button', { name: 'Merge' })).toBeEnabled();
      expect(screen.queryByRole('button', { name: 'Rename' })).not.toBeInTheDocument();
    });

    it('puts dropdown actions behind a "More actions" menu', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      renderWithProviders(
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[{ type: 'click', icon: Icon, label: 'Archive', display: 'dropdown', onClick }]}
        />
      );

      await user.click(rowBox('a'));
      expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'More actions' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Archive' }));

      expect(onClick).toHaveBeenCalledWith([mockData[0]], expect.anything());
    });
  });

  describe('the checkbox column is not a data column', () => {
    it('is not offered in the column configuration', async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <DataTable
          data={mockData}
          columns={columns}
          bulkActions={[clickAction()]}
          enableColumnConfiguration
          columnConfigCookieSuffix="row-selection"
        />
      );

      const topbar = screen.getByTestId('datatable').querySelector('.snow-topbar-right') as HTMLElement;
      await user.click(within(topbar).getAllByRole('button')[0]);

      const items = await screen.findAllByRole('menuitemcheckbox');
      expect(items.map(item => item.textContent)).toEqual(['Name']);
      expect(rowBox('a')).toBeInTheDocument();
    });

    it('has no header label, no sort handle and no card label', () => {
      renderWithProviders(<DataTable data={mockData} columns={columns} bulkActions={[clickAction()]} />);

      const headerCell = headerBox().closest('th') as HTMLElement;
      // Named explicitly: its content (checkbox, count, actions) must not be read as a column title.
      expect(headerCell).toHaveAttribute('aria-label', 'Select all');
      expect(headerCell.querySelector('h3')).toBeNull();
      expect(headerCell.querySelector('.snow-sort-icon')).toBeNull();

      const cell = rowBox('a').closest('td') as HTMLElement;
      expect(cell).toHaveClass('snow-table-select-cell');
      expect(cell.querySelector('.snow-responsive-cell-label')).toBeNull();
    });

    it('gets a skeleton cell while loading, like any column', () => {
      renderWithProviders(<DataTable data={[]} columns={columns} bulkActions={[clickAction()]} isLoading />);

      const firstRow = screen.getByTestId('datatable-loading').querySelector('tr') as HTMLElement;
      expect(firstRow.querySelectorAll('td')).toHaveLength(2);
      expect(firstRow.querySelector('td')).toHaveClass('snow-table-select-cell');
    });
  });
});
