/**
 * Memoized table row.
 *
 * Isolates re-renders: a parent re-render (unrelated prop change, activeRowId
 * switch, etc.) only re-renders the rows whose props actually changed, instead
 * of every visible row. Relies on TanStack's row model returning stable `row`
 * references across renders when the underlying data/columns/state are unchanged.
 */

import { flexRender, type Row } from '@tanstack/react-table';
import { memo, type CSSProperties } from 'react';

import { cn } from '../utils';
import { SELECT_COLUMN_ID } from './rowSelection';

export type TableRowProps<Data extends object> = {
  row: Row<Data>;
  rowIndex: number;
  /** Computed by the parent so only rows whose active state flips re-render. */
  isActive: boolean;
  /** Same idea: only the rows whose selected state flips re-render. */
  isSelected: boolean;
  /** Stable identity expected — see DataTable's stableOnRowClick. */
  onRowClick?: (data: Data) => void;
  enableResponsive: boolean;
  /**
   * Signature of the visible columns (ids + order). Not read in render — it exists only so the
   * `memo` comparison re-renders the row when column visibility changes. TanStack keeps the `row`
   * reference stable across a visibility toggle (visibility is not part of the row model), so
   * without this signal the row keeps its stale `getVisibleCells()` and desyncs from the header.
   */
  visibleColumnsKey: string;
};

function TableRowInner<Data extends object>({
  row,
  rowIndex,
  isActive,
  isSelected,
  onRowClick,
  enableResponsive,
}: TableRowProps<Data>) {
  const cells = row.getVisibleCells();

  return (
    <tr
      className={cn(
        'snow-table-row snow-transition-all snow-duration-300 snow-ease-in-out',
        {
          'snow-table-row-alternate': rowIndex % 2 === 1,
          'snow-table-row-active': isActive,
          'snow-table-row-selected': isSelected,
        },
        enableResponsive && 'snow-responsive-row'
      )}
      data-testid={`datatable-row-${row.id}`}
    >
      {cells.map((cell, cellIndex) => {
        const headerLabel =
          typeof cell.column.columnDef.header === 'string' ? cell.column.columnDef.header : cell.column.id;
        const isLastCell = cellIndex === cells.length - 1;
        const meta = cell.column.columnDef?.meta;
        const isSelectCell = cell.column.id === SELECT_COLUMN_ID;

        return (
          <td
            key={cell.id}
            onClick={() => onRowClick && !meta?.disableColumnClick && onRowClick(row.original)}
            className={cn(
              onRowClick && !meta?.disableColumnClick && 'snow-cursor-pointer',
              meta?.center && 'snow-align-middle snow-text-center',
              meta?.maxWidth !== undefined && 'snow-cell-truncate',
              cell.column.id === 'actions' && 'snow-table-actions-cell',
              isSelectCell && 'snow-table-select-cell',
              enableResponsive
                ? cn('snow-responsive-cell', isLastCell && 'snow-responsive-cell-last')
                : 'snow-table-cell'
            )}
            style={
              {
                '--snow-col-width': meta?.width,
                '--snow-col-min-width': meta?.minWidth,
                '--snow-col-max-width': meta?.maxWidth,
              } as CSSProperties
            }
          >
            {enableResponsive && !isSelectCell && <span className="snow-responsive-cell-label">{headerLabel}</span>}
            <span className={cn(enableResponsive && 'snow-responsive-cell-content')}>
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </span>
          </td>
        );
      })}
    </tr>
  );
}

// memo() erases the generic call signature; the cast restores it.
export const TableRow = memo(TableRowInner) as typeof TableRowInner;
