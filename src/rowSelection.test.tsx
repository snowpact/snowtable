import { describe, expect, it, vi } from 'vitest';

import { SnowClientDataTable } from './SnowClientDataTable';
import { SnowServerDataTable } from './SnowServerDataTable';
import type { ServerFetchParams, SnowColumnConfig } from './types';

import { renderWithProviders, screen, userEvent, waitFor } from './test/test-utils';

type TestItem = { id: string; name: string };

const items: TestItem[] = Array.from({ length: 25 }, (_, index) => ({
  id: `id-${index + 1}`,
  name: `Item ${index + 1}`,
}));

const columnConfig: SnowColumnConfig<TestItem>[] = [{ key: 'name', label: 'Name' }];

const Icon = () => <svg />;

const rowBox = (id: string) => screen.getByTestId(`datatable-select-row-${id}`) as HTMLInputElement;
const count = () => screen.queryByTestId('datatable-bulk-count')?.textContent;
const nextPageButton = () =>
  screen.getByTestId('datatable').querySelectorAll('.snow-table-bottom-bar .snow-btn-icon-lg')[2] as HTMLElement;

describe('row selection through the Snow tables', () => {
  it('client table: runs a bulk endpoint on the selected rows and clears the selection', async () => {
    const user = userEvent.setup();
    const endpoint = vi.fn().mockResolvedValue(undefined);
    const onSuccess = vi.fn();

    renderWithProviders(
      <SnowClientDataTable<TestItem, void>
        queryKey={['selection-client']}
        fetchAllItemsEndpoint={() => Promise.resolve(items)}
        columnConfig={columnConfig}
        defaultPageSize={10}
        bulkActions={[{ type: 'endpoint', icon: Icon, label: 'Delete', endpoint, onSuccess }]}
      />
    );

    await user.click(await screen.findByTestId('datatable-select-row-id-2'));
    await user.click(rowBox('id-4'));
    expect(count()).toBe('2 selected');

    await user.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(undefined, [items[1], items[3]]));
    expect(endpoint).toHaveBeenCalledWith([items[1], items[3]]);
    expect(screen.queryByTestId('datatable-bulk-bar')).not.toBeInTheDocument();
  });

  it('client table: the selection does not follow the user to another page', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <SnowClientDataTable<TestItem, void>
        queryKey={['selection-client-page']}
        fetchAllItemsEndpoint={() => Promise.resolve(items)}
        columnConfig={columnConfig}
        defaultPageSize={10}
        bulkActions={[{ type: 'click', icon: Icon, label: 'Export', onClick: vi.fn() }]}
      />
    );

    await user.click(await screen.findByTestId('datatable-select-all'));
    expect(count()).toBe('10 selected');

    await user.click(nextPageButton());

    await waitFor(() => expect(screen.queryByTestId('datatable-bulk-bar')).not.toBeInTheDocument());
    expect(rowBox('id-11')).not.toBeChecked();
  });

  it('server table: the selection is dropped when the next page arrives', async () => {
    const user = userEvent.setup();
    const fetchServerEndpoint = vi.fn(async ({ limit, offset }: ServerFetchParams) => ({
      items: items.slice(offset, offset + limit),
      totalItemCount: items.length,
    }));
    const onClick = vi.fn();

    renderWithProviders(
      <SnowServerDataTable<TestItem, void>
        queryKey={['selection-server']}
        fetchServerEndpoint={fetchServerEndpoint}
        columnConfig={columnConfig}
        defaultPageSize={10}
        bulkActions={[{ type: 'click', icon: Icon, label: 'Export', onClick }]}
      />
    );

    await user.click(await screen.findByTestId('datatable-select-row-id-3'));
    await user.click(screen.getByRole('button', { name: 'Export' }));
    expect(onClick).toHaveBeenCalledWith([items[2]], expect.anything());

    await user.click(nextPageButton());

    await screen.findByTestId('datatable-select-row-id-11');
    await waitFor(() => expect(screen.queryByTestId('datatable-bulk-bar')).not.toBeInTheDocument());
    expect(screen.getByTestId('datatable-select-all')).not.toBeChecked();
  });

  it('server table: a refetch that returns the same rows keeps the selection', async () => {
    const user = userEvent.setup();
    const fetchServerEndpoint = vi.fn(async ({ limit, offset }: ServerFetchParams) => ({
      // New objects on every call, as a real API would return.
      items: items.slice(offset, offset + limit).map(item => ({ ...item })),
      totalItemCount: items.length,
    }));

    const { queryClient } = renderWithProviders(
      <SnowServerDataTable<TestItem, void>
        queryKey={['selection-server-refetch']}
        fetchServerEndpoint={fetchServerEndpoint}
        columnConfig={columnConfig}
        defaultPageSize={10}
        bulkActions={[{ type: 'click', icon: Icon, label: 'Export', onClick: vi.fn() }]}
      />
    );

    await user.click(await screen.findByTestId('datatable-select-row-id-3'));
    await queryClient.refetchQueries();

    expect(fetchServerEndpoint).toHaveBeenCalledTimes(2);
    expect(rowBox('id-3')).toBeChecked();
    expect(count()).toBe('1 selected');
  });
});
