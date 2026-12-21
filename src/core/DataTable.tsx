/**
 * Core DataTable component
 */

import {
  ColumnDef,
  ColumnFiltersState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  OnChangeFn,
  PaginationState,
  Row,
  SortingState,
  useReactTable,
  VisibilityState,
} from '@tanstack/react-table';
import { ChevronDown, Filter } from '../icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from '../primitives/Button';
import { Skeleton } from '../primitives/Skeleton';
import { getT } from '../registry';
import type { SearchMode } from '../utils';
import { cn, fuzzyFilter, containsFilter, dateRangeFilter, textFilter } from '../utils';

import { BulkActionBar } from './BulkActionBar';
import { ColumnConfiguration } from './ColumnConfiguration';
import { PageSizeSelector } from './PageSizeSelector';
import { DEFAULT_PAGE_SIZES, Pagination } from './Pagination';
import { PreFilter, PrefilterTabs } from './PrefilterTabs';
import { SearchBar } from './SearchBar';
import type { FilterConfig } from './SingleFilterDropdown';
import { FilterControl } from './FilterControl';
import { SortButton } from './SortButton';
import { TableRow } from './TableRow';
import { useMobileView, ViewToggle } from './viewToggle';
import { SubHeaderRow } from './SubHeaderRow';
import { getSelectableRowId, SELECT_COLUMN_ID, SelectionCheckbox, useRowSelection, useSelectedItems } from './rowSelection';
import type { BulkAction, SnowSubHeader, SnowSubHeaderContext } from '../types';

/**
 * Pre-rendered topbar elements passed to {@link DataTableProps.renderTopbar}.
 *
 * Each element is already wired with its state and callbacks. An element is
 * `null` when its underlying feature is disabled, so you can render it
 * unconditionally — `null` renders nothing.
 */
export type TopbarElements = {
  /** Prefilter tabs / select (left section by default). `null` if no prefilters. */
  prefilters: ReactNode;
  /** Global search input (center section by default). `null` if search disabled. */
  search: ReactNode;
  /** Column filter dropdowns, one per configured filter, rendered inline. `null` if no filters. */
  filters: ReactNode;
  /**
   * The "Filters (n)" toggle button. Clicking it opens the collapsible filter panel that the
   * DataTable renders below the topbar (holding {@link filters} + a reset). Use this INSTEAD of
   * {@link filters} in a custom `renderTopbar` to get the compact collapsible menu. `null` if no
   * filters.
   */
  filtersToggle: ReactNode;
  /** Column visibility configuration button. `null` if disabled. */
  columnConfiguration: ReactNode;
  /** Cards / table switch. Always provided; hidden by CSS unless the table is narrow. */
  viewToggle?: ReactNode;
};

export type DataTableProps<T extends object> = {
  // === DATA ===
  data: T[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[];
  isLoading?: boolean;
  isFetching?: boolean;

  // === MODE ===
  mode?: 'client' | 'server'; // Explicit mode (default: 'client')

  // === PAGINATION (controlled or uncontrolled) ===
  pagination?: PaginationState;
  onPaginationChange?: OnChangeFn<PaginationState>;
  totalCount?: number; // Total number of items (required when mode='server')

  // === SEARCH (controlled or uncontrolled) ===
  globalFilter?: string;
  onGlobalFilterChange?: (value: string) => void;
  enableGlobalSearch?: boolean;
  searchMode?: SearchMode;

  // === COLUMN FILTERS (controlled or uncontrolled) ===
  filters?: FilterConfig<T>[];
  columnFilters?: Record<string, string[]>;
  onColumnFiltersChange?: (filters: Record<string, string[]>) => void;

  // === PREFILTERS (controlled) ===
  prefilters?: PreFilter[];
  activePrefilter?: string;
  onPrefilterChange?: (key: string) => void;

  // === SORTING (controlled or uncontrolled) ===
  sorting?: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
  enableSorting?: boolean;

  // === COLUMN VISIBILITY (controlled or uncontrolled) ===
  columnVisibility?: VisibilityState;
  onColumnVisibilityChange?: OnChangeFn<VisibilityState>;
  enableColumnConfiguration?: boolean;
  /**
   * Suffix of the `datatable-config-<suffix>` cookie persisting the column visibility, unique per
   * table. Defaults to one derived from the column set — pass it when two tables share the very
   * same columns, otherwise they share the same cookie.
   */
  columnConfigCookieSuffix?: string;

  // === UI OPTIONS ===
  onRowClick?: (data: T) => void;
  activeRowId?: string | number;
  displayTotalNumber?: boolean;
  enableElementLabel?: boolean;
  enablePagination?: boolean;
  paginationSizes?: number[];
  /** Default view of a narrow table (cards when `true`); the user's own choice wins. */
  enableResponsive?: boolean;
  /**
   * How the actions column is displayed:
   * - `'hover'` (default): pinned to the right edge and revealed on row hover (no reserved
   *   column width), so actions stay reachable when the table scrolls horizontally.
   * - `'visible'`: a normal actions column, always shown.
   * No-op in responsive card mode / very narrow tables.
   */
  actionsMode?: 'hover' | 'visible';
  texts?: {
    searchPlaceholder?: string;
    emptyTitle?: string;
  };

  // === ROW SELECTION ===
  /**
   * Turns on row selection (checkbox column + bar of these actions while rows are selected).
   * Rows are identified by their `id`; the selection is kept across pages, search, filters and sort.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  bulkActions?: BulkAction<T, any>[];

  // === SUB-HEADER ===
  /** Render a sub-header row under the column headers. See {@link SnowSubHeaderContext}. */
  subHeader?: (ctx: SnowSubHeaderContext<T>) => SnowSubHeader<T>;

  // === TOPBAR ===
  /**
   * Customize the topbar layout and element ordering.
   *
   * Receives the pre-rendered topbar elements ({@link TopbarElements}) and must
   * return the topbar content. Use it to reorder elements, regroup them across
   * sections, or interleave your own custom controls (export buttons, etc.).
   *
   * When omitted, the default `left / center / right` layout is used.
   *
   * @example
   * renderTopbar={({ search, filters, columnConfiguration }) => (
   *   <div className="snow-topbar-right">
   *     {filters}
   *     <MyExportButton />
   *     {search}
   *     {columnConfiguration}
   *   </div>
   * )}
   */
  renderTopbar?: (elements: TopbarElements) => ReactNode;

  // === STYLING ===
  /** Custom CSS class applied on the root wrapper. Useful for scoped theming. */
  className?: string;
};

export function DataTable<Data extends object>({
  // Data
  data,
  columns,
  isLoading,
  isFetching,
  // Mode
  mode = 'client',
  // Pagination (external props with internal fallback)
  pagination: externalPagination,
  onPaginationChange: externalOnPaginationChange,
  totalCount: externalTotalCount,
  // Search (external props with internal fallback)
  globalFilter: externalGlobalFilter,
  onGlobalFilterChange: externalOnGlobalFilterChange,
  enableGlobalSearch = false,
  searchMode = 'fuzzy',
  // Column filters (external props with internal fallback)
  filters,
  columnFilters: externalColumnFilters,
  onColumnFiltersChange: externalOnColumnFiltersChange,
  // Prefilters
  prefilters,
  activePrefilter,
  onPrefilterChange,
  // Sorting (external props with internal fallback)
  sorting: externalSorting,
  onSortingChange: externalOnSortingChange,
  enableSorting = true,
  // Column visibility (external props with internal fallback)
  columnVisibility: externalColumnVisibility,
  onColumnVisibilityChange: externalOnColumnVisibilityChange,
  enableColumnConfiguration = false,
  columnConfigCookieSuffix,
  // UI options
  onRowClick,
  activeRowId,
  displayTotalNumber = true,
  enableElementLabel = true,
  enablePagination = true,
  paginationSizes,
  enableResponsive: enableResponsiveProp = true,
  actionsMode = 'hover',
  texts,
  // Row selection
  bulkActions,
  // Sub-header
  subHeader,
  // Topbar
  renderTopbar,
  // Styling
  className,
}: DataTableProps<Data>) {
  const t = getT();

  // Internal state (used if external props not provided)
  const [internalPagination, setInternalPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: DEFAULT_PAGE_SIZES[0],
  });
  const [internalGlobalFilter, setInternalGlobalFilter] = useState('');
  const [internalColumnFilters, setInternalColumnFilters] = useState<Record<string, string[]>>({});
  const [internalSorting, setInternalSorting] = useState<SortingState>([]);
  const [internalColumnVisibility, setInternalColumnVisibility] = useState<VisibilityState>({});
  const [filtersOpen, setFiltersOpen] = useState(false);

  // `enableResponsive` only sets the default view of a narrow table: the user's choice wins.
  const [mobileView, toggleMobileView] = useMobileView(enableResponsiveProp ? 'cards' : 'table');
  const enableResponsive = mobileView === 'cards';

  // Effective values (external prop OR internal state)
  const pagination = externalPagination ?? internalPagination;
  const onPaginationChange = externalOnPaginationChange ?? setInternalPagination;
  const globalFilter = externalGlobalFilter ?? internalGlobalFilter;
  const onGlobalFilterChange = externalOnGlobalFilterChange ?? setInternalGlobalFilter;
  const columnFilters = externalColumnFilters ?? internalColumnFilters;
  const onColumnFiltersChange = externalOnColumnFiltersChange ?? setInternalColumnFilters;
  const sorting = externalSorting ?? internalSorting;
  const onSortingChange = externalOnSortingChange ?? setInternalSorting;
  const columnVisibility = externalColumnVisibility ?? internalColumnVisibility;
  const onColumnVisibilityChange = externalOnColumnVisibilityChange ?? setInternalColumnVisibility;

  // Wrapper to reset pagination when globalFilter changes
  const handleGlobalFilterChangeWithReset = useCallback(
    (value: string) => {
      onGlobalFilterChange(value);
      onPaginationChange(prev => ({ ...prev, pageIndex: 0 }));
    },
    [onGlobalFilterChange, onPaginationChange]
  );

  // Track previous values to detect actual changes (not just reference changes)
  const columnFiltersJson = useMemo(() => JSON.stringify(columnFilters), [columnFilters]);

  // Server-side mode: when mode='server', DataTable delegates pagination/filtering/sorting to server
  // When 'client' (default), DataTable handles filtering/sorting internally using data array
  const serverSideMode = mode === 'server';

  // Calculate pageCount from totalCount (only for server mode)
  const pageCount = externalTotalCount !== undefined ? Math.ceil(externalTotalCount / pagination.pageSize) : undefined;

  // Pagination is possible in client mode, or in server mode only if totalCount is provided
  const isPaginationPossible = !serverSideMode || externalTotalCount !== undefined;

  // Build a set of valid column IDs to sanitize state referencing non-existent columns
  const validColumnIds = useMemo(() => {
    const ids = new Set<string>();
    for (const col of columns) {
      const id = (col as unknown as Record<string, unknown>).accessorKey ?? col.id;
      if (typeof id === 'string') ids.add(id);
    }
    return ids;
  }, [columns]);

  // Sanitize sorting state: discard entries referencing columns not in the current table
  const safeSorting = useMemo(() => {
    return sorting.filter(s => validColumnIds.has(s.id));
  }, [sorting, validColumnIds]);

  // Convert Record<string, string[]> to ColumnFiltersState for TanStack Table
  // Also sanitize: discard filters referencing columns not in the current table
  const tanstackColumnFilters = useMemo<ColumnFiltersState>(() => {
    return Object.entries(columnFilters)
      .filter(([id]) => validColumnIds.has(id))
      .map(([id, value]) => ({ id, value }));
  }, [columnFilters, validColumnIds]);

  // Custom filter function for multi-select filters
  const multiSelectFilter = useCallback((row: Row<Data>, columnId: string, filterValue: string[]) => {
    const cellValue = row.getValue(columnId);
    return filterValue.includes(String(cellValue));
  }, []);

  // Stable identity for the row-click handler. Consumers often pass an inline
  // `onRowClick={() => ...}`; without this, every memoized row would see a new
  // prop on each render and re-render. The ref always holds the latest handler.
  const onRowClickRef = useRef(onRowClick);
  onRowClickRef.current = onRowClick;
  const stableOnRowClick = useCallback((rowData: Data) => {
    onRowClickRef.current?.(rowData);
  }, []);

  const selectionEnabled = !!bulkActions && bulkActions.length > 0;
  const selection = useRowSelection<Data>(selectionEnabled, columns);

  const table = useReactTable<Data>({
    data,
    columns: selection.columns,
    pageCount: serverSideMode ? pageCount : undefined,
    state: {
      pagination,
      sorting: enableSorting ? safeSorting : undefined,
      globalFilter: !serverSideMode && enableGlobalSearch ? globalFilter : undefined,
      columnFilters: !serverSideMode && filters?.length ? tanstackColumnFilters : undefined,
      columnVisibility: enableColumnConfiguration ? columnVisibility : undefined,
      rowSelection: selectionEnabled ? selection.state : undefined,
    },
    // Selection needs ids that survive a refetch; left untouched (row index) when it is off
    enableRowSelection: selectionEnabled,
    getRowId: selectionEnabled ? getSelectableRowId : undefined,
    onPaginationChange,
    onSortingChange: enableSorting ? onSortingChange : undefined,
    onColumnVisibilityChange: enableColumnConfiguration ? onColumnVisibilityChange : undefined,
    // Handled below: TanStack's reset also fires when data first arrives, discarding a restored page
    autoResetPageIndex: false,
    // Manual modes (when pageCount is provided)
    manualPagination: serverSideMode,
    manualFiltering: serverSideMode,
    manualSorting: serverSideMode,
    // Row models
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: enablePagination ? getPaginationRowModel() : undefined,
    // Client-side filtering (only when not in manual mode)
    ...(!serverSideMode && (filters?.length || enableGlobalSearch)
      ? {
          getFilteredRowModel: getFilteredRowModel(),
          filterFns: {
            multiSelect: multiSelectFilter,
            dateRange: dateRangeFilter,
            text: textFilter,
          },
          globalFilterFn: enableGlobalSearch ? (searchMode === 'contains' ? containsFilter : fuzzyFilter) : undefined,
        }
      : {}),
  });

  // Only client-side sorting resets the page
  const clientSortingJson = useMemo(
    () => (!serverSideMode && enableSorting ? JSON.stringify(safeSorting) : ''),
    [serverSideMode, enableSorting, safeSorting]
  );

  // One effect so both rules can't overwrite each other:
  // 1. Filters or client sorting changed -> first page (not on mount, to keep a restored page)
  // 2. Page past the last one (stale dt_page) -> last page (not while loading, page count is 0 until then)
  const lastPaginationResetKey = useRef({ activePrefilter, columnFiltersJson, clientSortingJson });
  const tablePageCount = table.getPageCount();
  useEffect(() => {
    const last = lastPaginationResetKey.current;
    if (
      last.activePrefilter !== activePrefilter ||
      last.columnFiltersJson !== columnFiltersJson ||
      last.clientSortingJson !== clientSortingJson
    ) {
      lastPaginationResetKey.current = { activePrefilter, columnFiltersJson, clientSortingJson };
      onPaginationChange(prev => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
      return;
    }

    if (!enablePagination || !isPaginationPossible || isLoading || tablePageCount <= 0) return;
    if (pagination.pageIndex < tablePageCount) return;
    onPaginationChange(prev => (prev.pageIndex < tablePageCount ? prev : { ...prev, pageIndex: tablePageCount - 1 }));
  }, [
    activePrefilter,
    columnFiltersJson,
    clientSortingJson,
    enablePagination,
    isPaginationPossible,
    isLoading,
    tablePageCount,
    pagination.pageIndex,
    onPaginationChange,
  ]);

  const pageRows = table.getRowModel().rows;
  const { items: selectedItems, onPageCount: selectedOnPage } = useSelectedItems(selection, pageRows);
  const isAllPageSelected = pageRows.length > 0 && selectedOnPage === pageRows.length;

  const displayAdvancedBar =
    enableGlobalSearch ||
    displayTotalNumber ||
    (filters && filters.length > 0) ||
    enableColumnConfiguration ||
    !!renderTopbar;

  // For client-side, get count from current page rows; for manual mode, just use data length
  const itemCount = useMemo(() => {
    if (serverSideMode) {
      return data.length;
    }
    return table.getRowModel().rows.length;
  }, [serverSideMode, data.length, table, globalFilter, tanstackColumnFilters, pagination]);

  // Total count: for server mode use externalTotalCount directly, for client-side use filtered data length
  const totalCount = useMemo(() => {
    if (serverSideMode && externalTotalCount !== undefined) {
      return externalTotalCount;
    }
    return table.getFilteredRowModel().rows.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverSideMode, externalTotalCount, table, data.length, globalFilter, tanstackColumnFilters]);

  // Whether the collapsible filter panel is available, and how many filters
  // currently hold a value (shown in the "Filters (n)" toggle badge).
  const hasFilters = !!(filters && filters.length > 0);
  const activeFilterCount = filters
    ? filters.filter(f => (columnFilters[String(f.key)]?.length ?? 0) > 0).length
    : 0;

  // Pre-rendered topbar elements, exposed to a custom `renderTopbar` layout and
  // used by the default left/center/right layout. Each is `null` when its
  // underlying feature is disabled.
  const topbarElements: TopbarElements = {
    prefilters:
      prefilters && prefilters.length > 0 && onPrefilterChange ? (
        <PrefilterTabs
          prefilters={prefilters}
          activePrefilter={activePrefilter ?? prefilters[0]?.id ?? ''}
          onPrefilterChange={onPrefilterChange}
        />
      ) : null,
    search: enableGlobalSearch ? (
      <div className="snow-w-full snow-max-w-sm">
        <SearchBar
          value={globalFilter}
          onDebouncedChange={handleGlobalFilterChangeWithReset}
          placeholder={texts?.searchPlaceholder || t('dataTable.search')}
        />
      </div>
    ) : null,
    filters:
      filters && filters.length > 0
        ? filters.map(filter => (
            <FilterControl
              key={String(filter.key)}
              filter={filter}
              columnFilters={columnFilters}
              onColumnFiltersChange={onColumnFiltersChange}
            />
          ))
        : null,
    filtersToggle: hasFilters ? (
      <Button
        className={cn('snow-filter-btn', activeFilterCount > 0 && 'snow-state-active')}
        onClick={() => setFiltersOpen(open => !open)}
        data-testid="datatable-filters-toggle"
      >
        <Filter className={cn('snow-size-4 snow-shrink-0', activeFilterCount > 0 && 'snow-state-active-text')} />
        <span className="snow-truncate">
          {t('dataTable.filters')}
          {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
        </span>
        <ChevronDown
          className={cn(
            'snow-size-4 snow-shrink-0 snow-opacity-50 snow-filter-chevron',
            filtersOpen && 'snow-filter-chevron-open'
          )}
        />
      </Button>
    ) : null,
    columnConfiguration: enableColumnConfiguration ? (
      <ColumnConfiguration table={table} cookieSuffix={columnConfigCookieSuffix} />
    ) : null,
    viewToggle: <ViewToggle view={mobileView} onToggle={toggleMobileView} />,
  };

  // Signature of the visible columns (ids + order). Passed to every memoized TableRow so a
  // column-visibility toggle busts the row memo — TanStack keeps the `row` reference stable across a
  // visibility change, so without this signal the rows keep stale cells and desync from the header.
  const visibleColumnsKey = table
    .getVisibleLeafColumns()
    .map(column => column.id)
    .join('|');

  return (
    <div className={cn('snow-table-container snow-table-root', className)} data-testid="datatable">
      {/* Loading overlay during fetching (server-side) */}
      {isFetching && !isLoading && <div className="snow-table-loading-overlay" />}

      {displayAdvancedBar && (
        <>
          <div className={cn('snow-table-top-bar', !renderTopbar && !hasFilters && 'snow-table-top-bar-compact')}>
            {renderTopbar ? (
              renderTopbar(topbarElements)
            ) : (
              <>
                {/* Left: Prefilter tabs */}
                <div className="snow-topbar-left">{topbarElements.prefilters}</div>

                {/* Center: Search bar */}
                <div className="snow-topbar-center">{topbarElements.search}</div>

                {/* Right: Filters toggle + column config */}
                <div className="snow-topbar-right">
                  {topbarElements.filtersToggle}
                  {topbarElements.columnConfiguration}
                  {topbarElements.viewToggle}
                </div>
              </>
            )}
          </div>

          {/* Collapsible filter panel — rendered below the topbar whenever the
              "Filters" toggle is open (the default layout, or a custom renderTopbar
              that places `filtersToggle`). Its reset clears only the column filters. */}
          {hasFilters && filtersOpen && (
            <div className="snow-filter-panel" data-testid="datatable-filter-panel">
              {topbarElements.filters}
              {activeFilterCount > 0 && (
                <Button
                  className="snow-filter-reset"
                  onClick={() => onColumnFiltersChange({})}
                  data-testid="datatable-filters-reset"
                >
                  {t('dataTable.resetFilters')}
                </Button>
              )}
            </div>
          )}
        </>
      )}

      <div
        className={cn(
          'snow-table-wrapper',
          enableResponsive && 'snow-responsive-container',
          actionsMode === 'hover' && 'snow-sticky-actions'
        )}
      >
        <table className="snow-table" data-testid="datatable-table">
          <thead
            className={cn(
              'snow-table-header',
              enableResponsive && 'snow-responsive-thead',
              selectionEnabled && 'snow-table-header-selectable',
              selectedItems.length > 0 && 'snow-table-header-selecting'
            )}
          >
            {table.getHeaderGroups().map(headerGroup => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map(header => {
                  const meta = header.column.columnDef?.meta;
                  if (bulkActions && header.column.id === SELECT_COLUMN_ID) {
                    // Said in words wherever the selection is narrower than the list: it is this page's.
                    const hasOtherPages = totalCount > pageRows.length;
                    const selectAllLabel = hasOtherPages
                      ? `${t('dataTable.selectAll')} ${t('dataTable.onThisPage')}`
                      : t('dataTable.selectAll');
                    return (
                      <th
                        key={header.id}
                        className="snow-table-header-cell snow-table-select-cell"
                        aria-label={selectAllLabel}
                      >
                        <SelectionCheckbox
                          checked={isAllPageSelected}
                          indeterminate={selectedOnPage > 0 && !isAllPageSelected}
                          disabled={isLoading || pageRows.length === 0}
                          label={selectAllLabel}
                          data-testid="datatable-select-all"
                          onChange={selection.togglePage}
                        >
                          <span className="snow-select-all-text">{selectAllLabel}</span>
                        </SelectionCheckbox>
                        <BulkActionBar
                          items={selectedItems}
                          actions={bulkActions}
                          onClear={selection.clear}
                          onDeselect={selection.deselect}
                          onPageCount={selectedOnPage}
                        />
                      </th>
                    );
                  }
                  return (
                  <th
                    key={header.id}
                    className={cn(
                      'snow-table-header-cell',
                      enableSorting && header.column.getCanSort() && 'snow-cursor-pointer',
                      header.column.id === 'actions' && 'snow-table-actions-cell'
                    )}
                    onClick={header.column.getToggleSortingHandler()}
                    style={{
                      '--snow-col-width': meta?.width,
                      '--snow-col-min-width': meta?.minWidth,
                      '--snow-col-max-width': meta?.maxWidth,
                    } as React.CSSProperties}
                  >
                    {header.isPlaceholder ? null : (
                      <span className="snow-table-header-cell-content">
                        <h3>{flexRender(header.column.columnDef.header, header.getContext())}</h3>
                        {enableSorting && <SortButton column={header.column} />}
                      </span>
                    )}
                  </th>
                  );
                })}
              </tr>
            ))}
            {subHeader && (
              <SubHeaderRow
                table={table}
                subHeader={subHeader}
                serverRows={serverSideMode ? data : undefined}
                filters={{ search: globalFilter, columnFilters, prefilter: activePrefilter }}
              />
            )}
          </thead>
          {isLoading ? (
            <tbody className="snow-divide-y snow-divide-border" data-testid="datatable-loading">
              {Array.from({ length: pagination.pageSize > 10 ? 10 : pagination.pageSize }).map((_, index) => (
                <tr key={index} className={cn({ 'snow-table-row-alternate': index % 2 === 1 })}>
                  {selection.columns.map((column, colIndex) => (
                    <td
                      key={`skeleton-table-${colIndex}`}
                      className={cn('snow-table-cell', column.id === SELECT_COLUMN_ID && 'snow-table-select-cell')}
                    >
                      <Skeleton className="snow-h-4 snow-w-full" />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ) : itemCount > 0 ? (
            <tbody
              className={cn('snow-divide-y snow-divide-border', enableResponsive && 'snow-responsive-tbody')}
              data-testid="datatable-body"
            >
              {pageRows.map((row, rowIndex) => {
                const isActive =
                  activeRowId !== undefined && 'id' in row.original && activeRowId === row.original.id;
                return (
                  <TableRow
                    key={row.id}
                    row={row}
                    rowIndex={rowIndex}
                    isActive={isActive}
                    isSelected={selectionEnabled && row.getIsSelected()}
                    onRowClick={onRowClick ? stableOnRowClick : undefined}
                    enableResponsive={enableResponsive}
                    visibleColumnsKey={visibleColumnsKey}
                  />
                );
              })}
            </tbody>
          ) : (
            <caption className="snow-table-empty" data-testid="datatable-empty">
              {texts?.emptyTitle || t('dataTable.searchEmpty')}
            </caption>
          )}
        </table>
      </div>

      {/* Bottom bar */}
      <div className="snow-table-bottom-bar">
        {/* Item count - Left */}
        {displayTotalNumber && (
          <div className="snow-table-count" data-testid="datatable-count">
            {totalCount} {t('dataTable.elements')}
          </div>
        )}

        {/* Pagination - Center */}
        <div className="snow-flex snow-justify-center">
          {enablePagination && isPaginationPossible && <Pagination table={table} isLoading={isFetching} />}
        </div>

        {/* Page size selector - Right */}
        {enablePagination && (
          <div className="snow-flex snow-justify-end">
            <PageSizeSelector table={table} enableElementLabel={enableElementLabel} paginationSizes={paginationSizes} />
          </div>
        )}
      </div>
    </div>
  );
}
