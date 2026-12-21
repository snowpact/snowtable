/**
 * Row selection: the checkbox column, the row ids it relies on, and the selected items kept
 * across pages. The table reads it through TanStack's row selection state.
 */

import type { ColumnDef, Row, RowSelectionState } from '@tanstack/react-table';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { getT } from '../registry';

export const SELECT_COLUMN_ID = '_select';

const NO_ITEMS: never[] = [];

// Rows without an `id` are identified by object identity: a refetch that brings new objects
// drops them from the selection instead of letting a row index point at another row.
const IDENTITY_PREFIX = 'snow-row-';
const identityIds = new WeakMap<object, string>();
let identityCount = 0;

export const getSelectableRowId = (item: object): string => {
  const id = (item as { id?: unknown }).id;
  if (typeof id === 'string' || typeof id === 'number') {
    return String(id);
  }
  let generated = identityIds.get(item);
  if (generated === undefined) {
    identityCount += 1;
    generated = `${IDENTITY_PREFIX}${identityCount}`;
    identityIds.set(item, generated);
  }
  return generated;
};

type SelectionCheckboxProps = {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  /** Accessible name of the checkbox. */
  label: string;
  /** Second argument: the toggle was made with Shift held (range selection). */
  onChange: (checked: boolean, extendRange: boolean) => void;
  /** Visible text next to the box. */
  children?: ReactNode;
  'data-testid'?: string;
};

export function SelectionCheckbox({
  checked,
  indeterminate = false,
  disabled,
  label,
  onChange,
  children,
  'data-testid': testId,
}: SelectionCheckboxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Read before the change event: a click relayed by the <label> does not carry the modifier keys.
  const shiftHeld = useRef(false);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <label
      className="snow-select-label"
      onMouseDown={event => {
        shiftHeld.current = event.shiftKey;
      }}
      onKeyDown={event => {
        shiftHeld.current = event.shiftKey;
      }}
      onBlur={() => {
        shiftHeld.current = false;
      }}
    >
      <input
        ref={inputRef}
        type="checkbox"
        className="snow-checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        data-testid={testId}
        onChange={event => {
          // Consumed once: a later toggle without a pointer or key event must not extend a range.
          const extendRange = shiftHeld.current;
          shiftHeld.current = false;
          onChange(event.target.checked, extendRange);
        }}
      />
      {children}
    </label>
  );
}

const buildSelectionColumn = <Data extends object>(
  onToggleRow: (rowId: string, checked: boolean, extendRange: boolean) => void
): ColumnDef<Data, unknown> => ({
  id: SELECT_COLUMN_ID,
  header: '',
  enableSorting: false,
  enableHiding: false,
  enableGlobalFilter: false,
  enableColumnFilter: false,
  meta: { disableColumnClick: true },
  cell: ({ row }) => (
    <SelectionCheckbox
      checked={row.getIsSelected()}
      label={getT()('dataTable.selectRow')}
      data-testid={`datatable-select-row-${row.id}`}
      onChange={(checked, extendRange) => onToggleRow(row.id, checked, extendRange)}
    />
  ),
});

/**
 * Selection state plus the columns to hand to the table (the checkbox column first when enabled).
 * Call before creating the table, then {@link useSelectedItems} with its page rows.
 */
export function useRowSelection<Data extends object>(
  enabled: boolean,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<Data, any>[]
) {
  // id -> item: the item is kept so that an action still gets the rows that are on another page.
  const [selected, setSelected] = useState<Map<string, Data>>(() => new Map());
  const pageRowsRef = useRef<Row<Data>[]>([]);
  const lastToggledId = useRef<string | null>(null);

  const setRows = useCallback((rows: Row<Data>[], checked: boolean) => {
    setSelected(previous => {
      const next = new Map(previous);
      for (const row of rows) {
        if (checked) {
          next.set(row.id, row.original);
        } else {
          next.delete(row.id);
        }
      }
      return next;
    });
  }, []);

  // Shift extends the toggle to every row between the previous toggle and this one.
  const toggleRow = useCallback(
    (rowId: string, checked: boolean, extendRange: boolean) => {
      const rows = pageRowsRef.current;
      const to = rows.findIndex(row => row.id === rowId);
      const from =
        extendRange && lastToggledId.current !== null ? rows.findIndex(row => row.id === lastToggledId.current) : -1;
      lastToggledId.current = rowId;
      setRows(from === -1 ? rows.slice(to, to + 1) : rows.slice(Math.min(from, to), Math.max(from, to) + 1), checked);
    },
    [setRows]
  );

  // Header checkbox: the rows of the page only; rows selected on other pages are left alone.
  const togglePage = useCallback((checked: boolean) => setRows(pageRowsRef.current, checked), [setRows]);

  const clear = useCallback(() => {
    lastToggledId.current = null;
    setSelected(new Map());
  }, []);

  const deselect = useCallback((items: Data[]) => {
    setSelected(previous => {
      const next = new Map(previous);
      for (const item of items) {
        next.delete(getSelectableRowId(item));
      }
      return next;
    });
  }, []);

  // Built once: a new `columns` array must not give the checkbox a new cell renderer, or the
  // next toggle would remount it and drop the keyboard focus.
  const selectionColumn = useMemo(() => buildSelectionColumn<Data>(toggleRow), [toggleRow]);
  const tableColumns = useMemo(
    () => (enabled ? [selectionColumn, ...columns] : columns),
    [enabled, columns, selectionColumn]
  );

  const state = useMemo<RowSelectionState>(
    () => Object.fromEntries(Array.from(selected.keys(), id => [id, true])),
    [selected]
  );

  return { enabled, selected, setSelected, state, columns: tableColumns, togglePage, clear, deselect, pageRowsRef };
}

/**
 * Follows the page rows and returns every selected item (other pages included, in selection
 * order) with how many of them are on screen.
 */
export function useSelectedItems<Data extends object>(
  selection: ReturnType<typeof useRowSelection<Data>>,
  pageRows: Row<Data>[]
): { items: Data[]; onPageCount: number } {
  const { enabled, selected, setSelected, pageRowsRef } = selection;
  pageRowsRef.current = pageRows;

  useEffect(() => {
    if (!enabled || selected.size === 0) {
      return;
    }
    const onScreen = new Map(pageRows.map(row => [row.id, row.original]));
    let next: Map<string, Data> | null = null;
    for (const [id, item] of selected) {
      const fresh = onScreen.get(id);
      // Without an `id` nothing proves an unseen row still exists: it is deselected.
      const isLost = fresh === undefined && id.startsWith(IDENTITY_PREFIX);
      // A refetch brought a newer version of a selected row: actions must get that one.
      const isStale = fresh !== undefined && fresh !== item;
      if (isLost || isStale) {
        if (next === null) {
          next = new Map(selected);
        }
        if (isLost) {
          next.delete(id);
        } else {
          next.set(id, fresh as Data);
        }
      }
    }
    if (next !== null) {
      setSelected(next);
    }
  }, [enabled, pageRows, selected, setSelected]);

  return useMemo(() => {
    if (!enabled) {
      return { items: NO_ITEMS, onPageCount: 0 };
    }
    return {
      items: Array.from(selected.values()),
      onPageCount: pageRows.filter(row => selected.has(row.id)).length,
    };
  }, [enabled, pageRows, selected]);
}
